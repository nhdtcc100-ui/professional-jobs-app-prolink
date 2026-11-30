BEGIN;

ALTER TABLE public.job_applications
  ADD COLUMN IF NOT EXISTS cover_letter TEXT,
  ADD COLUMN IF NOT EXISTS experience TEXT,
  ADD COLUMN IF NOT EXISTS education TEXT,
  ADD COLUMN IF NOT EXISTS skills JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS applicant_data JSONB DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS prev_works JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS work_experiences JSONB DEFAULT '[]'::jsonb;

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS from_name TEXT,
  ADD COLUMN IF NOT EXISTS from_avatar TEXT,
  ADD COLUMN IF NOT EXISTS target_id UUID,
  ADD COLUMN IF NOT EXISTS data JSONB DEFAULT '{}'::jsonb;

UPDATE public.job_applications a
SET employer_id = j.employer_id
FROM public.jobs j
WHERE a.job_id = j.id AND a.employer_id IS NULL;

UPDATE public.job_applications a
SET
  experience = COALESCE(a.experience, p.experience),
  education = COALESCE(a.education, p.education),
  skills = CASE
    WHEN a.skills IS NULL OR a.skills = '[]'::jsonb THEN to_jsonb(COALESCE(p.skills, '[]'::jsonb))
    ELSE a.skills
  END,
  applicant_data = CASE
    WHEN a.applicant_data IS NULL OR a.applicant_data = '{}'::jsonb THEN jsonb_build_object(
      'name', p.name,
      'avatar', p.avatar_url,
      'title', p.title,
      'industry', p.industry,
      'location', p.location,
      'phone', p.phone,
      'email', p.email,
      'bio', p.bio,
      'experience', p.experience,
      'education', p.education,
      'skills', p.skills,
      'prevWorks', COALESCE(p.prev_works, p.cv_data->'prevWorks', '[]'::jsonb),
      'workExperiences', COALESCE(p.work_experiences, p.cv_data->'workExperiences', '[]'::jsonb),
      'languages', COALESCE(p.cv_data->'languages', '[]'::jsonb),
      'cv_data', COALESCE(p.cv_data, '{}'::jsonb)
    )
    ELSE a.applicant_data
  END
FROM public.profiles p
WHERE p.id = a.applicant_id;

DO $$
DECLARE
  status_constraint RECORD;
BEGIN
  FOR status_constraint IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.job_applications'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.job_applications DROP CONSTRAINT %I', status_constraint.conname);
  END LOOP;
END $$;

ALTER TABLE public.job_applications
  ADD CONSTRAINT job_applications_status_check
  CHECK (status IN ('pending', 'reviewed', 'accepted', 'approved', 'rejected', 'declined', 'refused', 'under_review', 'reviewing', 'new'));

DROP POLICY IF EXISTS applications_update_own ON public.job_applications;
CREATE POLICY applications_update_own ON public.job_applications
  FOR UPDATE TO authenticated
  USING (applicant_id = auth.uid())
  WITH CHECK (applicant_id = auth.uid());

DROP POLICY IF EXISTS applications_update_employer ON public.job_applications;
CREATE POLICY applications_update_employer ON public.job_applications
  FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.jobs j WHERE j.id = job_applications.job_id AND j.employer_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.jobs j WHERE j.id = job_applications.job_id AND j.employer_id = auth.uid()));

DROP POLICY IF EXISTS applications_update_admin ON public.job_applications;
CREATE POLICY applications_update_admin ON public.job_applications
  FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.is_admin = true))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.is_admin = true));

CREATE OR REPLACE FUNCTION public.protect_job_application_row()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.applicant_id IS DISTINCT FROM OLD.applicant_id OR NEW.job_id IS DISTINCT FROM OLD.job_id THEN
    RAISE EXCEPTION 'application identity cannot be changed';
  END IF;

  NEW.employer_id := OLD.employer_id;

  IF auth.uid() = OLD.applicant_id THEN
    NEW.status := OLD.status;
  ELSIF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.is_admin = true)
    AND NOT EXISTS (SELECT 1 FROM public.jobs j WHERE j.id = OLD.job_id AND j.employer_id = auth.uid()) THEN
    RAISE EXCEPTION 'not authorized to update this application';
  END IF;

  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_job_application_row_trigger ON public.job_applications;
DROP TRIGGER IF EXISTS trg_protect_job_application_row ON public.job_applications;
CREATE TRIGGER protect_job_application_row_trigger
BEFORE UPDATE ON public.job_applications
FOR EACH ROW EXECUTE FUNCTION public.protect_job_application_row();

UPDATE public.notifications n
SET data = COALESCE(n.data, '{}'::jsonb) || jsonb_build_object(
  'application_id', a.id,
  'job_id', a.job_id,
  'job_title', j.title,
  'applicant_id', a.applicant_id,
  'employer_id', a.employer_id,
  'company', j.company
)
FROM public.job_applications a
JOIN public.jobs j ON j.id = a.job_id
WHERE n.target_id::text = a.id::text
  AND n.type IN ('job_application', 'application_updated', 'application_approved', 'application_rejected', 'application_pending')
  AND (n.data IS NULL OR n.data = '{}'::jsonb);

COMMIT;
