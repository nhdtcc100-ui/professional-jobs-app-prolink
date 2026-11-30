BEGIN;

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

CREATE POLICY prolink_storage_public_read ON storage.objects
  FOR SELECT USING (bucket_id IN ('images','profiles','job-images','profills','videos'));

CREATE POLICY prolink_storage_private_read ON storage.objects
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

CREATE POLICY prolink_storage_owner_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id IN ('images','profiles','job-images','profills','videos','resumes','applications')
    AND ((storage.foldername(name))[1] = auth.uid()::text OR public.prolink_is_admin())
  );

CREATE POLICY prolink_storage_owner_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id IN ('images','profiles','job-images','profills','videos','resumes','applications')
    AND ((storage.foldername(name))[1] = auth.uid()::text OR owner = auth.uid() OR public.prolink_is_admin())
  )
  WITH CHECK (
    (storage.foldername(name))[1] = auth.uid()::text OR public.prolink_is_admin()
  );

CREATE POLICY prolink_storage_owner_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id IN ('images','profiles','job-images','profills','videos','resumes','applications')
    AND ((storage.foldername(name))[1] = auth.uid()::text OR owner = auth.uid() OR public.prolink_is_admin())
  );

COMMIT;
