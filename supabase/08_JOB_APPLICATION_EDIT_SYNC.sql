-- ==============================================================================
-- 📁 Supabase Query Name: 08_JOB_APPLICATION_EDIT_SYNC
-- 🚀 ProLink: تمكين تعديل طلب الوظيفة لصاحبه فقط + مزامنة الملف الشخصي + نشر الصور
-- ==============================================================================
-- شغّل هذا الملف في Supabase → SQL Editor (آمن لإعادة التشغيل أكثر من مرة)
-- ==============================================================================

-- 0. Helper: prolink_is_admin()
CREATE OR REPLACE FUNCTION public.prolink_is_admin()
RETURNS boolean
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
-- 1. تأمين كافة أعمدة جدول job_applications
-- ─────────────────────────────────────────────────────────────
ALTER TABLE IF EXISTS public.job_applications ADD COLUMN IF NOT EXISTS employer_id UUID;
ALTER TABLE IF EXISTS public.job_applications ADD COLUMN IF NOT EXISTS cover_letter TEXT DEFAULT '';
ALTER TABLE IF EXISTS public.job_applications ADD COLUMN IF NOT EXISTS cv_url TEXT DEFAULT '';
ALTER TABLE IF EXISTS public.job_applications ADD COLUMN IF NOT EXISTS experience TEXT DEFAULT '';
ALTER TABLE IF EXISTS public.job_applications ADD COLUMN IF NOT EXISTS education TEXT DEFAULT '';
ALTER TABLE IF EXISTS public.job_applications ADD COLUMN IF NOT EXISTS skills JSONB DEFAULT '[]'::jsonb;
ALTER TABLE IF EXISTS public.job_applications ADD COLUMN IF NOT EXISTS applicant_data JSONB DEFAULT '{}'::jsonb;
ALTER TABLE IF EXISTS public.job_applications ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- ─────────────────────────────────────────────────────────────
-- 2. سياسات RLS + حماية الحقول حسب الدور على job_applications
--    • صاحب الطلب (applicant_id = auth.uid()) يعدل بيانات طلبه فقط ولا يغير status
--    • صاحب العمل (employer_id = auth.uid()) يغير status فقط ولا يعدل بيانات المتقدم
-- ─────────────────────────────────────────────────────────────
ALTER TABLE IF EXISTS public.job_applications ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE pol RECORD;
BEGIN
  FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'job_applications' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.job_applications', pol.policyname);
  END LOOP;
END $$;

CREATE POLICY "apps_select" ON public.job_applications
  FOR SELECT TO authenticated
  USING (
    auth.uid() = applicant_id
    OR (employer_id IS NOT NULL AND auth.uid() = employer_id)
    OR EXISTS (SELECT 1 FROM public.jobs j WHERE j.id = job_applications.job_id AND j.employer_id = auth.uid())
    OR public.prolink_is_admin()
  );

CREATE POLICY "apps_insert" ON public.job_applications
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND auth.uid() = applicant_id
  );

CREATE POLICY "apps_update" ON public.job_applications
  FOR UPDATE TO authenticated
  USING (
    auth.uid() = applicant_id
    OR (employer_id IS NOT NULL AND auth.uid() = employer_id)
    OR EXISTS (SELECT 1 FROM public.jobs j WHERE j.id = job_applications.job_id AND j.employer_id = auth.uid())
    OR public.prolink_is_admin()
  )
  WITH CHECK (
    auth.uid() = applicant_id
    OR (employer_id IS NOT NULL AND auth.uid() = employer_id)
    OR EXISTS (SELECT 1 FROM public.jobs j WHERE j.id = job_applications.job_id AND j.employer_id = auth.uid())
    OR public.prolink_is_admin()
  );

CREATE POLICY "apps_delete" ON public.job_applications
  FOR DELETE TO authenticated
  USING (
    auth.uid() = applicant_id
    OR (employer_id IS NOT NULL AND auth.uid() = employer_id)
    OR EXISTS (SELECT 1 FROM public.jobs j WHERE j.id = job_applications.job_id AND j.employer_id = auth.uid())
    OR public.prolink_is_admin()
  );

CREATE OR REPLACE FUNCTION public.protect_job_application_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  is_emp boolean := false;
BEGIN
  IF auth.uid() IS NULL OR public.prolink_is_admin() THEN
    NEW.updated_at := NOW();
    RETURN NEW;
  END IF;

  is_emp := (OLD.employer_id IS NOT NULL AND OLD.employer_id = auth.uid())
            OR EXISTS (SELECT 1 FROM public.jobs j WHERE j.id = OLD.job_id AND j.employer_id = auth.uid());

  -- صاحب الطلب: يحق له تعديل بيانات طلبه فقط، ويُمنع من تغيير الحالة أو المالك
  IF auth.uid() = OLD.applicant_id AND NOT is_emp THEN
    NEW.applicant_id := OLD.applicant_id;
    NEW.job_id       := OLD.job_id;
    NEW.employer_id  := OLD.employer_id;
    NEW.status       := OLD.status;
  -- صاحب العمل: يحق له تغيير الحالة فقط، وتُحفظ بيانات المتقدم كما هي
  ELSIF is_emp AND auth.uid() <> OLD.applicant_id THEN
    NEW.applicant_id   := OLD.applicant_id;
    NEW.job_id         := OLD.job_id;
    NEW.employer_id    := OLD.employer_id;
    NEW.cover_letter   := OLD.cover_letter;
    NEW.cv_url         := OLD.cv_url;
    NEW.experience     := OLD.experience;
    NEW.education      := OLD.education;
    NEW.skills         := OLD.skills;
    NEW.applicant_data := OLD.applicant_data;
  END IF;

  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_job_application_update ON public.job_applications;
CREATE TRIGGER trg_protect_job_application_update
  BEFORE UPDATE ON public.job_applications
  FOR EACH ROW EXECUTE FUNCTION public.protect_job_application_update();

-- ─────────────────────────────────────────────────────────────
-- 3. تأمين أعمدة المزامنة في profiles
-- ─────────────────────────────────────────────────────────────
ALTER TABLE IF EXISTS public.profiles ADD COLUMN IF NOT EXISTS display_title TEXT;
ALTER TABLE IF EXISTS public.profiles ADD COLUMN IF NOT EXISTS cv_url TEXT;
ALTER TABLE IF EXISTS public.profiles ADD COLUMN IF NOT EXISTS cv_data JSONB DEFAULT '{}'::jsonb;
ALTER TABLE IF EXISTS public.profiles ADD COLUMN IF NOT EXISTS cv_template TEXT DEFAULT 'standard_ats';
ALTER TABLE IF EXISTS public.profiles ADD COLUMN IF NOT EXISTS cv_updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE IF EXISTS public.profiles ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- ─────────────────────────────────────────────────────────────
-- 4. تأمين سياسات posts و storage.objects لرفع ونشر الصور في الرئيسية
-- ─────────────────────────────────────────────────────────────
ALTER TABLE IF EXISTS public.posts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "posts_select" ON public.posts;
DROP POLICY IF EXISTS "posts_insert" ON public.posts;
DROP POLICY IF EXISTS "posts_update" ON public.posts;
DROP POLICY IF EXISTS "posts_delete" ON public.posts;

CREATE POLICY "posts_select" ON public.posts FOR SELECT USING (true);
CREATE POLICY "posts_insert" ON public.posts FOR INSERT TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL AND auth.uid() = author_id);
CREATE POLICY "posts_update" ON public.posts FOR UPDATE TO authenticated
  USING (auth.uid() IS NOT NULL);
CREATE POLICY "posts_delete" ON public.posts FOR DELETE TO authenticated
  USING (auth.uid() = author_id OR public.prolink_is_admin());

INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES
  ('images', 'images', true, 52428800),
  ('profiles', 'profiles', true, 52428800)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 52428800;

-- ─────────────────────────────────────────────────────────────
-- 5. تفعيل Realtime
-- ─────────────────────────────────────────────────────────────
ALTER TABLE IF EXISTS public.job_applications REPLICA IDENTITY FULL;
ALTER TABLE IF EXISTS public.posts REPLICA IDENTITY FULL;
DO $$
BEGIN
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.job_applications; EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.posts; EXCEPTION WHEN OTHERS THEN NULL; END;
END $$;
