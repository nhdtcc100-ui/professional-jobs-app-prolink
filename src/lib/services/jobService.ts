import { supabase } from '../supabase';
import { sanitizeInput } from '../security/inputValidator';
import { validateFile, imageService } from './imageService';
import { verifyFileMimeType } from '../security/mimeValidator';
import { logger } from '../logger';
import { withMutex, concurrencyMutex } from './concurrencyMutex';
import { idempotencyEngine, withIdempotency } from './idempotencyEngine';
import { withCollisionRetry } from './collisionHandler';
import { generateUUID } from '../security/distributedId';
import { getJobCategory, encodeCategoryInDescription } from '../utils/jobCategoryUtils';
import { cvService } from './cvService';
import { withTimeout } from '../utils/withTimeout';
import { withSessionRecovery, resetStuckLocksAndQueues } from './sessionRecovery';

// ✅ Whitelist of allowed job types to prevent injection (matched with JobPostForm)
const ALLOWED_JOB_TYPES = ['دوام كامل', 'دوام جزئي', 'عن بُعد', 'عقد مؤقت', 'عقد', 'تدريب', 'مؤقت', 'استشاري'];
const ALLOWED_STATUSES = ['pending', 'active', 'closed'];

function normalizeJobType(raw?: string): string {
  if (!raw) return 'دوام كامل';
  if (raw === 'full-time') return 'دوام كامل';
  if (raw === 'part-time') return 'دوام جزئي';
  return ALLOWED_JOB_TYPES.includes(raw) ? raw : 'دوام كامل';
}

export const jobService = {
  async fetchJobs(limit = 50) {
    // ✅ Parameterized query via Supabase SDK — safe from SQL injection
    const res = await supabase
      .from('jobs')
      .select('id, title, company, location, salary, job_type, working_hours, image_url, description, requirements, created_at, employer_id, is_active')
      .order('created_at', { ascending: false })
      .limit(Math.min(limit, 100)); // ✅ Enforce max limit

    if (res.data) {
      res.data = (res.data as any[]).map((j: any) => ({
        ...j,
        category: getJobCategory(j)
      }));
    }
    return res;
  },

  async postJob(data: any) {
    return withSessionRecovery(async () => {
      const employerId = data.employer_id || 'anonymous';
      const mutexKey = `job_post_${employerId}`;
      const idempotencyKey = idempotencyEngine.generateKey('jobs', employerId, {
        title: data.title,
        company: data.company,
        description: data.description,
        employer_id: employerId,
      });

      try {
        const result: any = await withMutex(mutexKey, () =>
          withIdempotency(
            idempotencyKey,
            async () => {
              // ✅ Comprehensive Input Defense: Validate all fields before inserting
              const title = sanitizeInput(data.title || '', 200);
              const company = sanitizeInput(data.company || '', 200);
              const description = sanitizeInput(data.description || '', 5000);
              const location = sanitizeInput(data.location || '', 200);
              const salary = sanitizeInput(data.salary || '', 100);
              const requirements = sanitizeInput(data.requirements || '', 3000);

              // ✅ Whitelist validation for job_type (prevents injection via enum-like values)
              const jobType = normalizeJobType(data.jobType || data.job_type);

              // ✅ Validate required fields
              if (!title || title.length < 2) {
                return { data: null, error: { message: 'عنوان الوظيفة مطلوب ويجب أن يكون حرفين على الأقل' } };
              }
              if (!company || company.length < 2) {
                return { data: null, error: { message: 'اسم الشركة مطلوب' } };
              }
              if (!description || description.length < 10) {
                return { data: null, error: { message: 'وصف الوظيفة مطلوب (10 أحرف على الأقل)' } };
              }

              // Non-blocking quick role check (RLS also strictly protects this on the server)
              if (data.employer_id) {
                try {
                  const [r, adminResult]: any = await Promise.all([
                    withTimeout(
                      supabase.from('profiles').select('id, role').eq('id', data.employer_id).maybeSingle(),
                      1500,
                      'postJob.roleCheck'
                    ),
                    supabase.rpc('prolink_is_admin'),
                  ]);
                  const profile = r?.data ?? null;
                  if (profile && !adminResult.data && (profile.role === 'seeker' || profile.role === 'باحث')) {
                    return { data: null, error: { message: 'نشر الوظائف مخصص لأصحاب العمل والمؤسسات فقط 🚫' } };
                  }
                } catch (e) {
                  // Fallthrough gracefully
                }
              }

              return withCollisionRetry(async (_attempt, freshId) => {
                const workingHours = sanitizeInput(data.working_hours || '', 100);
                const finalDescription = data.category
                  ? encodeCategoryInDescription(description, data.category)
                  : description;

                let insertRes: any;
                try {
                  insertRes = await withTimeout((supabase.from('jobs') as any).insert([{
                    id:            data.id || freshId,
                    title,
                    company,
                    description:   finalDescription,
                    location:      location || 'عن بُعد',
                    salary,
                    requirements:  requirements || null,
                    job_type:      jobType,
                    working_hours: workingHours || null,
                    image_url:     (data.imageUrl || '').trim() || null,
                    employer_id:   data.employer_id,
                    is_active:     data.is_active !== undefined ? Boolean(data.is_active) : true,
                  }]).select(), 15000, 'postJob.insert');
                } catch (e: any) {
                  return { data: null, error: { message: 'انتهت مهلة الاتصال أثناء نشر الوظيفة. تحقق من الإنترنت وأعد المحاولة.' } };
                }
                const { data: res, error } = insertRes;

                if (error) {
                  console.error("[postJob] Supabase Insert Error:", error);
                  return { data: null, error };
                }
                return { data: res, error: null };
              }, { scope: 'postJob' });
            },
            { ttlMs: 3000, scope: 'jobs' }
          )
        );

        if (result?.error) {
          idempotencyEngine.invalidate(idempotencyKey);
          concurrencyMutex.clearKey(mutexKey);
        }
        return result;
      } catch (err: any) {
        idempotencyEngine.invalidate(idempotencyKey);
        concurrencyMutex.clearKey(mutexKey);
        return { data: null, error: err };
      }
    });
  },

  async deleteJob(jobId: string, employerId: string) {
    return supabase
      .from('jobs')
      .delete()
      .eq('id', jobId)
      .eq('employer_id', employerId); // 🔒 Ownership guard: only the poster can delete
  },

  async updateJob(jobId: string, employerId: string, data: any, isAdmin = false) {
    return withSessionRecovery(async () => {
      // ✅ Sanitize all inputs before update
      const jobType = normalizeJobType(data.jobType || data.job_type);
      const rawDesc = sanitizeInput(data.description || '', 5000);
      const finalDescription = data.category
        ? encodeCategoryInDescription(rawDesc, data.category)
        : rawDesc;

      const title = sanitizeInput(data.title || '', 200);
      const company = sanitizeInput(data.company || '', 200);
      const location = sanitizeInput(data.location || '', 200) || 'عن بُعد';
      const salary = sanitizeInput(data.salary || '', 100);
      const requirements = sanitizeInput(data.requirements || '', 3000) || null;
      const workingHours = sanitizeInput(data.working_hours || data.workingHours || '', 100) || null;
      const imageUrl = (data.imageUrl || data.image_url || '').trim() || null;
      const isActive = data.is_active !== undefined ? Boolean(data.is_active) : true;

      const applyOwnershipFilter = (q: any) =>
        employerId && !isAdmin
          ? q.or(`employer_id.eq.${employerId},employer_id.is.null`)
          : q;

      // 📦 Primary payload matches the exact verified schema used by postJob & fetchJobs (no speculative columns!)
      const primaryPayload: any = {
        title,
        company,
        description:   finalDescription,
        location,
        salary,
        requirements,
        job_type:      jobType,
        working_hours: workingHours,
        image_url:     imageUrl,
        is_active:     isActive,
      };

      let mainResult = await applyOwnershipFilter(
        (supabase.from('jobs') as any).update(primaryPayload).eq('id', jobId)
      ).select();

      // Progressive fallbacks — EVERY fallback preserves `is_active` so reopening/closing NEVER drops!
      if (mainResult.error) {
        console.warn('[updateJob] Primary payload failed, retrying core+is_active:', mainResult.error);
        const midPayload = {
          title,
          company,
          description: finalDescription,
          location,
          salary,
          job_type: jobType,
          is_active: isActive,
        };
        mainResult = await applyOwnershipFilter(
          (supabase.from('jobs') as any).update(midPayload).eq('id', jobId)
        ).select();
      }

      if (mainResult.error) {
        console.warn('[updateJob] Mid payload failed, retrying minimal+is_active:', mainResult.error);
        const minPayload = {
          title,
          description: finalDescription,
          location,
          is_active: isActive,
        };
        mainResult = await applyOwnershipFilter(
          (supabase.from('jobs') as any).update(minPayload).eq('id', jobId)
        ).select();
      }

      // If schema uses `status` instead of `is_active`, update `status` as last resort
      if (mainResult.error) {
        console.warn('[updateJob] Minimal+is_active failed, retrying with status column:', mainResult.error);
        mainResult = await applyOwnershipFilter(
          (supabase.from('jobs') as any).update({
            title,
            description: finalDescription,
            location,
            status: isActive ? 'open' : 'closed',
          }).eq('id', jobId)
        ).select();
      }

      // Fallback to direct ID match if employer filter matched 0 rows (e.g. legacy job or admin)
      if (!mainResult.error && (!mainResult.data || mainResult.data.length === 0)) {
        console.warn('[updateJob] 0 rows affected with employer filter, attempting direct id update...');
        let directRes = await (supabase.from('jobs') as any)
          .update(primaryPayload)
          .eq('id', jobId)
          .select();
        if (directRes.error) {
          directRes = await (supabase.from('jobs') as any)
            .update({ is_active: isActive })
            .eq('id', jobId)
            .select();
        }
        if (!directRes.error && directRes.data && directRes.data.length > 0) {
          mainResult = directRes;
        }
      }

      return mainResult;
    });
  },

  async toggleJobActive(jobId: string, employerId: string, isActive: boolean, isAdmin = false) {
    return withSessionRecovery(async () => {
      let query = (supabase.from('jobs') as any)
        .update({ is_active: isActive })
        .eq('id', jobId);
      if (employerId && !isAdmin) {
        query = query.or(`employer_id.eq.${employerId},employer_id.is.null`);
      }
      let res = await query.select();

      // Fallback if `is_active` column isn't present (status column)
      if (res.error) {
        let statusQuery = (supabase.from('jobs') as any)
          .update({ status: isActive ? 'open' : 'closed' })
          .eq('id', jobId);
        if (employerId && !isAdmin) {
          statusQuery = statusQuery.or(`employer_id.eq.${employerId},employer_id.is.null`);
        }
        res = await statusQuery.select();
      }

      // Fallback if employer filter matched 0 rows (legacy/admin)
      if (!res.error && (!res.data || res.data.length === 0)) {
        const directRes = await (supabase.from('jobs') as any)
          .update({ is_active: isActive })
          .eq('id', jobId)
          .select();
        if (!directRes.error && directRes.data && directRes.data.length > 0) {
          res = directRes;
        }
      }

      return res;
    });
  },

  async applyToJob(applicantId: string, employerId: string, data: any) {
    return withSessionRecovery(async () => {
    console.log("💎 [SERVICE_STEP_4] Starting applyToJob...", { applicantId, employerId, jobId: data.jobId });
    
    if (!employerId || employerId === 'null' || employerId === 'undefined') {
      console.error("❌ [SERVICE_ERROR] Employer ID is invalid:", employerId);
      return { data: null, error: { message: "بيانات صاحب العمل مفقودة.", details: "Employer ID is invalid." } };
    }

    // 🔒 Check live job availability before accepting new or re-submitted applications
    try {
      const { data: jobStatusRow } = (await withTimeout(
        (supabase.from('jobs') as any)
          .select('id, is_active')
          .eq('id', data.jobId)
          .maybeSingle(),
        5000,
        'apply.checkJobActive'
      )) as any;

      if (jobStatusRow && jobStatusRow.is_active === false) {
        return {
          data: null,
          error: { message: 'عذراً، تم إغلاق التقديم على هذه الوظيفة من قِبل صاحب العمل حالياً 🔒' }
        };
      }
    } catch (jobCheckErr) {
      // Non-fatal on network hiccup; rely on UI state
      console.warn('⚠️ [applyToJob] Non-fatal job availability check warning:', jobCheckErr);
    }

    const mutexKey = `job_app_${applicantId}_${data.jobId}`;
    const idempotencyKey = idempotencyEngine.generateKey('job_apps', applicantId, { jobId: data.jobId });
    const coverLetterText = sanitizeInput(data.coverLetter || data.notes || '', 3000);
    const cvUrlText = data.cvUrl || '';

    // ── 1. Fast Check & Upsert: If application already exists, update it cleanly ──
    try {
      const { data: existingApp } = (await withTimeout(
        (supabase.from('job_applications') as any)
          .select('id, status')
          .eq('applicant_id', applicantId)
          .eq('job_id', data.jobId)
          .maybeSingle(),
        6000,
        'apply.checkExisting'
      )) as any;

      if (existingApp?.id) {
        console.log("ℹ️ [applyToJob] Application already exists, updating existing record:", existingApp.id);
        const updatePayload: any = {
          cover_letter: coverLetterText,
          cv_url: cvUrlText,
          experience: sanitizeInput(data.experience || '', 2000),
          education: sanitizeInput(data.education || '', 2000),
          skills: Array.isArray(data.skills) ? data.skills.slice(0, 50) : [],
          applicant_data: data.applicantData || {},
          status: 'pending',
        };

        const resUpdate: any = await withTimeout(
          (supabase.from('job_applications') as any)
            .update(updatePayload)
            .eq('id', existingApp.id)
            .select(),
          8000,
          'apply.updateExisting'
        );

        if (!resUpdate.error) {
          return { data: resUpdate.data, error: null, isUpdated: true };
        }

        // Fallback update if extended columns are not present
        const resMinUpdate: any = await withTimeout(
          (supabase.from('job_applications') as any)
            .update({
              cover_letter: coverLetterText,
              cv_url: cvUrlText,
              status: 'pending',
            })
            .eq('id', existingApp.id)
            .select(),
          8000,
          'apply.updateExistingFallback'
        );

        return { data: resMinUpdate.data, error: resMinUpdate.error, isUpdated: true };
      }
    } catch (checkErr) {
      console.warn("⚠️ [applyToJob] Non-fatal check error, proceeding to insert:", checkErr);
    }

    try {
      const result: any = await withMutex(mutexKey, () =>
        withIdempotency(
          idempotencyKey,
          async () => {
            return withCollisionRetry(async (_attempt, freshId) => {
              // 1. Try full insert (all fields including extended metadata)
              const fullPayload = {
                id: freshId,
                applicant_id: applicantId,
                employer_id: employerId,
                job_id: data.jobId,
                cover_letter: coverLetterText,
                cv_url: cvUrlText,
                experience: sanitizeInput(data.experience || '', 2000),
                education: sanitizeInput(data.education || '', 2000),
                skills: Array.isArray(data.skills) ? data.skills.slice(0, 50) : [],
                applicant_data: data.applicantData || {},
                status: 'pending'
              };

              try {
                const res: any = await withTimeout((supabase.from('job_applications') as any).insert([fullPayload]).select(), 10000, 'apply.insert1');
                if (!res.error) return { data: res.data, error: null };

                // If error is duplicate application, try update immediately (preserving applicant_data)
                if (res.error?.code === '23505') {
                  let resUp: any = await (supabase.from('job_applications') as any)
                    .update({
                      cover_letter: coverLetterText,
                      cv_url: cvUrlText,
                      experience: fullPayload.experience,
                      education: fullPayload.education,
                      skills: fullPayload.skills,
                      applicant_data: fullPayload.applicant_data,
                      status: 'pending'
                    })
                    .eq('applicant_id', applicantId)
                    .eq('job_id', data.jobId)
                    .select();
                  if (resUp.error) {
                    resUp = await (supabase.from('job_applications') as any)
                      .update({ cover_letter: coverLetterText, cv_url: cvUrlText, applicant_data: fullPayload.applicant_data, status: 'pending' })
                      .eq('applicant_id', applicantId)
                      .eq('job_id', data.jobId)
                      .select();
                  }
                  if (!resUp.error) return { data: resUp.data, error: null, isUpdated: true };
                }

                console.warn("⚠️ [applyToJob] Full payload insert returned error, attempting core+applicant_data fallback:", res.error);
                
                // 2a. Fallback level 1a: Core columns + applicant_data
                const coreWithDataPayload = {
                  id: freshId,
                  applicant_id: applicantId,
                  employer_id: employerId,
                  job_id: data.jobId,
                  cover_letter: coverLetterText,
                  cv_url: cvUrlText,
                  applicant_data: fullPayload.applicant_data,
                  status: 'pending'
                };
                const res1a: any = await withTimeout((supabase.from('job_applications') as any).insert([coreWithDataPayload]).select(), 10000, 'apply.insert1a');
                if (!res1a.error) return { data: res1a.data, error: null };

                // 2b. Fallback level 1b: Standard columns without extended schema
                const standardPayload = {
                  id: freshId,
                  applicant_id: applicantId,
                  employer_id: employerId,
                  job_id: data.jobId,
                  cover_letter: coverLetterText,
                  cv_url: cvUrlText,
                  status: 'pending'
                };

                const res2: any = await withTimeout((supabase.from('job_applications') as any).insert([standardPayload]).select(), 10000, 'apply.insert2');
                if (!res2.error) return { data: res2.data, error: null };

                console.warn("⚠️ [applyToJob] Standard payload insert returned error, attempting minimal fallback:", res2.error);

                // 3. Fallback level 2: Minimal essential columns
                const minPayload = {
                  id: freshId,
                  applicant_id: applicantId,
                  job_id: data.jobId,
                  cover_letter: coverLetterText,
                  status: 'pending'
                };

                const res3: any = await withTimeout((supabase.from('job_applications') as any).insert([minPayload]).select(), 10000, 'apply.insert3');
                return { data: res3.data, error: res3.error };

              } catch (err: any) {
                console.error("❌ [applyToJob] exception:", err);
                return { data: null, error: err };
              }
            }, { scope: 'applyToJob' });
          },
          { ttlMs: 5000, scope: 'job_applications' }
        )
      );

      // 🔁 الحماية من التكرار يتولاها فحص الطلب الموجود + قيد UNIQUE في القاعدة،
      // لذا نُبطِل الكاش فوراً بعد الاكتمال (نجاحاً أو فشلاً) كي يُعاد الإرسال بدون رفرش.
      idempotencyEngine.invalidate(idempotencyKey);
      concurrencyMutex.clearKey(mutexKey);
      return result;
    } catch (e: any) {
      // Invalidate lock and idempotency on failure so user can retry immediately without refreshing
      idempotencyEngine.invalidate(idempotencyKey);
      concurrencyMutex.clearKey(mutexKey);
      console.error("❌ [applyToJob] Outer catch error:", e);
      return { data: null, error: e };
    }
    });
  },

  async updateApplication(
    applicationId: string,
    applicantId: string,
    data: {
      coverLetter?: string;
      cvUrl?: string;
      experience?: string;
      education?: string;
      skills?: string[];
      applicantData?: Record<string, any>;
    }
  ) {
    return withSessionRecovery(async () => {
      const coverLetterText = sanitizeInput(data.coverLetter || '', 3000);
      const experienceText = sanitizeInput(data.experience || '', 3000);
      const educationText = sanitizeInput(data.education || '', 2000);
      const skillsList = Array.isArray(data.skills) ? data.skills.slice(0, 50) : [];
      const cvUrlText = data.cvUrl || '';
      const applicantData = data.applicantData || {};

      const applyFilter = (q: any) =>
        applicantId ? q.eq('applicant_id', applicantId) : q;

      // 1. Full payload update (extended columns + applicant_data JSON)
      const fullPayload: any = {
        cover_letter: coverLetterText,
        cv_url: cvUrlText,
        experience: experienceText,
        education: educationText,
        skills: skillsList,
        applicant_data: applicantData,
      };

      let res: any = await withTimeout(
        applyFilter((supabase.from('job_applications') as any).update(fullPayload).eq('id', applicationId)).select(),
        10000,
        'updateApp.full'
      );

      // 2. Fallback 1: Preserve applicant_data + core columns (handles DBs missing top-level experience/education/skills)
      if (res.error) {
        console.warn('[jobService.updateApplication] Full update failed, retrying core + applicant_data:', res.error);
        res = await withTimeout(
          applyFilter(
            (supabase.from('job_applications') as any)
              .update({
                cover_letter: coverLetterText,
                cv_url: cvUrlText,
                applicant_data: applicantData,
              })
              .eq('id', applicationId)
          ).select(),
          10000,
          'updateApp.corePlusData'
        );
      }

      // 3. Fallback 2: Direct by id (in case RLS allows via id/session or applicant_id differs)
      if (!res.error && (!res.data || res.data.length === 0) && applicantId) {
        console.warn('[jobService.updateApplication] 0 rows with applicant_id filter, retrying by id...');
        let directRes: any = await withTimeout(
          (supabase.from('job_applications') as any).update(fullPayload).eq('id', applicationId).select(),
          10000,
          'updateApp.directFull'
        );
        if (directRes.error) {
          directRes = await withTimeout(
            (supabase.from('job_applications') as any)
              .update({ cover_letter: coverLetterText, cv_url: cvUrlText, applicant_data: applicantData })
              .eq('id', applicationId)
              .select(),
            10000,
            'updateApp.directCore'
          );
        }
        if (!directRes.error && directRes.data && directRes.data.length > 0) {
          res = directRes;
        }
      }

      // 4. Last resort fallback (no applicant_data column)
      if (res.error) {
        console.warn('[jobService.updateApplication] Core + applicant_data failed, retrying minimal columns:', res.error);
        res = await withTimeout(
          (supabase.from('job_applications') as any)
            .update({ cover_letter: coverLetterText, cv_url: cvUrlText })
            .eq('id', applicationId)
            .select(),
          10000,
          'updateApp.minimal'
        );
      }

      // ── Update profiles table with changed personal fields ──────────────
      if (applicantId) {
        try {
          const profileUpdate: Record<string, any> = {};
          if (applicantData.name !== undefined)     profileUpdate.name     = applicantData.name;
          if (applicantData.phone !== undefined)    profileUpdate.phone    = applicantData.phone;
          if (applicantData.title !== undefined)    profileUpdate.title    = applicantData.title;
          if (applicantData.location !== undefined) profileUpdate.location = applicantData.location;
          if (applicantData.bio !== undefined)      profileUpdate.bio      = applicantData.bio;
          if (applicantData.industry !== undefined) profileUpdate.industry = applicantData.industry;
          if (data.experience !== undefined)        profileUpdate.experience = experienceText;
          if (data.education !== undefined)         profileUpdate.education  = educationText;
          if (data.skills !== undefined)            profileUpdate.skills     = skillsList;
          if (applicantData.prevWorks !== undefined)  profileUpdate.prev_works        = applicantData.prevWorks;
          if (applicantData.workExperiences !== undefined) profileUpdate.work_experiences = applicantData.workExperiences;
          if (Object.keys(profileUpdate).length > 0) {
            await (supabase.from('profiles') as any)
              .update(profileUpdate)
              .eq('id', applicantId);
          }
        } catch (_profileErr) {
          // non-fatal – job_applications already updated
          console.warn('[jobService.updateApplication] profiles update skipped:', _profileErr);
        }
      }

      return res;
    });
  },

  async uploadJobImage(userId: string, file: File) {
    const val = validateFile(file, 'image');
    if (!val.valid) return { data: null, error: new Error(val.error) };

    const magic = await verifyFileMimeType(file, file.type);
    if (!magic.valid) return { data: null, error: new Error(magic.error) };

    try {
      const presigned = await imageService.createPresignedUploadUrl(userId, file.type, 'job-images');
      if (presigned) {
        return { data: presigned.publicUrl, error: null };
      }

      const fileExt = file.name.split('.').pop() || 'jpg';
      const fileName = `job-${userId}-${generateUUID()}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from('job-images')
        .upload(fileName, file, { cacheControl: '3600', upsert: false });

      if (uploadError) {
        logger.error("[jobService] Upload job image error:", uploadError);
        return { data: null, error: uploadError };
      }

      const { data: publicData } = supabase.storage.from('job-images').getPublicUrl(fileName);
      return { data: publicData.publicUrl, error: null };
    } catch (err: any) {
      logger.error("[jobService] Unexpected error during image upload:", err);
      return { data: null, error: err };
    }
  },
  
  async uploadCV(userId: string, file: File) {
    return cvService.uploadCV(userId, file);
  },


  async sendSystemMessage(senderId: string, receiverId: string, content: string) {
    // ✅ Sanitize content before sending system messages
    const cleanContent = sanitizeInput(content, 2000);
    return (supabase.from('messages') as any).insert([{ 
      sender_id: senderId, 
      receiver_id: receiverId, 
      content: cleanContent
    }]);
  }
};
