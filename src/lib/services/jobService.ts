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
import { profileService } from './profileService';
import { schemaResilientRestMutation, getStoredAccessToken } from './supabaseRest';
import { readStoredCvForUser } from '../utils/profileCvSync';

// ✅ Whitelist of allowed job types to prevent injection (matched with JobPostForm)
const ALLOWED_JOB_TYPES = ['دوام كامل', 'دوام جزئي', 'عن بُعد', 'عقد مؤقت', 'عقد', 'تدريب', 'مؤقت', 'استشاري'];
const ALLOWED_STATUSES = ['pending', 'active', 'closed'];

const APP_META_REGEX = /\n*\[\[PROLINK_APP_META:([A-Za-z0-9+/=]+)\]\]\s*$/;
const APP_META_PARTIAL_REGEX = /\n*\[\[PROLINK_APP_META:[\s\S]*$/i;

function toBase64Utf8(str: string): string {
  try {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  } catch {
    return btoa(unescape(encodeURIComponent(str)));
  }
}

function fromBase64Utf8(b64: string): string {
  try {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  } catch {
    return decodeURIComponent(escape(atob(b64)));
  }
}

function compactApplicantMeta(
  experience: string,
  education: string,
  skills: string[],
  applicantData: Record<string, any>
): Record<string, any> {
  const { cv_data: _dropCv, atsCV: _dropAts, ...restData } = applicantData || {};
  return {
    experience,
    education,
    skills,
    applicant_data: {
      ...restData,
      experience,
      education,
      skills,
    },
  };
}

export function encodeAppMetaInCoverLetter(
  coverLetter: string,
  meta: {
    experience: string;
    education: string;
    skills: string[];
    applicantData: Record<string, any>;
  }
): string {
  const cleanCover = decodeAppMetaFromCoverLetter(coverLetter).coverLetter;
  const compact = compactApplicantMeta(
    meta.experience,
    meta.education,
    meta.skills,
    meta.applicantData
  );
  const encoded = toBase64Utf8(JSON.stringify(compact));
  return cleanCover ? `${cleanCover}\n\n[[PROLINK_APP_META:${encoded}]]` : `[[PROLINK_APP_META:${encoded}]]`;
}

export function decodeAppMetaFromCoverLetter(raw?: string | null): {
  coverLetter: string;
  meta: {
    experience?: string;
    education?: string;
    skills?: string[];
    applicant_data?: Record<string, any>;
  } | null;
} {
  const rawStr = typeof raw === 'string' ? raw : '';
  const match = rawStr.match(APP_META_REGEX);
  const cleanCover = rawStr.replace(APP_META_REGEX, '').replace(APP_META_PARTIAL_REGEX, '').trim();
  if (!match) {
    return { coverLetter: cleanCover, meta: null };
  }
  try {
    const parsed = JSON.parse(fromBase64Utf8(match[1]));
    return { coverLetter: cleanCover, meta: parsed && typeof parsed === 'object' ? parsed : null };
  } catch {
    return { coverLetter: cleanCover, meta: null };
  }
}

export function normalizeApplicationRow<T extends Record<string, any>>(row: T): T {
  if (!row || typeof row !== 'object') return row;
  const decoded = decodeAppMetaFromCoverLetter((row as any).cover_letter ?? (row as any).coverLetter);
  const meta = decoded.meta || {};
  const existingAppData =
    (row as any).applicant_data && typeof (row as any).applicant_data === 'object'
      ? (row as any).applicant_data
      : {};
  const mergedAppData = meta.applicant_data
    ? { ...meta.applicant_data, ...existingAppData }
    : existingAppData;
  return {
    ...row,
    cover_letter: decoded.coverLetter,
    experience: (row as any).experience || meta.experience || mergedAppData.experience || '',
    education: (row as any).education || meta.education || mergedAppData.education || '',
    skills:
      Array.isArray((row as any).skills) && (row as any).skills.length > 0
        ? (row as any).skills
        : meta.skills || mergedAppData.skills || [],
    applicant_data: Object.keys(mergedAppData).length > 0 ? mergedAppData : (row as any).applicant_data,
  };
}

export async function insertNotificationSafe(payload: Record<string, any>): Promise<boolean> {
  if (!payload || !payload.user_id) return false;
  try {
    const cleanPayload: Record<string, any> = {
      user_id: payload.user_id,
      from_id: payload.from_id ?? null,
      from_name: payload.from_name ?? null,
      from_avatar: payload.from_avatar ?? null,
      type: payload.type || 'notification',
      title: payload.title || '',
      message: payload.message || '',
      target_id: payload.target_id ?? null,
      read: false,
      created_at: payload.created_at || new Date().toISOString(),
    };
    const res = await schemaResilientRestMutation({
      table: 'notifications',
      method: 'POST',
      prefer: 'return=minimal',
      payload: cleanPayload,
      timeoutMs: 8_000,
    });
    if (!res.error) return true;
    logger.warn('[insertNotificationSafe] REST fallback returned error:', res.status, res.error?.message);
    // Secondary fallback via Supabase client with minimal schema columns
    const minimalFallback = {
      user_id: cleanPayload.user_id,
      from_id: cleanPayload.from_id,
      type: cleanPayload.type,
      target_id: cleanPayload.target_id,
      title: cleanPayload.title,
      message: cleanPayload.message,
      read: false,
      created_at: cleanPayload.created_at,
    };
    const { error } = await (supabase.from('notifications') as any).insert([minimalFallback]);
    return !error;
  } catch (err) {
    logger.warn('[insertNotificationSafe] failed:', err);
    return false;
  }
}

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
                  const r: any = await withTimeout(
                    supabase.from('profiles').select('id, role, is_admin').eq('id', data.employer_id).maybeSingle(),
                    1500,
                    'postJob.roleCheck'
                  );
                  const profile = r?.data ?? null;
                  if (profile && !profile.is_admin && (profile.role === 'seeker' || profile.role === 'باحث')) {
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
                    id: data.id || freshId,
                    title,
                    company,
                    description: finalDescription,
                    location: location || 'عن بُعد',
                    salary,
                    requirements: requirements || null,
                    job_type: jobType,
                    working_hours: workingHours || null,
                    image_url: (data.imageUrl || '').trim() || null,
                    employer_id: data.employer_id,
                    is_active: data.is_active !== undefined ? Boolean(data.is_active) : true,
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
        description: finalDescription,
        location,
        salary,
        requirements,
        job_type: jobType,
        working_hours: workingHours,
        image_url: imageUrl,
        is_active: isActive,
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

          // Fallback update if extended columns are not present — persist structured metadata inside cover_letter
          const encodedCover = encodeAppMetaInCoverLetter(coverLetterText, {
            experience: sanitizeInput(data.experience || '', 2000),
            education: sanitizeInput(data.education || '', 2000),
            skills: Array.isArray(data.skills) ? data.skills.slice(0, 50) : [],
            applicantData: data.applicantData || {},
          });
          const resMinUpdate: any = await withTimeout(
            (supabase.from('job_applications') as any)
              .update({
                cover_letter: encodedCover,
                cv_url: cvUrlText,
                applicant_name: data.applicantData?.name || undefined,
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
                const expText = sanitizeInput(data.experience || '', 2000);
                const eduText = sanitizeInput(data.education || '', 2000);
                const skillsArr = Array.isArray(data.skills) ? data.skills.slice(0, 50) : [];
                const appDataObj = data.applicantData || {};
                const encodedCover = encodeAppMetaInCoverLetter(coverLetterText, {
                  experience: expText,
                  education: eduText,
                  skills: skillsArr,
                  applicantData: appDataObj,
                });

                // 1. Try full insert (all fields including extended metadata)
                const fullPayload = {
                  id: freshId,
                  applicant_id: applicantId,
                  employer_id: employerId,
                  job_id: data.jobId,
                  cover_letter: coverLetterText,
                  cv_url: cvUrlText,
                  applicant_name: appDataObj.name || undefined,
                  applicant_avatar: appDataObj.avatar || undefined,
                  experience: expText,
                  education: eduText,
                  skills: skillsArr,
                  applicant_data: appDataObj,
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
                        .update({ cover_letter: encodedCover, cv_url: cvUrlText, applicant_name: appDataObj.name || undefined, status: 'pending' })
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

                  // 2b. Fallback level 1b: Standard columns with encoded metadata inside cover_letter
                  const standardPayload = {
                    id: freshId,
                    applicant_id: applicantId,
                    employer_id: employerId,
                    job_id: data.jobId,
                    cover_letter: encodedCover,
                    cv_url: cvUrlText,
                    applicant_name: appDataObj.name || undefined,
                    applicant_avatar: appDataObj.avatar || undefined,
                    status: 'pending'
                  };

                  const res2: any = await withTimeout((supabase.from('job_applications') as any).insert([standardPayload]).select(), 10000, 'apply.insert2');
                  if (!res2.error) return { data: res2.data, error: null };

                  console.warn("⚠️ [applyToJob] Standard payload insert returned error, attempting minimal fallback:", res2.error);

                  // 3. Fallback level 2: Minimal essential columns (still carries encoded metadata inside cover_letter)
                  const minPayload = {
                    id: freshId,
                    applicant_id: applicantId,
                    job_id: data.jobId,
                    cover_letter: encodedCover,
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
        if (result && Array.isArray((result as any).data)) {
          return {
            ...result,
            data: (result as any).data.map((row: any) => normalizeApplicationRow(row)),
          };
        }
        if (result && (result as any).data && typeof (result as any).data === 'object') {
          return {
            ...result,
            data: normalizeApplicationRow((result as any).data),
          };
        }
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
      if (!applicationId || !applicantId) {
        return { data: null, error: { message: 'معرّف الطلب أو صاحب الطلب غير متوفر' } };
      }

      // 🔒 Owner-only guard: verify authenticated token subject matches applicantId when present
      try {
        const token = getStoredAccessToken();
        if (token) {
          const parts = token.split('.');
          if (parts.length === 3) {
            const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
            const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
            const claims = JSON.parse(atob(padded));
            if (claims?.sub && claims.sub !== applicantId) {
              return { data: null, error: { message: 'لا يحق لك تعديل هذا الطلب — التعديل متاح لصاحب الطلب فقط' } };
            }
          }
        }
      } catch {
        // Non-fatal; RLS enforces auth.uid() = applicant_id on the server
      }

      const coverLetterText = decodeAppMetaFromCoverLetter(sanitizeInput(data.coverLetter || '', 3000)).coverLetter;
      const experienceText = sanitizeInput(data.experience || '', 3000);
      const educationText = sanitizeInput(data.education || '', 2000);
      const skillsList = Array.isArray(data.skills) ? data.skills.slice(0, 50) : [];
      const cvUrlText = data.cvUrl || '';
      const applicantData = data.applicantData || {};
      const nowIso = new Date().toISOString();
      const encodedCover = encodeAppMetaInCoverLetter(coverLetterText, {
        experience: experienceText,
        education: educationText,
        skills: skillsList,
        applicantData,
      });

      // 1. Update job_applications strictly scoped to the owner (applicant_id) with schema-resilient column stripping
      const fullPayload: Record<string, any> = {
        cover_letter: coverLetterText,
        cv_url: cvUrlText,
        experience: experienceText,
        education: educationText,
        skills: skillsList,
        applicant_data: applicantData,
        updated_at: nowIso,
      };
      if (applicantData.name) fullPayload.applicant_name = String(applicantData.name).trim();
      if (applicantData.avatar) fullPayload.applicant_avatar = applicantData.avatar;

      let res: any = await schemaResilientRestMutation({
        table: 'job_applications',
        method: 'PATCH',
        query: `id=eq.${encodeURIComponent(applicationId)}&applicant_id=eq.${encodeURIComponent(applicantId)}`,
        payload: fullPayload,
        prefer: 'return=representation',
        timeoutMs: 10_000,
      });

      // Transport-only fallback to supabase-js client (always scoped by applicant_id)
      if ((!res?.data || res.data.length === 0) && !res?.status) {
        try {
          res = await withTimeout(
            (supabase.from('job_applications') as any)
              .update({
                cover_letter: encodedCover,
                cv_url: cvUrlText,
                ...(applicantData.name ? { applicant_name: String(applicantData.name).trim() } : {}),
              })
              .eq('id', applicationId)
              .eq('applicant_id', applicantId)
              .select(),
            8000,
            'updateApp.clientFallback'
          );
        } catch (clientErr) {
          res = { data: null, error: clientErr };
        }
      }

      if (res?.error || !res?.data || (Array.isArray(res.data) && res.data.length === 0)) {
        return res;
      }

      // If `applicant_data` column is not yet migrated in DB, persist full edited metadata inside `cover_letter`
      const firstRow = Array.isArray(res.data) ? res.data[0] : res.data;
      const hasNativeAppDataCol = firstRow && Object.prototype.hasOwnProperty.call(firstRow, 'applicant_data');
      if (!hasNativeAppDataCol) {
        const metaPatch: Record<string, any> = {
          cover_letter: encodedCover,
          cv_url: cvUrlText,
          updated_at: nowIso,
        };
        if (applicantData.name) metaPatch.applicant_name = String(applicantData.name).trim();
        const metaRes = await schemaResilientRestMutation({
          table: 'job_applications',
          method: 'PATCH',
          query: `id=eq.${encodeURIComponent(applicationId)}&applicant_id=eq.${encodeURIComponent(applicantId)}`,
          payload: metaPatch,
          prefer: 'return=representation',
          timeoutMs: 10_000,
        });
        if (!metaRes?.error && metaRes?.data && metaRes.data.length > 0) {
          res = metaRes;
        }
      }

      // Normalize returned row so UI always sees clean cover_letter + full applicant_data
      if (Array.isArray(res.data) && res.data.length > 0) {
        res = {
          ...res,
          data: res.data.map((row: any) => ({
            ...row,
            cover_letter: coverLetterText,
            experience: experienceText,
            education: educationText,
            skills: skillsList,
            applicant_data: {
              ...(row?.applicant_data || {}),
              ...applicantData,
            },
          })),
        };
      }

      // 2. Sequentially sync all matching personal & CV fields to the applicant's profile
      //    profileService.updateProfile strips any unmigrated optional column on PGRST204/42703,
      //    so every column that exists in `profiles` in DB is updated cleanly.
      try {
        const existingCv = readStoredCvForUser(applicantId) || {};
        const incomingCv = applicantData.cv_data || applicantData.atsCV || {};
        const syncedCvData: Record<string, any> = {
          ...existingCv,
          ...incomingCv,
          name: applicantData.name !== undefined ? applicantData.name : (existingCv.name || ''),
          fullName: applicantData.name !== undefined ? applicantData.name : (existingCv.fullName || existingCv.name || ''),
          title: applicantData.title !== undefined ? applicantData.title : (existingCv.title || ''),
          phone: applicantData.phone !== undefined ? applicantData.phone : (existingCv.phone || ''),
          email: applicantData.email !== undefined ? applicantData.email : (existingCv.email || ''),
          location: applicantData.location !== undefined ? applicantData.location : (existingCv.location || ''),
          summary: applicantData.bio !== undefined ? applicantData.bio : (existingCv.summary || existingCv.bio || ''),
          bio: applicantData.bio !== undefined ? applicantData.bio : (existingCv.bio || existingCv.summary || ''),
          experienceText: data.experience !== undefined ? experienceText : (existingCv.experienceText || ''),
          educationText: data.education !== undefined ? educationText : (existingCv.educationText || ''),
          education: data.education !== undefined ? educationText : (existingCv.education || ''),
          skills: data.skills !== undefined ? skillsList : (existingCv.skills || []),
          prevWorks: applicantData.prevWorks !== undefined ? applicantData.prevWorks : (existingCv.prevWorks || []),
          workExperiences: applicantData.workExperiences !== undefined ? applicantData.workExperiences : (existingCv.workExperiences || []),
          languages: applicantData.languages !== undefined ? applicantData.languages : (existingCv.languages || ['العربية']),
          updatedAt: nowIso,
        };

        try {
          if (typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.setItem(`prolink_ats_cv_${applicantId}`, JSON.stringify(syncedCvData));
          }
        } catch { }

        const profileUpdate: Record<string, any> = {
          cv_data: syncedCvData,
          cv_updated_at: nowIso,
        };
        if (applicantData.name !== undefined && String(applicantData.name).trim()) {
          profileUpdate.name = String(applicantData.name).trim();
        }
        if (applicantData.phone !== undefined) profileUpdate.phone = applicantData.phone;
        if (applicantData.title !== undefined) {
          profileUpdate.title = applicantData.title;
          profileUpdate.display_title = applicantData.title;
          profileUpdate.displayTitle = applicantData.title;
        }
        if (applicantData.location !== undefined) profileUpdate.location = applicantData.location;
        if (applicantData.bio !== undefined) profileUpdate.bio = applicantData.bio;
        if (applicantData.industry !== undefined) profileUpdate.industry = applicantData.industry;
        if (data.experience !== undefined) profileUpdate.experience = experienceText;
        if (data.education !== undefined) profileUpdate.education = educationText;
        if (data.skills !== undefined) profileUpdate.skills = skillsList;
        if (applicantData.languages !== undefined) profileUpdate.languages = applicantData.languages;
        if (applicantData.prevWorks !== undefined) profileUpdate.prev_works = applicantData.prevWorks;
        if (applicantData.workExperiences !== undefined) profileUpdate.work_experiences = applicantData.workExperiences;
        if (cvUrlText) {
          profileUpdate.cv_url = cvUrlText;
          profileUpdate.cvUrl = cvUrlText;
        }

        await profileService.updateProfile(applicantId, profileUpdate);
      } catch (_profileErr) {
        // non-fatal – job_applications already updated
        console.warn('[jobService.updateApplication] profiles update skipped:', _profileErr);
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
