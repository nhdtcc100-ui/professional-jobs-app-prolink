-- ============================================================================
-- SECURITY_HARDENING_MIGRATION.sql  (ProLink)
-- ============================================================================
-- شغّل هذا الملف في Supabase → SQL Editor AFTER all previous SQL files.
-- It supersedes the permissive policies in:
--   00_PROLINK_ALL_IN_ONE_MASTER.sql, 01_STORAGE_AND_MEDIA.sql,
--   FIX_ALL_ISSUES.sql, FIX_STORAGE_RLS_POLICIES.sql,
--   FIX_COVER_AND_AVATAR_STORAGE_PERMISSIONS.sql,
--   CREATE_STORAGE_BUCKETS_AND_POLICIES.sql, 07_TELEGRAM_SUPPORT_INTEGRATION.sql
--
-- Fixes:
--   C3: profiles writable by anyone + admin escalation via INSERT
--   H1: public CV buckets + unrestricted storage writes
--   H2: group membership takeover (OR auth.uid() IS NOT NULL)
--   H3: missing login_attempts table (now RPC-based, fail-closed)
--   C1: platform_settings secrets readable by anon
--   M3: security_logs table with attributable, owner-scoped inserts
--   + NEW: CV configuration columns (cv_data, cv_template, cv_updated_at)
-- ============================================================================

BEGIN;

-- ─────────────────────────────────────────────────────────────
-- 0. Post counters required by the current client schema
-- ─────────────────────────────────────────────────────────────
ALTER TABLE IF EXISTS public.posts ADD COLUMN IF NOT EXISTS dislikes_count INT DEFAULT 0;
ALTER TABLE IF EXISTS public.posts ADD COLUMN IF NOT EXISTS comments_count INT DEFAULT 0;
ALTER TABLE IF EXISTS public.jobs ADD COLUMN IF NOT EXISTS company TEXT;
ALTER TABLE IF EXISTS public.jobs ADD COLUMN IF NOT EXISTS salary TEXT;
ALTER TABLE IF EXISTS public.jobs ADD COLUMN IF NOT EXISTS job_type TEXT DEFAULT 'دوام كامل';
ALTER TABLE IF EXISTS public.jobs ADD COLUMN IF NOT EXISTS working_hours TEXT;
ALTER TABLE IF EXISTS public.jobs ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE IF EXISTS public.jobs ADD COLUMN IF NOT EXISTS requirements TEXT;
ALTER TABLE IF EXISTS public.jobs ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true;

-- ─────────────────────────────────────────────────────────────
-- 1. Admin helper (SECURITY DEFINER avoids RLS recursion on profiles)
-- ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.prolink_is_admin()RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT p.is_admin = true OR p.role IN ('admin','superadmin')
       FROM public.profiles p WHERE p.id = auth.uid()),
    false
  );
$$;

-- ─────────────────────────────────────────────────────────────
-- 1. profiles: ownership-based RLS + role lock on INSERT and UPDATE
-- ─────────────────────────────────────────────────────────────
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Add CV configuration columns to profiles
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS cv_data JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS cv_template TEXT DEFAULT 'standard_ats';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS cv_updated_at TIMESTAMPTZ DEFAULT now();
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS display_title TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS specialty TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_available BOOLEAN DEFAULT false;

-- ضمان أن القيمة الافتراضية لعمود role هي دائماً 'seeker' وليس 'employer'
ALTER TABLE public.profiles ALTER COLUMN role SET DEFAULT 'seeker';

DO $$
DECLARE pol RECORD;
BEGIN
  FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename='profiles' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.profiles', pol.policyname);
  END LOOP;
END $$;

-- Public profiles are readable by design (network/feed).
CREATE POLICY "profiles_select_all" ON public.profiles
  FOR SELECT USING (true);

CREATE POLICY "profiles_insert_own" ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (
    id = auth.uid()
    AND COALESCE(is_admin, false) = false
    AND COALESCE(is_pro, false) = false
    AND COALESCE(has_erp_access, false) = false
    AND COALESCE(has_support_access, false) = false
    AND COALESCE(is_active, true) = true
    AND (role IS NULL OR role IN ('seeker','employer','freelancer'))
  );

CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid() OR public.prolink_is_admin())
  WITH CHECK (id = auth.uid() OR public.prolink_is_admin());

CREATE POLICY "profiles_delete_own" ON public.profiles
  FOR DELETE TO authenticated
  USING (id = auth.uid() OR public.prolink_is_admin());

-- Role lock for UPDATE (kept compatible with 01_lock_roles.sql)
CREATE OR REPLACE FUNCTION public.protect_profile_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_is_admin boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW; -- service_role / dashboard
  END IF;

  NEW.id := OLD.id;

  SELECT COALESCE(p.is_admin, false) OR p.role IN ('admin','superadmin')
    INTO caller_is_admin
    FROM public.profiles p WHERE p.id = auth.uid();

  IF COALESCE(caller_is_admin, false) THEN
    RETURN NEW;
  END IF;

  IF NEW.is_admin IS DISTINCT FROM OLD.is_admin THEN
    NEW.is_admin := OLD.is_admin;
  END IF;

  NEW.is_pro := OLD.is_pro;
  NEW.is_active := OLD.is_active;
  NEW.has_erp_access := OLD.has_erp_access;
  NEW.has_support_access := OLD.has_support_access;
  NEW.has_calls_access := OLD.has_calls_access;

  IF NEW.role IS DISTINCT FROM OLD.role THEN
    -- أول اختيار للدور عند التسجيل
    IF (OLD.role IS NULL OR OLD.role = '') AND NEW.role IN ('seeker','employer','freelancer') THEN
      RETURN NEW;
    END IF;
    -- إذا كان مسجلاً كـ employer بالخطأ من القيمة الافتراضية ولم ينشر المستخدم أي وظيفة إطلاقاً
    IF OLD.role = 'employer' AND NEW.role = 'seeker' AND NOT EXISTS (SELECT 1 FROM public.jobs WHERE employer_id = auth.uid()) THEN
      RETURN NEW;
    END IF;
    NEW.role := OLD.role;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_role ON public.profiles;
CREATE TRIGGER trg_protect_profile_role
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_role();

-- NEW: role lock for INSERT (closes the is_admin=true insert bypass)
CREATE OR REPLACE FUNCTION public.protect_profile_role_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW; -- service_role / dashboard
  END IF;

  IF public.prolink_is_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.id <> auth.uid() THEN
    RAISE EXCEPTION 'Cannot create a profile for another user';
  END IF;

  NEW.is_admin := false;
  NEW.is_pro := false;
  NEW.is_active := true;
  NEW.has_erp_access := false;
  NEW.has_support_access := false;
  NEW.has_calls_access := true;
  IF NEW.role IS NULL OR NEW.role = '' THEN
    NEW.role := 'seeker';
  ELSIF NEW.role NOT IN ('seeker','employer','freelancer') THEN
    NEW.role := 'seeker';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_role_insert ON public.profiles;
CREATE TRIGGER trg_protect_profile_role_insert
  BEFORE INSERT ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_role_insert();

-- ─────────────────────────────────────────────────────────────
-- تريجر إنشاء البروفايل تلقائياً عند تسجيل المستخدم (auth.users)
-- يقرأ الدور المختار (role) من بيانات التسجيل والافتراضي 'seeker' دائماً
-- ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name      TEXT;
  v_email     TEXT;
  v_phone     TEXT;
  v_avatar    TEXT;
  v_role      TEXT;
  v_is_admin  BOOLEAN := false;
BEGIN
  v_email  := COALESCE(NEW.email, '');
  v_name   := COALESCE(
                NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''),
                NULLIF(TRIM(NEW.raw_user_meta_data->>'name'), ''),
                SPLIT_PART(v_email, '@', 1),
                'مستخدم جديد'
              );
  v_phone  := COALESCE(TRIM(NEW.raw_user_meta_data->>'phone'), '');
  v_avatar := COALESCE(NEW.raw_user_meta_data->>'avatar_url', NULL);
  
  -- قراءة الدور المختار بدقة، والافتراضي دائماً باحث عن عمل 'seeker'
  v_role := COALESCE(
              NULLIF(TRIM(NEW.raw_user_meta_data->>'role'), ''),
              'seeker'
            );
  IF v_role NOT IN ('seeker', 'employer', 'freelancer') THEN
    v_role := 'seeker';
  END IF;

  INSERT INTO public.profiles (
    id, name, email, phone, avatar_url, role, 
    is_pro, is_admin, is_active, has_calls_access, 
    has_erp_access, has_support_access, bio
  )
  VALUES (
    NEW.id, v_name, v_email, v_phone, v_avatar, v_role, 
    v_is_admin, v_is_admin, TRUE, TRUE, 
    v_is_admin, v_is_admin, ''
  )
  ON CONFLICT (id) DO UPDATE SET
    role = CASE 
      WHEN public.profiles.role IS NULL OR public.profiles.role = '' THEN EXCLUDED.role 
      WHEN public.profiles.role = 'employer' AND EXCLUDED.role = 'seeker' AND NOT EXISTS (SELECT 1 FROM public.jobs WHERE employer_id = NEW.id) THEN 'seeker'
      ELSE public.profiles.role 
    END,
    name = CASE 
      WHEN public.profiles.name IS NULL OR public.profiles.name = '' OR public.profiles.name = 'مستخدم جديد' THEN EXCLUDED.name 
      ELSE public.profiles.name 
    END;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- تصحيح أي مستخدم باحث عن عمل علق بحساب صاحب عمل وهو لا يملك أي وظيفة منشورة
UPDATE public.profiles p
   SET role = 'seeker'
 WHERE p.is_admin = false
   AND p.role = 'employer'
   AND (
     p.company_name IS NULL 
     OR p.company_name = '' 
     OR EXISTS (
       SELECT 1 FROM auth.users u 
        WHERE u.id = p.id AND u.raw_user_meta_data->>'role' = 'seeker'
     )
   )
   AND NOT EXISTS (
     SELECT 1 FROM public.jobs j WHERE j.employer_id = p.id
   );

-- ─────────────────────────────────────────────────────────────
-- 1b. Controlled admin promotion (service_role / SQL editor only)
-- ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.prolink_set_admin(p_user_id uuid, p_is_admin boolean DEFAULT true)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user_id) THEN
    RAISE EXCEPTION 'Profile not found';
  END IF;
  UPDATE public.profiles
     SET is_admin = COALESCE(p_is_admin, false),
         has_support_access = COALESCE(p_is_admin, false),
         has_erp_access = COALESCE(p_is_admin, false),
         role = CASE
           WHEN COALESCE(p_is_admin, false) THEN role
           WHEN role IN ('admin', 'superadmin') THEN 'seeker'
           ELSE role
         END
   WHERE id = p_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.prolink_set_admin(uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.prolink_set_admin(uuid, boolean) TO service_role;

-- ─────────────────────────────────────────────────────────────
-- 2. group_members: no more "OR auth.uid() IS NOT NULL" takeover
-- ─────────────────────────────────────────────────────────────
ALTER TABLE public.group_members ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE pol RECORD;
BEGIN
  FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename='group_members' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.group_members', pol.policyname);
  END LOOP;
END $$;

CREATE POLICY "members_select" ON public.group_members
  FOR SELECT TO authenticated USING (true);

-- Self-join only as 'member'; group owner/admin may add others.
CREATE POLICY "members_insert_auth" ON public.group_members
  FOR INSERT TO authenticated
  WITH CHECK (
    public.prolink_is_admin()
    OR EXISTS (SELECT 1 FROM public.groups g WHERE g.id = group_id AND g.created_by = auth.uid())
    OR (user_id = auth.uid() AND COALESCE(role, 'member') = 'member')
  );

CREATE POLICY "members_update_owner" ON public.group_members
  FOR UPDATE TO authenticated
  USING (
    user_id = auth.uid()
    OR public.prolink_is_admin()
    OR EXISTS (SELECT 1 FROM public.groups g WHERE g.id = group_id AND g.created_by = auth.uid())
  );

CREATE POLICY "members_delete_auth" ON public.group_members
  FOR DELETE TO authenticated
  USING (
    user_id = auth.uid()
    OR public.prolink_is_admin()
    OR EXISTS (SELECT 1 FROM public.groups g WHERE g.id = group_id AND g.created_by = auth.uid())
  );

-- Non-owners may change only their own status (accept/leave), never role/identity.
CREATE OR REPLACE FUNCTION public.protect_group_member_row()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR public.prolink_is_admin() THEN
    RETURN NEW;
  END IF;

  IF EXISTS (SELECT 1 FROM public.groups g WHERE g.id = OLD.group_id AND g.created_by = auth.uid()) THEN
    RETURN NEW;
  END IF;

  NEW.role := OLD.role;
  NEW.user_id := OLD.user_id;
  NEW.group_id := OLD.group_id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_group_member_row ON public.group_members;
CREATE TRIGGER trg_protect_group_member_row
  BEFORE UPDATE ON public.group_members
  FOR EACH ROW EXECUTE FUNCTION public.protect_group_member_row();

-- ─────────────────────────────────────────────────────────────
-- 3. storage: private CV buckets + owner-scoped writes
--    Upload paths in the app are always `${userId}/${filename}`.
-- ─────────────────────────────────────────────────────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('images', 'images', true, 52428800, ARRAY['image/jpeg','image/png','image/webp','image/gif']),
  ('profiles', 'profiles', true, 52428800, ARRAY['image/jpeg','image/png','image/webp','image/gif']),
  ('job-images', 'job-images', true, 52428800, ARRAY['image/jpeg','image/png','image/webp','image/gif']),
  ('profills', 'profills', true, 52428800, ARRAY['image/jpeg','image/png','image/webp','image/gif']),
  ('videos', 'videos', true, 52428800, ARRAY['video/mp4','video/quicktime','video/webm']),
  ('applications', 'applications', false, 52428800, ARRAY['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document']),
  ('resumes', 'resumes', false, 52428800, ARRAY['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DO $$
DECLARE pol RECORD;
BEGIN
  FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='storage' AND tablename='objects' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON storage.objects', pol.policyname);
  END LOOP;
END $$;

-- Public media buckets: world-readable (avatars, covers, post/job images).
CREATE POLICY "prolink_storage_public_read" ON storage.objects
  FOR SELECT USING (bucket_id IN ('images','profiles','job-images','profills','videos'));

-- Private CV buckets: owner, admin, or a user who can see the related
-- job_applications row (applicant / employer — enforced by that table's RLS).
CREATE POLICY "prolink_storage_private_read" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id IN ('resumes','applications')
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR owner = auth.uid()
      OR public.prolink_is_admin()
      OR EXISTS (
        SELECT 1 FROM public.job_applications ja
        WHERE ja.cv_url LIKE '%' || name || '%'
      )
    )
  );

CREATE POLICY "prolink_storage_owner_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id IN ('images','profiles','job-images','profills','videos','resumes','applications')
    AND ((storage.foldername(name))[1] = auth.uid()::text OR public.prolink_is_admin())
  );

CREATE POLICY "prolink_storage_owner_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id IN ('images','profiles','job-images','profills','videos','resumes','applications')
    AND ((storage.foldername(name))[1] = auth.uid()::text OR owner = auth.uid() OR public.prolink_is_admin())
  )
  WITH CHECK (
    (storage.foldername(name))[1] = auth.uid()::text OR public.prolink_is_admin()
  );

CREATE POLICY "prolink_storage_owner_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id IN ('images','profiles','job-images','profills','videos','resumes','applications')
    AND ((storage.foldername(name))[1] = auth.uid()::text OR owner = auth.uid() OR public.prolink_is_admin())
  );

-- ─────────────────────────────────────────────────────────────
-- 4. platform_settings: secrets no longer readable by anon
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.platform_settings (
  key text PRIMARY KEY,
  value text NOT NULL,
  metadata jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE pol RECORD;
BEGIN
  FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename='platform_settings' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.platform_settings', pol.policyname);
  END LOOP;
END $$;

CREATE POLICY "platform_settings_public_keys" ON public.platform_settings
  FOR SELECT USING (
    key IN ('telegram_support_handle','mock_data_enabled','news_sources_config','support_whatsapp_number','messaging_enabled','support_chat_enabled','groups_enabled','network_enabled','account_switch_enabled','nav_style','khaki_theme_enabled','post_expiry_days','post_expiry_activated_at')
    OR public.prolink_is_admin()
  );

CREATE POLICY "platform_settings_admin_insert" ON public.platform_settings
  FOR INSERT TO authenticated WITH CHECK (public.prolink_is_admin());

CREATE POLICY "platform_settings_admin_update" ON public.platform_settings
  FOR UPDATE TO authenticated
  USING (public.prolink_is_admin()) WITH CHECK (public.prolink_is_admin());

CREATE POLICY "platform_settings_admin_delete" ON public.platform_settings
  FOR DELETE TO authenticated USING (public.prolink_is_admin());

-- Remove any previously leaked token stored in settings (re-set it from the
-- Admin Dashboard, which now writes through the telegram-support edge function).
UPDATE public.platform_settings SET value = '' WHERE key = 'telegram_bot_token';

-- Public support contacts + global messaging gate (admin-editable from the dashboard)
INSERT INTO public.platform_settings (key, value, updated_at) VALUES
  ('support_whatsapp_number', '07724053748', NOW()),
  ('messaging_enabled', 'false', NOW()),
  ('support_chat_enabled', 'false', NOW()),
  ('groups_enabled', 'false', NOW()),
  ('network_enabled', 'false', NOW()),
  ('account_switch_enabled', 'false', NOW()),
  ('khaki_theme_enabled', 'false', NOW()),
  ('nav_style', 'dock', NOW()),
  ('telegram_support_handle', '@keko4444', NOW())
ON CONFLICT (key) DO NOTHING;

-- ─────────────────────────────────────────────────────────────
-- 5. login_attempts: real brute-force protection via RPC (fail-closed)
--    Direct table access is denied; only the two RPCs below touch it.
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.login_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  identifier text NOT NULL,
  success boolean NOT NULL DEFAULT false,
  ip_address text,
  attempted_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_login_attempts_identifier_time
  ON public.login_attempts (identifier, attempted_at DESC);

ALTER TABLE public.login_attempts ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.check_login_lockout(p_identifier text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  clean_id text := lower(trim(p_identifier));
  failed_count int;
  last_attempt timestamptz;
  remaining int;
BEGIN
  SELECT count(*) INTO failed_count
    FROM public.login_attempts
   WHERE identifier = clean_id AND success = false
     AND attempted_at >= now() - interval '30 minutes';

  IF failed_count >= 5 THEN
    SELECT max(attempted_at) INTO last_attempt
      FROM public.login_attempts
     WHERE identifier = clean_id AND success = false;

    remaining := CEIL(EXTRACT(EPOCH FROM (last_attempt + interval '15 minutes' - now())) / 60);
    IF remaining > 0 THEN
      RETURN jsonb_build_object('allowed', false, 'remainingMinutes', remaining);
    END IF;
  END IF;

  RETURN jsonb_build_object('allowed', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.record_login_attempt(p_identifier text, p_success boolean, p_ip text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_identifier IS NULL OR char_length(trim(p_identifier)) = 0 OR char_length(p_identifier) > 255 THEN
    RETURN;
  END IF;

  INSERT INTO public.login_attempts (identifier, success, ip_address)
  VALUES (lower(trim(p_identifier)), COALESCE(p_success, false), p_ip);

  -- Keep the table small (24h retention).
  DELETE FROM public.login_attempts WHERE attempted_at < now() - interval '24 hours';
END;
$$;

REVOKE ALL ON FUNCTION public.check_login_lockout(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.record_login_attempt(text, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_login_lockout(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_login_attempt(text, boolean, text) TO anon, authenticated;

-- ─────────────────────────────────────────────────────────────
-- 6. security_logs: attributable inserts, admin-readable
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.security_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  user_name text,
  user_email text,
  ip_address text,
  attack_type text,
  severity text,
  endpoint text,
  payload_sample text,
  created_at timestamptz NOT NULL DEFAULT now(),
  target_node text,
  next_predicted_vector text,
  target_port integer
);

CREATE INDEX IF NOT EXISTS idx_security_logs_created ON public.security_logs (created_at DESC);

ALTER TABLE public.security_logs ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE pol RECORD;
BEGIN
  FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename='security_logs' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.security_logs', pol.policyname);
  END LOOP;
END $$;

CREATE POLICY "security_logs_select" ON public.security_logs
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.prolink_is_admin());

CREATE POLICY "security_logs_insert_own" ON public.security_logs
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "security_logs_admin_delete" ON public.security_logs
  FOR DELETE TO authenticated USING (public.prolink_is_admin());

-- ─────────────────────────────────────────────────────────────
-- 8. Messaging gate: DMs are admin-only until messaging_enabled='true'
-- ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.prolink_feature_open(p_key text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT COALESCE((SELECT value = 'true' FROM public.platform_settings WHERE key = p_key), false);
$$;

CREATE OR REPLACE FUNCTION public.prolink_messaging_open()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT public.prolink_feature_open('messaging_enabled');
$$;

CREATE OR REPLACE FUNCTION public.prolink_is_admin_id(p_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = p_id AND (is_admin = true OR role IN ('admin','superadmin'))
  );
$$;

REVOKE ALL ON FUNCTION public.prolink_messaging_open() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.prolink_is_admin_id(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.prolink_feature_open(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.prolink_messaging_open() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prolink_is_admin_id(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prolink_feature_open(text) TO anon, authenticated;

DO $$
DECLARE pol RECORD;
BEGIN
  FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename='messages' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.messages', pol.policyname);
  END LOOP;
END $$;

CREATE POLICY "messages_select" ON public.messages FOR SELECT
  USING (
    (auth.uid() = sender_id OR auth.uid() = receiver_id)
    AND (
      public.prolink_messaging_open()
      OR public.prolink_is_admin()
      OR public.prolink_is_admin_id(sender_id)
      OR public.prolink_is_admin_id(receiver_id)
    )
  );

CREATE POLICY "messages_insert" ON public.messages FOR INSERT
  WITH CHECK (
    auth.uid() IS NOT NULL AND auth.uid() = sender_id
    AND (
      public.prolink_messaging_open()
      OR public.prolink_is_admin()
      OR public.prolink_is_admin_id(receiver_id)
    )
  );

CREATE POLICY "messages_update" ON public.messages FOR UPDATE
  USING (
    (auth.uid() = receiver_id OR public.prolink_is_admin())
    AND (
      public.prolink_messaging_open()
      OR public.prolink_is_admin()
      OR public.prolink_is_admin_id(sender_id)
      OR public.prolink_is_admin_id(receiver_id)
    )
  )
  WITH CHECK (
    (auth.uid() = receiver_id OR public.prolink_is_admin())
    AND (
      public.prolink_messaging_open()
      OR public.prolink_is_admin()
      OR public.prolink_is_admin_id(sender_id)
      OR public.prolink_is_admin_id(receiver_id)
    )
  );

CREATE OR REPLACE FUNCTION public.protect_message_row()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR public.prolink_is_admin() THEN
    RETURN NEW;
  END IF;
  IF auth.uid() <> OLD.receiver_id THEN
    RAISE EXCEPTION 'Only the receiver can update this message';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.sender_id IS DISTINCT FROM OLD.sender_id
    OR NEW.receiver_id IS DISTINCT FROM OLD.receiver_id
    OR NEW.content IS DISTINCT FROM OLD.content
    OR NEW.image_url IS DISTINCT FROM OLD.image_url
    OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Only the read status can be updated';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_message_row ON public.messages;
CREATE TRIGGER trg_protect_message_row
  BEFORE UPDATE ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.protect_message_row();

CREATE POLICY "messages_delete" ON public.messages FOR DELETE
  USING (
    auth.uid() = sender_id
    AND (
      public.prolink_messaging_open()
      OR public.prolink_is_admin()
      OR public.prolink_is_admin_id(receiver_id)
    )
  );

-- ─────────────────────────────────────────────────────────────
-- 9. Feature gates: groups / network / in-app support chat
-- ─────────────────────────────────────────────────────────────

-- 9a. groups
ALTER TABLE public.groups ENABLE ROW LEVEL SECURITY;
DO $$
DECLARE pol RECORD;
BEGIN
  FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename='groups' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.groups', pol.policyname);
  END LOOP;
END $$;

CREATE POLICY "groups_select_gated" ON public.groups FOR SELECT
  USING (
    public.prolink_is_admin()
    OR (
      public.prolink_feature_open('groups_enabled')
      AND (
        is_private = false
        OR created_by = auth.uid()
        OR id IN (SELECT group_id FROM public.group_members WHERE user_id = auth.uid())
      )
    )
  );

CREATE POLICY "groups_insert_gated" ON public.groups FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = created_by
    AND (public.prolink_is_admin() OR public.prolink_feature_open('groups_enabled'))
  );

CREATE POLICY "groups_update_gated" ON public.groups FOR UPDATE TO authenticated
  USING (public.prolink_is_admin() OR (public.prolink_feature_open('groups_enabled') AND created_by = auth.uid()))
  WITH CHECK (public.prolink_is_admin() OR (public.prolink_feature_open('groups_enabled') AND created_by = auth.uid()));

CREATE POLICY "groups_delete_gated" ON public.groups FOR DELETE TO authenticated
  USING (public.prolink_is_admin() OR (public.prolink_feature_open('groups_enabled') AND created_by = auth.uid()));

-- 9b. group_members
DO $$
DECLARE pol RECORD;
BEGIN
  FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename='group_members' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.group_members', pol.policyname);
  END LOOP;
END $$;

CREATE POLICY "members_select_gated" ON public.group_members FOR SELECT TO authenticated
  USING (public.prolink_is_admin() OR public.prolink_feature_open('groups_enabled'));

CREATE POLICY "members_insert_gated" ON public.group_members FOR INSERT TO authenticated
  WITH CHECK (
    (public.prolink_is_admin() OR public.prolink_feature_open('groups_enabled'))
    AND (
      public.prolink_is_admin()
      OR EXISTS (SELECT 1 FROM public.groups g WHERE g.id = group_id AND g.created_by = auth.uid())
      OR (user_id = auth.uid() AND COALESCE(role, 'member') = 'member')
    )
  );

CREATE POLICY "members_update_gated" ON public.group_members FOR UPDATE TO authenticated
  USING (
    public.prolink_is_admin()
    OR (public.prolink_feature_open('groups_enabled') AND (
      user_id = auth.uid()
      OR EXISTS (SELECT 1 FROM public.groups g WHERE g.id = group_id AND g.created_by = auth.uid())
    ))
  );

CREATE POLICY "members_delete_gated" ON public.group_members FOR DELETE TO authenticated
  USING (
    public.prolink_is_admin()
    OR (public.prolink_feature_open('groups_enabled') AND (
      user_id = auth.uid()
      OR EXISTS (SELECT 1 FROM public.groups g WHERE g.id = group_id AND g.created_by = auth.uid())
    ))
  );

-- 9c. connections (شبكتي المهنية)
ALTER TABLE public.connections ENABLE ROW LEVEL SECURITY;
DO $$
DECLARE pol RECORD;
BEGIN
  FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename='connections' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.connections', pol.policyname);
  END LOOP;
END $$;

CREATE POLICY "connections_select_gated" ON public.connections FOR SELECT
  USING (
    public.prolink_is_admin()
    OR (public.prolink_feature_open('network_enabled') AND (requester_id = auth.uid() OR recipient_id = auth.uid()))
  );

CREATE POLICY "connections_insert_gated" ON public.connections FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = requester_id
    AND requester_id <> recipient_id
    AND COALESCE(status, 'pending') = 'pending'
    AND (public.prolink_is_admin() OR public.prolink_feature_open('network_enabled'))
  );

CREATE POLICY "connections_update_gated" ON public.connections FOR UPDATE TO authenticated
  USING (
    public.prolink_is_admin()
    OR (public.prolink_feature_open('network_enabled') AND recipient_id = auth.uid())
  )
  WITH CHECK (
    public.prolink_is_admin()
    OR (public.prolink_feature_open('network_enabled') AND recipient_id = auth.uid())
  );

CREATE OR REPLACE FUNCTION public.protect_connection_row()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR public.prolink_is_admin() THEN
    RETURN NEW;
  END IF;
  IF auth.uid() <> OLD.recipient_id THEN
    RAISE EXCEPTION 'Only the recipient can respond to this request';
  END IF;
  NEW.id := OLD.id;
  NEW.requester_id := OLD.requester_id;
  NEW.recipient_id := OLD.recipient_id;
  NEW.created_at := OLD.created_at;
  IF NEW.status NOT IN ('accepted', 'rejected') THEN
    RAISE EXCEPTION 'Invalid connection status';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_connection_row ON public.connections;
CREATE TRIGGER trg_protect_connection_row
  BEFORE UPDATE ON public.connections
  FOR EACH ROW EXECUTE FUNCTION public.protect_connection_row();

CREATE POLICY "connections_delete_gated" ON public.connections FOR DELETE TO authenticated
  USING (
    public.prolink_is_admin()
    OR (public.prolink_feature_open('network_enabled') AND (requester_id = auth.uid() OR recipient_id = auth.uid()))
  );

-- 9d. support_messages
ALTER TABLE public.support_messages ENABLE ROW LEVEL SECURITY;
DO $$
DECLARE pol RECORD;
BEGIN
  FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename='support_messages' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.support_messages', pol.policyname);
  END LOOP;
END $$;

CREATE POLICY "support_messages_select_gated" ON public.support_messages FOR SELECT TO authenticated
  USING (
    public.prolink_is_admin()
    OR (public.prolink_feature_open('support_chat_enabled') AND (sender_id = auth.uid() OR receiver_id = auth.uid()))
  );

CREATE POLICY "support_messages_insert_gated" ON public.support_messages FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = sender_id
    AND (public.prolink_is_admin() OR public.prolink_feature_open('support_chat_enabled'))
  );

CREATE POLICY "support_messages_update_gated" ON public.support_messages FOR UPDATE TO authenticated
  USING (
    public.prolink_is_admin()
    OR (public.prolink_feature_open('support_chat_enabled') AND receiver_id = auth.uid())
  )
  WITH CHECK (
    public.prolink_is_admin()
    OR (public.prolink_feature_open('support_chat_enabled') AND receiver_id = auth.uid())
  );

CREATE OR REPLACE FUNCTION public.protect_support_message_row()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR public.prolink_is_admin() THEN
    RETURN NEW;
  END IF;
  IF auth.uid() <> OLD.receiver_id THEN
    RAISE EXCEPTION 'Only the receiver can update this support message';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.sender_id IS DISTINCT FROM OLD.sender_id
    OR NEW.receiver_id IS DISTINCT FROM OLD.receiver_id
    OR NEW.content IS DISTINCT FROM OLD.content
    OR NEW.message_type IS DISTINCT FROM OLD.message_type
    OR NEW.metadata IS DISTINCT FROM OLD.metadata
    OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Only the read status can be updated';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_support_message_row ON public.support_messages;
CREATE TRIGGER trg_protect_support_message_row
  BEFORE UPDATE ON public.support_messages
  FOR EACH ROW EXECUTE FUNCTION public.protect_support_message_row();

-- ─────────────────────────────────────────────────────────────
-- 10. notifications schema expansion
-- ─────────────────────────────────────────────────────────────
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS message TEXT;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS from_name TEXT;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS from_avatar TEXT;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS target_id TEXT;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'notifications' AND column_name = 'content'
  ) THEN
    EXECUTE 'ALTER TABLE public.notifications ALTER COLUMN content DROP NOT NULL';
    EXECUTE 'UPDATE public.notifications SET message = content WHERE message IS NULL AND content IS NOT NULL';
  END IF;
END $$;

ALTER TABLE public.notifications ALTER COLUMN message SET DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON public.notifications (user_id, read);
CREATE INDEX IF NOT EXISTS idx_notifications_type ON public.notifications (type);

-- ─────────────────────────────────────────────────────────────
-- 11. notifications: no forged senders and read-only recipient updates
-- ─────────────────────────────────────────────────────────────
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
DO $$
DECLARE pol RECORD;
BEGIN
  FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename='notifications' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.notifications', pol.policyname);
  END LOOP;
END $$;

CREATE POLICY "notifications_select" ON public.notifications FOR SELECT
  USING (auth.uid() = user_id OR public.prolink_is_admin());

CREATE POLICY "notifications_insert" ON public.notifications FOR INSERT TO authenticated
  WITH CHECK (public.prolink_is_admin() OR from_id = auth.uid());

CREATE POLICY "notifications_update" ON public.notifications FOR UPDATE TO authenticated
  USING (auth.uid() = user_id OR public.prolink_is_admin())
  WITH CHECK (auth.uid() = user_id OR public.prolink_is_admin());

CREATE POLICY "notifications_delete" ON public.notifications FOR DELETE TO authenticated
  USING (auth.uid() = user_id OR auth.uid() = from_id OR public.prolink_is_admin());

CREATE OR REPLACE FUNCTION public.protect_notification_row()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR public.prolink_is_admin() THEN
    RETURN NEW;
  END IF;
  IF auth.uid() <> OLD.user_id THEN
    RAISE EXCEPTION 'Only the recipient can update this notification';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.user_id IS DISTINCT FROM OLD.user_id
    OR NEW.from_id IS DISTINCT FROM OLD.from_id
    OR NEW.type IS DISTINCT FROM OLD.type
    OR NEW.title IS DISTINCT FROM OLD.title
    OR NEW.message IS DISTINCT FROM OLD.message
    OR NEW.link IS DISTINCT FROM OLD.link
    OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Only the read status can be updated';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_notification_row ON public.notifications;
CREATE TRIGGER trg_protect_notification_row
  BEFORE UPDATE ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION public.protect_notification_row();

-- ─────────────────────────────────────────────────────────────
-- 12. posts and jobs: owner/admin mutations only
-- ─────────────────────────────────────────────────────────────
ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jobs ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE pol RECORD;
BEGIN
  FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename='posts' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.posts', pol.policyname);
  END LOOP;
  FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename='jobs' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.jobs', pol.policyname);
  END LOOP;
END $$;

CREATE POLICY "posts_select" ON public.posts FOR SELECT USING (true);
CREATE POLICY "posts_insert" ON public.posts FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = author_id);
CREATE POLICY "posts_update" ON public.posts FOR UPDATE TO authenticated
  USING (auth.uid() = author_id OR public.prolink_is_admin())
  WITH CHECK (auth.uid() = author_id OR public.prolink_is_admin());
CREATE POLICY "posts_delete" ON public.posts FOR DELETE TO authenticated
  USING (auth.uid() = author_id OR public.prolink_is_admin());

CREATE POLICY "jobs_select" ON public.jobs FOR SELECT USING (true);
CREATE POLICY "jobs_insert" ON public.jobs FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = employer_id
    AND (
      public.prolink_is_admin()
      OR EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid() AND COALESCE(is_active, true) = true
          AND role IN ('employer','admin','superadmin')
      )
    )
  );
CREATE POLICY "jobs_update" ON public.jobs FOR UPDATE TO authenticated
  USING (
    auth.uid() = employer_id
    AND (
      public.prolink_is_admin()
      OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = auth.uid() AND p.is_active = true
          AND p.role IN ('employer', 'company', 'مؤسسة', 'شركة')
      )
    )
  )
  WITH CHECK (auth.uid() = employer_id OR public.prolink_is_admin());
CREATE POLICY "jobs_delete" ON public.jobs FOR DELETE TO authenticated
  USING (auth.uid() = employer_id OR public.prolink_is_admin());

CREATE OR REPLACE FUNCTION public.protect_post_row()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR public.prolink_is_admin() THEN RETURN NEW; END IF;
  NEW.id := OLD.id;
  NEW.author_id := OLD.author_id;
  NEW.created_at := OLD.created_at;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_protect_post_row ON public.posts;
CREATE TRIGGER trg_protect_post_row BEFORE UPDATE ON public.posts
  FOR EACH ROW EXECUTE FUNCTION public.protect_post_row();

CREATE OR REPLACE FUNCTION public.protect_job_row()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR public.prolink_is_admin() THEN RETURN NEW; END IF;
  NEW.id := OLD.id;
  NEW.employer_id := OLD.employer_id;
  NEW.created_at := OLD.created_at;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_protect_job_row ON public.jobs;
CREATE TRIGGER trg_protect_job_row BEFORE UPDATE ON public.jobs
  FOR EACH ROW EXECUTE FUNCTION public.protect_job_row();

-- ─────────────────────────────────────────────────────────────
-- 13. job applications: applicants cannot approve themselves
-- ─────────────────────────────────────────────────────────────
ALTER TABLE public.job_applications ENABLE ROW LEVEL SECURITY;
DO $$
DECLARE pol RECORD;
BEGIN
  FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename='job_applications' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.job_applications', pol.policyname);
  END LOOP;
END $$;

CREATE POLICY "applications_select_own" ON public.job_applications
  FOR SELECT TO authenticated USING (applicant_id = auth.uid() OR public.prolink_is_admin());

CREATE POLICY "applications_select_employer" ON public.job_applications
  FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.jobs j
      WHERE j.id = job_applications.job_id AND j.employer_id = auth.uid()
    )
  );

CREATE POLICY "applications_insert_own" ON public.job_applications
  FOR INSERT TO authenticated WITH CHECK (applicant_id = auth.uid());

CREATE POLICY "applications_update_own" ON public.job_applications
  FOR UPDATE TO authenticated
  USING (applicant_id = auth.uid())
  WITH CHECK (applicant_id = auth.uid() AND status = 'pending');

CREATE POLICY "applications_update_employer" ON public.job_applications
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.jobs j
      WHERE j.id = job_applications.job_id AND j.employer_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.jobs j
      WHERE j.id = job_applications.job_id AND j.employer_id = auth.uid()
    )
  );

CREATE OR REPLACE FUNCTION public.protect_job_application_row()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.prolink_is_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.applicant_id IS DISTINCT FROM OLD.applicant_id OR NEW.job_id IS DISTINCT FROM OLD.job_id THEN
    RAISE EXCEPTION 'application identity cannot be changed';
  END IF;

  IF auth.uid() = OLD.applicant_id THEN
    IF NEW.status IS DISTINCT FROM 'pending' THEN
      RAISE EXCEPTION 'applicants cannot change application status';
    END IF;
  ELSIF NOT EXISTS (
    SELECT 1 FROM public.jobs j
    WHERE j.id = OLD.job_id AND j.employer_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'not authorized to update this application';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_job_application_row_trigger ON public.job_applications;
CREATE TRIGGER protect_job_application_row_trigger
BEFORE UPDATE ON public.job_applications
FOR EACH ROW EXECUTE FUNCTION public.protect_job_application_row();

-- ─────────────────────────────────────────────────────────────
-- 14. profile privacy: public discovery and authorized private views
-- ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.prolink_can_view_private_profile(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    auth.uid() = p_user_id
    OR public.prolink_is_admin()
    OR COALESCE((
      SELECT p.has_support_access FROM public.profiles p WHERE p.id = auth.uid()
    ), false)
    OR EXISTS (
      SELECT 1
      FROM public.job_applications a
      JOIN public.jobs j ON j.id = a.job_id
      WHERE a.applicant_id = p_user_id AND j.employer_id = auth.uid()
    );
$$;

REVOKE ALL ON FUNCTION public.prolink_can_view_private_profile(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.prolink_can_view_private_profile(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.prolink_get_my_profile()
RETURNS SETOF public.profiles
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT * FROM public.profiles WHERE id = auth.uid();
$$;

REVOKE ALL ON FUNCTION public.prolink_get_my_profile() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.prolink_get_my_profile() TO authenticated;

CREATE OR REPLACE FUNCTION public.prolink_get_profile(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile public.profiles;
  v_public_fields text[] := ARRAY[
    'id', 'name', 'avatar_url', 'cover_url', 'role', 'title', 'display_title',
    'specialty', 'company_name', 'bio', 'location', 'skills', 'is_pro',
    'is_available', 'open_to', 'is_active', 'created_at', 'website'
  ];
BEGIN
  SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF auth.uid() = p_user_id OR public.prolink_is_admin() THEN
    RETURN to_jsonb(v_profile);
  END IF;

  IF public.prolink_can_view_private_profile(p_user_id) THEN
    RETURN to_jsonb(v_profile) - ARRAY[
      'is_admin', 'has_support_access', 'has_erp_access', 'has_calls_access'
    ];
  END IF;

  RETURN COALESCE((
    SELECT jsonb_object_agg(e.key, e.value)
    FROM jsonb_each(to_jsonb(v_profile)) AS e(key, value)
    WHERE e.key = ANY(v_public_fields)
  ), '{}'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.prolink_get_profile(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.prolink_get_profile(uuid) TO anon, authenticated;

DROP FUNCTION IF EXISTS public.prolink_get_private_profile(uuid);

CREATE OR REPLACE FUNCTION public.prolink_list_admin_ids()
RETURNS TABLE(id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id FROM public.profiles p
  WHERE p.is_admin = true OR p.role IN ('admin', 'superadmin');
$$;

REVOKE ALL ON FUNCTION public.prolink_list_admin_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.prolink_list_admin_ids() TO authenticated;

CREATE OR REPLACE FUNCTION public.prolink_admin_profiles()
RETURNS SETOF public.profiles
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.prolink_is_admin() THEN
    RAISE EXCEPTION 'admin access required';
  END IF;
  RETURN QUERY SELECT * FROM public.profiles;
END;
$$;

REVOKE ALL ON FUNCTION public.prolink_admin_profiles() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.prolink_admin_profiles() TO authenticated;

CREATE OR REPLACE FUNCTION public.prolink_support_profiles()
RETURNS SETOF public.profiles
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT (public.prolink_is_admin() OR COALESCE((
    SELECT p.has_support_access FROM public.profiles p WHERE p.id = auth.uid()
  ), false)) THEN
    RAISE EXCEPTION 'support access required';
  END IF;
  RETURN QUERY SELECT * FROM public.profiles;
END;
$$;

REVOKE ALL ON FUNCTION public.prolink_support_profiles() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.prolink_support_profiles() TO authenticated;

CREATE OR REPLACE FUNCTION public.prolink_phone_exists(p_phone text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE phone = p_phone);
$$;

REVOKE ALL ON FUNCTION public.prolink_phone_exists(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.prolink_phone_exists(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.prolink_set_user_access(
  p_user_id uuid,
  p_field text,
  p_value boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.prolink_is_admin() THEN
    RAISE EXCEPTION 'admin access required';
  END IF;
  IF p_field NOT IN ('is_admin', 'is_pro', 'has_support_access', 'has_erp_access', 'has_calls_access') THEN
    RAISE EXCEPTION 'unsupported access field';
  END IF;
  IF p_field = 'is_admin' AND p_value = false AND NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id <> p_user_id AND (is_admin = true OR role IN ('admin', 'superadmin'))
  ) THEN
    RAISE EXCEPTION 'cannot remove the last administrator';
  END IF;

  IF p_field = 'is_admin' THEN
    EXECUTE format(
      'UPDATE public.profiles SET is_admin = $1, role = CASE WHEN $1 THEN role WHEN role IN (''admin'', ''superadmin'') THEN ''seeker'' ELSE role END WHERE id = $2',
      p_field
    ) USING p_value, p_user_id;
  ELSE
    EXECUTE format('UPDATE public.profiles SET %I = $1 WHERE id = $2', p_field)
      USING p_value, p_user_id;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.prolink_set_user_access(uuid, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.prolink_set_user_access(uuid, text, boolean) TO authenticated;

REVOKE SELECT ON public.profiles FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  v_column text;
  v_public_columns text[] := ARRAY[
    'id', 'name', 'avatar_url', 'cover_url', 'role', 'title', 'display_title',
    'specialty', 'company_name', 'bio', 'location', 'skills', 'is_pro',
    'is_available', 'open_to', 'is_active', 'created_at', 'website'
  ];
BEGIN
  FOREACH v_column IN ARRAY v_public_columns LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = v_column
    ) THEN
      EXECUTE format('GRANT SELECT (%I) ON public.profiles TO anon, authenticated', v_column);
    END IF;
  END LOOP;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime DROP TABLE IF EXISTS public.profiles';
  END IF;
END $$;

COMMIT;
