import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  Briefcase, MapPin, Info, Sparkles, FileText, Trash2, Paperclip,
  CheckCircle2, Send, Loader2, ArrowRight, GraduationCap, Clock, Globe, Plus, X
} from 'lucide-react';
import { Job, AppUser } from '../../types';
import { jobService, decodeAppMetaFromCoverLetter } from '../../lib/services/jobService';
import { supabase } from '../../lib/supabase';
import { isJobActive } from '../../lib/utils/jobCategoryUtils';

interface ApplyJobModalProps {
  applyingJob: Job | null;
  appUser: AppUser;
  allUsers?: AppUser[];
  applySuccess: boolean;
  setApplySuccess: (s: boolean) => void;
  setApplyingJob: (j: Job | null) => void;
  cvCoverLetter: string;
  setCvCoverLetter: (t: string) => void;
  cvFileObj: File | null;
  setCvFileObj: (f: File | null) => void;
  cvExperience: string;
  setCvExperience: (t: string) => void;
  cvEducation: string;
  setCvEducation: (t: string) => void;
  isApplying: boolean;
  setIsApplying: (b: boolean) => void;
  isUploadingCv: boolean;
  setIsUploadingCv: (b: boolean) => void;
  addToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
  editingApplication?: any;
  onEditSaved?: (updatedApp: any) => void;
}

interface PrevWork {
  company: string;
  role: string;
  tasks: string;
  skills: string;
  hours: string;
  salary: string;
}

export const ApplyJobModal: React.FC<ApplyJobModalProps> = ({
  applyingJob, appUser, allUsers = [], applySuccess, setApplySuccess,
  setApplyingJob, cvCoverLetter, setCvCoverLetter,
  cvFileObj, setCvFileObj, cvExperience, setCvExperience,
  cvEducation, setCvEducation, isApplying, setIsApplying,
  isUploadingCv, setIsUploadingCv, addToast,
  editingApplication, onEditSaved
}) => {
  const stripPrevWorksBlock = (raw: string) => {
    if (!raw) return '';
    return raw.split(/\n*\s*--- خبرات سابقة ---\s*\n*/)[0].trim();
  };

  const normalizeSkillsList = (raw: any): string[] => {
    if (Array.isArray(raw)) return raw.map(s => String(s).trim()).filter(Boolean);
    if (typeof raw === 'string') return raw.split(/[,\n،]+/).map(s => s.trim()).filter(Boolean);
    return [];
  };

  const [prevWorks, setPrevWorks] = useState<PrevWork[]>([]);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [applicantName, setApplicantName] = useState(appUser?.name || '');
  const [applicantPhone, setApplicantPhone] = useState((appUser as any)?.phone || '');
  const [applicantLocation, setApplicantLocation] = useState((appUser as any)?.location || '');
  const [applicantTitle, setApplicantTitle] = useState((appUser as any)?.title || (appUser as any)?.headline || '');
  const [applicantEmail, setApplicantEmail] = useState(appUser?.email || '');
  const [applicantIndustry, setApplicantIndustry] = useState((appUser as any)?.industry || '');
  const [applicantBio, setApplicantBio] = useState((appUser as any)?.bio || '');
  const [applicantSkills, setApplicantSkills] = useState<string[]>(() => normalizeSkillsList((appUser as any)?.skills));
  const [newSkillInput, setNewSkillInput] = useState('');
  const [existingCvUrl, setExistingCvUrl] = useState<string>((appUser as any)?.cv_url || (appUser as any)?.cvUrl || '');

  const atsCV = React.useMemo(() => {
    try {
      const raw = localStorage.getItem(`prolink_ats_cv_${appUser.id}`);
      if (raw) return JSON.parse(raw);
      return (appUser as any)?.cv_data || (appUser as any)?.cvData || null;
    } catch {
      return (appUser as any)?.cv_data || (appUser as any)?.cvData || null;
    }
  }, [appUser.id, (appUser as any)?.cv_data, (appUser as any)?.cvData]);

  React.useEffect(() => {
    if (editingApplication) {
      const decoded = decodeAppMetaFromCoverLetter(editingApplication.cover_letter ?? '');
      const d = {
        ...(decoded.meta?.applicant_data || {}),
        ...(editingApplication.applicant_data || {}),
      };
      const appCvData = d.cv_data || d.atsCV || {};
      setApplicantName(d.name || editingApplication.applicant_name || appUser?.name || '');
      setApplicantPhone(d.phone !== undefined ? d.phone : (appCvData.phone || (appUser as any)?.phone || ''));
      setApplicantLocation(d.location !== undefined ? d.location : (appCvData.location || (appUser as any)?.location || ''));
      setApplicantTitle(d.title !== undefined ? d.title : (appCvData.title || (appUser as any)?.title || (appUser as any)?.headline || ''));
      setApplicantEmail(d.email !== undefined ? d.email : (appCvData.email || appUser?.email || ''));
      setApplicantIndustry(d.industry !== undefined ? d.industry : ((appUser as any)?.industry || ''));
      setApplicantBio(d.bio !== undefined ? d.bio : (appCvData.summary || (appUser as any)?.bio || ''));

      const mergedSkills = normalizeSkillsList(
        (Array.isArray(d.skills) ? d.skills : null) ||
        decoded.meta?.skills ||
        editingApplication.skills ||
        appCvData.skills ||
        (appUser as any)?.skills
      );
      setApplicantSkills(mergedSkills);
      setNewSkillInput('');

      setCvCoverLetter(decoded.coverLetter ?? '');
      const rawExp = editingApplication.experience ?? decoded.meta?.experience ?? d.experience ?? appCvData.experienceText ?? '';
      setCvExperience(stripPrevWorksBlock(rawExp));
      setCvEducation(editingApplication.education ?? decoded.meta?.education ?? d.education ?? appCvData.educationText ?? '');
      setExistingCvUrl(editingApplication.cv_url || d.cvUrl || d.cv_url || (appUser as any)?.cv_url || (appUser as any)?.cvUrl || '');

      const existingPrevWorks =
        (Array.isArray(d.prevWorks) ? d.prevWorks : null) ||
        (Array.isArray(d.workExperiences) ? d.workExperiences : null) ||
        (Array.isArray(appCvData.workExperiences) && appCvData.workExperiences.length > 0 ? appCvData.workExperiences : null) ||
        (Array.isArray(appCvData.prevWorks) ? appCvData.prevWorks : []);

      setPrevWorks(
        Array.isArray(existingPrevWorks)
          ? existingPrevWorks.map((pw: any) => ({
              company: pw.company || pw.companyName || pw.company_name || '',
              role: pw.role || pw.title || pw.job_title || pw.position || '',
              tasks: pw.tasks || pw.description || pw.desc || '',
              skills: pw.skills || '',
              hours: pw.hours || pw.duration || pw.period || '',
              salary: pw.salary || '',
            }))
          : []
      );
    } else if (appUser) {
      setApplicantName(appUser.name || '');
      setApplicantPhone((appUser as any).phone || '');
      setApplicantLocation((appUser as any).location || '');
      setApplicantTitle((appUser as any).title || (appUser as any).headline || '');
      setApplicantEmail(appUser.email || '');
      setApplicantIndustry((appUser as any).industry || '');
      setApplicantBio((appUser as any).bio || '');
      setApplicantSkills(normalizeSkillsList((appUser as any).skills || atsCV?.skills));
      setExistingCvUrl((appUser as any).cv_url || (appUser as any).cvUrl || '');
      const initialWorks = atsCV?.workExperiences || (appUser as any)?.workExperiences || (appUser as any)?.work_experiences || [];
      setPrevWorks(
        Array.isArray(initialWorks)
          ? initialWorks.map((pw: any) => ({
              company: pw.company || pw.companyName || pw.company_name || '',
              role: pw.role || pw.title || pw.position || '',
              tasks: pw.tasks || pw.description || pw.desc || '',
              skills: pw.skills || '',
              hours: pw.hours || pw.duration || pw.period || '',
              salary: pw.salary || '',
            }))
          : []
      );
    }
  }, [editingApplication?.id, applyingJob?.id]);

  if (!applyingJob || !appUser) return null;

  const publisherId = applyingJob?.employer_id || (applyingJob as any)?.employerId;
  const publisher = (allUsers || []).find((u: any) => u.id === publisherId && u.id !== appUser?.id) || null;
  const coverBannerUrl = applyingJob?.image_url || publisher?.coverUrl || (publisher as any)?.cover_url;

  const handleClose = () => {
    if (!isApplying) setApplyingJob(null);
  };

  const addSkill = () => {
    const items = newSkillInput.split(/[,\n،]+/).map(s => s.trim()).filter(Boolean);
    if (items.length === 0) return;
    setApplicantSkills(prev => {
      const next = [...prev];
      items.forEach(item => {
        if (!next.some(s => s.toLowerCase() === item.toLowerCase())) {
          next.push(item);
        }
      });
      return next;
    });
    setNewSkillInput('');
  };

  const removeSkill = (idx: number) => {
    setApplicantSkills(prev => prev.filter((_, i) => i !== idx));
  };

  const addPrevWork = () => {
    setPrevWorks([...prevWorks, { company: '', role: '', tasks: '', skills: '', hours: '', salary: '' }]);
  };

  const removePrevWork = (index: number) => {
    setPrevWorks(prevWorks.filter((_, i) => i !== index));
  };

  const updatePrevWork = (index: number, field: keyof PrevWork, value: string) => {
    const updated = [...prevWorks];
    updated[index][field] = value;
    setPrevWorks(updated);
  };

  const handleSubmit = async () => {
    if (!appUser || !applyingJob) return;
    if (editingApplication) {
      const ownerId = editingApplication.applicant_id || (editingApplication as any).applicantId;
      if (ownerId && ownerId !== appUser.id) {
        addToast('لا يحق لك تعديل هذا الطلب — التعديل متاح لصاحب الطلب فقط 🔒', 'error');
        return;
      }
    } else {
      if (!isJobActive(applyingJob)) {
        addToast('عذراً، تم إغلاق التقديم على هذه الوظيفة من قِبل صاحب العمل 🔒', 'error');
        return;
      }
      const isJobPub = !appUser.isAdmin && (appUser.id === applyingJob.employer_id || appUser.id === (applyingJob as any).employerId);
      if (isJobPub) {
        addToast('أنت ناشر هذه الوظيفة، لا يمكنك التقديم عليها 🏢', 'error');
        return;
      }
    }

    const resolvedEmployerId = applyingJob.employer_id || editingApplication?.employer_id || (editingApplication?.jobs as any)?.employer_id || (editingApplication?.jobs as any)?.user_id;
    if (!resolvedEmployerId && !editingApplication) {
      addToast('لا يمكن التقديم: صاحب العمل غير محدد في هذه الوظيفة', 'error');
      return;
    }

    setIsApplying(true);
    setSubmitError(null);
    let succeeded = false;

    // Safety timeout to prevent infinite loading (35s for mobile file uploads)
    const timeoutId = setTimeout(() => {
      if (!succeeded) {
        setIsApplying(false);
        setIsUploadingCv(false);
        setSubmitError('انتهت مهلة التقديم، يرجى التحقق من اتصال الإنترنت والنقر على إعادة المحاولة.');
        addToast('انتهت مهلة التقديم. يمكنك النقر على إعادة المحاولة مباشرة دون تحديث الصفحة.', 'error');
      }
    }, 35000);

    try {
      // Preserve application CV or profile CV, or upload newly selected file
      let cvUrl = existingCvUrl || (appUser as any).cv_url || (appUser as any).cvUrl || '';
      console.log("💎 [UI_STEP_1] CV logic check...", { cvUrl });
      
      if (cvFileObj) {
        console.log("💎 [UI_STEP_2] Uploading new CV...");
        setIsUploadingCv(true);
        try {
          const { data, error: uploadError } = await jobService.uploadCV(appUser.id, cvFileObj);
          if (uploadError || !data) {
            console.warn('CV upload warning:', uploadError);
            if (cvUrl) {
              addToast('تعذر رفع السيرة الجديدة، سيتم استخدام السيرة المحفوظة');
            } else {
              throw new Error('فشل رفع السيرة الذاتية: ' + (uploadError?.message || 'خطأ أثناء الرفع'));
            }
          } else {
            cvUrl = data;
          }
        } finally {
          setIsUploadingCv(false);
        }
      }

      const cleanedExperience = stripPrevWorksBlock(cvExperience);
      const formattedPrevWorks = prevWorks
        .filter(pw => pw.company.trim() || pw.role.trim() || pw.tasks.trim())
        .map(pw =>
          `🏢 الشركة: ${pw.company}\n🎯 المسمى: ${pw.role}\n📋 المهام: ${pw.tasks}\n🛠️ المهارات: ${pw.skills}\n⏰ المدة/الساعات: ${pw.hours}\n💰 الراتب: ${pw.salary}`
        ).join('\n\n');

      const fullExperience = cleanedExperience
        ? (formattedPrevWorks ? `${cleanedExperience}\n\n--- خبرات سابقة ---\n${formattedPrevWorks}` : cleanedExperience)
        : (formattedPrevWorks || '');

      const nowIso = new Date().toISOString();
      const isEditMode = Boolean(editingApplication);
      const cleanCoverLetter = decodeAppMetaFromCoverLetter(cvCoverLetter).coverLetter;
      const pendingTypedSkills = newSkillInput
        .split(/[,\n،]+/)
        .map(s => s.trim())
        .filter(Boolean);
      const effectiveSkills = [...applicantSkills];
      pendingTypedSkills.forEach(item => {
        if (!effectiveSkills.some(s => s.toLowerCase() === item.toLowerCase())) {
          effectiveSkills.push(item);
        }
      });
      if (pendingTypedSkills.length > 0) {
        setApplicantSkills(effectiveSkills);
        setNewSkillInput('');
      }
      const finalName = applicantName.trim() || appUser.name || (appUser as any).fullName || '';
      const finalPhone = isEditMode ? applicantPhone.trim() : (applicantPhone.trim() || (appUser as any).phone || '');
      const finalTitle = isEditMode ? applicantTitle.trim() : (applicantTitle.trim() || (appUser as any).title || (appUser as any).headline || '');
      const finalLocation = isEditMode ? applicantLocation.trim() : (applicantLocation.trim() || (appUser as any).location || '');
      const finalEmail = applicantEmail.trim() || appUser.email || '';
      const finalIndustry = isEditMode ? applicantIndustry.trim() : (applicantIndustry.trim() || (appUser as any).industry || '');
      const finalBio = isEditMode ? applicantBio.trim() : (applicantBio.trim() || (appUser as any).bio || '');
      const finalEducation = cvEducation.trim() || (isEditMode ? '' : ((appUser as any).education || ''));

      const normalizedWorkExps = prevWorks.map((pw, idx) => ({
        id: `work-${idx}-${Date.now()}`,
        company: pw.company,
        role: pw.role,
        duration: pw.hours,
        hours: pw.hours,
        salary: pw.salary,
        tasks: pw.tasks,
        skills: pw.skills,
      }));

      const finalAtsCV = {
        ...(atsCV || {}),
        name: finalName,
        fullName: finalName,
        title: finalTitle,
        email: finalEmail,
        phone: finalPhone,
        location: finalLocation,
        summary: finalBio,
        bio: finalBio,
        experienceText: fullExperience || cleanedExperience,
        education: finalEducation,
        educationText: finalEducation,
        skills: effectiveSkills,
        languages: atsCV?.languages || (appUser as any).languages || ['العربية'],
        prevWorks,
        workExperiences: normalizedWorkExps,
        updatedAt: nowIso,
      };

      const applicantDataPayload: any = {
        name: finalName,
        avatar: appUser.avatar || '',
        title: finalTitle,
        industry: finalIndustry,
        location: finalLocation,
        phone: finalPhone,
        email: finalEmail,
        bio: finalBio,
        experience: fullExperience || (isEditMode ? '' : ((appUser as any).experience || '')),
        education: finalEducation,
        skills: effectiveSkills,
        cvUrl: cvUrl || '',
        cv_url: cvUrl || '',
        prevWorks,
        workExperiences: normalizedWorkExps,
        languages: finalAtsCV.languages,
        isATSVerified: true,
        atsCV: finalAtsCV,
        cv_data: finalAtsCV,
      };

      // ── If Editing existing application: update record cleanly preserving current status & ALL fields ──
      if (editingApplication) {
        const updatePayload: any = {
          cover_letter: cleanCoverLetter,
          cv_url: cvUrl,
          experience: fullExperience,
          education: finalEducation,
          skills: effectiveSkills,
          applicant_data: applicantDataPayload,
          updated_at: nowIso,
        };

        const { data: updatedRows, error: updateError } = await jobService.updateApplication(
          editingApplication.id,
          appUser.id,
          {
            coverLetter: cleanCoverLetter,
            cvUrl,
            experience: fullExperience,
            education: finalEducation,
            skills: effectiveSkills,
            applicantData: applicantDataPayload,
          }
        );

        if (updateError) throw updateError;
        if (!updatedRows || (Array.isArray(updatedRows) && updatedRows.length === 0)) {
          throw new Error('تعذر حفظ التعديلات على الخادم: تأكد من تسجيل الدخول وصلاحيات الطلب');
        }

        const serverRow = Array.isArray(updatedRows) ? updatedRows[0] : updatedRows;

        // 🔔 Send immediate notification to employer that applicant updated their application
        const employerId = resolvedEmployerId;
        if (employerId) {
          try {
            const seekerName = finalName || 'متقدم للوظيفة';
            const jobTitle = applyingJob.title || 'الوظيفة';
            await (supabase.from('notifications') as any).insert([{
              user_id: employerId,
              to_id: employerId,
              from_id: appUser.id,
              from_name: seekerName,
              from_avatar: appUser.avatar || null,
              type: 'application_updated',
              title: `تحديث في طلب تقديم من ${seekerName} 📝`,
              message: `قام المتقدم ${seekerName} بتحديث بيانات طلبه لوظيفة "${jobTitle}".`,
              data: {
                application_id: editingApplication.id,
                job_id: applyingJob.id,
                job_title: jobTitle,
                company: applyingJob.company || '',
                applicant_name: seekerName,
                applicant_id: appUser.id,
                target_tab: 'jobs',
                sub_tab: 'requests'
              },
              read: false,
              created_at: nowIso
            }]);
          } catch (notifErr) {
            console.warn('Employer notification warning:', notifErr);
          }
        }

        clearTimeout(timeoutId);
        succeeded = true;
        const mergedUpdatedApp = {
          ...editingApplication,
          ...(serverRow && typeof serverRow === 'object' ? serverRow : {}),
          ...updatePayload,
          cover_letter: cleanCoverLetter,
          experience: fullExperience,
          education: finalEducation,
          skills: effectiveSkills,
          applicantName: finalName,
          applicant_data: {
            ...(editingApplication.applicant_data || {}),
            ...((serverRow && serverRow.applicant_data) || {}),
            ...applicantDataPayload,
          },
        };
        try {
          window.dispatchEvent(new CustomEvent('prolink_application_updated', { detail: mergedUpdatedApp }));
          window.dispatchEvent(new CustomEvent('prolink_cv_updated', { detail: finalAtsCV }));
          // 🔄 Sync ALL updated personal & CV fields back to the global appUser state
          const profileFields: Record<string, any> = {
            name: finalName,
            phone: finalPhone,
            title: finalTitle,
            display_title: finalTitle,
            displayTitle: finalTitle,
            location: finalLocation,
            bio: finalBio,
            industry: finalIndustry,
            experience: fullExperience,
            education: finalEducation,
            skills: effectiveSkills,
            prevWorks,
            prev_works: prevWorks,
            workExperiences: normalizedWorkExps,
            work_experiences: normalizedWorkExps,
            languages: finalAtsCV.languages,
            cv_data: finalAtsCV,
            cvData: finalAtsCV,
            cv_updated_at: nowIso,
            updated_at: nowIso,
          };
          if (cvUrl) {
            profileFields.cv_url = cvUrl;
            profileFields.cvUrl = cvUrl;
          }
          window.dispatchEvent(new CustomEvent('prolink_profile_updated', { detail: profileFields }));
        } catch (_) {}
        addToast('تم حفظ التعديلات وتحديث ملفك الشخصي وإشعار صاحب العمل بنجاح! 🚀', 'success');
        setSubmitError(null);
        setCvFileObj(null);
        setIsApplying(false);
        setIsUploadingCv(false);
        if (onEditSaved) {
          onEditSaved(mergedUpdatedApp);
        }
        setApplyingJob(null);
        return;
      }

      console.log("💎 [UI_STEP_3] Calling service.applyToJob...");
      const applyResult = await jobService.applyToJob(appUser.id, applyingJob.employer_id!, {
        jobId: applyingJob.id,
        coverLetter: cleanCoverLetter,
        cvUrl,
        experience: fullExperience,
        education: finalEducation,
        skills: effectiveSkills,
        applicantData: applicantDataPayload
      });
      
      if (applyResult.error) throw applyResult.error;

      const insertedRow = Array.isArray((applyResult as any)?.data)
        ? (applyResult as any).data[0]
        : (applyResult as any)?.data;
      const newAppId = insertedRow?.id || `sent-${Date.now()}`;

      // 🔔 Notify employer with explicit sender name & avatar
      if (applyingJob.employer_id && applyingJob.employer_id !== appUser.id) {
        try {
          const seekerName = finalName || 'متقدم للوظيفة';
          const jobTitle = applyingJob.title || 'الوظيفة';
          await (supabase.from('notifications') as any).insert([{
            user_id: applyingJob.employer_id,
            to_id: applyingJob.employer_id,
            from_id: appUser.id,
            from_name: seekerName,
            from_avatar: appUser.avatar || null,
            type: 'job_application',
            title: `طلب توظيف جديد من ${seekerName} 💼`,
            message: `قدّم ${seekerName} على وظيفة "${jobTitle}". اضغط لمراجعة بياناته وسيرته الذاتية.`,
            data: {
              application_id: newAppId,
              job_id: applyingJob.id,
              job_title: jobTitle,
              company: applyingJob.company || '',
              applicant_name: seekerName,
              applicant_id: appUser.id,
              target_tab: 'jobs',
              sub_tab: 'requests'
            },
            read: false,
            created_at: new Date().toISOString()
          }]);
        } catch (notifErr) {
          console.warn('Employer new-application notification warning:', notifErr);
        }
      }

      clearTimeout(timeoutId);
      succeeded = true;
      setApplySuccess(true);
      setSubmitError(null);

      if ((applyResult as any).isUpdated) {
        addToast('تم تحديث طلب التقديم الخاص بك بنجاح! 🚀');
      }

      // ⚡ Optimistic broadcast to instant-sync sentApplications across all views
      try {
        const optimisticApp = {
          id: newAppId,
          job_id: applyingJob.id,
          applicant_id: appUser.id,
          employer_id: applyingJob.employer_id,
          cover_letter: cleanCoverLetter,
          cv_url: cvUrl,
          experience: fullExperience,
          education: finalEducation,
          skills: effectiveSkills,
          status: 'pending',
          created_at: new Date().toISOString(),
          jobTitle: applyingJob.title || 'وظيفة',
          company: applyingJob.company || 'شركة',
          applicant_data: applicantDataPayload
        };
        window.dispatchEvent(new CustomEvent('prolink_application_sent', { detail: optimisticApp }));
      } catch (_) {}
      
      try { if (window.refreshApplications) window.refreshApplications(); } catch (_) {}

      setTimeout(() => {
        setApplySuccess(false);
        setApplyingJob(null);
        setCvFileObj(null);
        setCvExperience('');
        setCvEducation('');
        setCvCoverLetter('');
        setPrevWorks([]);
        setIsApplying(false);
      }, 2800);

    } catch (e: any) {
      clearTimeout(timeoutId);
      console.error('Apply error:', e);
      const errText = e.message || 'خطأ غير معروف أثناء الإرسال';
      setSubmitError(errText);
      addToast('تعذر إرسال طلب التقديم: ' + errText + ' — يمكنك إعادة المحاولة الآن.', 'error');
    } finally {
      if (!succeeded) {
        setIsApplying(false);
        setIsUploadingCv(false);
      }
    }
  };

  // 🚫 إخفاء البار السفلي بالكامل أثناء فتح التقديم أو التعديل
  useEffect(() => {
    document.body.classList.add('hide-bottom-nav');
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.classList.remove('hide-bottom-nav');
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  const modalContent = (
    <motion.div
      initial={{ y: '100%' }}
      animate={{ y: 0 }}
      exit={{ y: '100%' }}
      transition={{ type: 'spring', stiffness: 380, damping: 38 }}
      className="fixed inset-0 h-[100dvh] max-h-[100dvh] z-[400] bg-white dark:bg-slate-900 flex flex-col overflow-hidden"
      dir="rtl"
    >
      <div className="flex flex-col w-full flex-1 min-h-0 max-w-2xl mx-auto relative overflow-hidden">
        {/* ── Success overlay ── */}
        <AnimatePresence>
          {applySuccess && (
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="absolute inset-0 z-50 bg-white dark:bg-slate-900 flex flex-col items-center justify-center p-8 text-center"
            >
              <motion.div
                initial={{ scale: 0 }} animate={{ scale: 1 }}
                transition={{ type: 'spring', bounce: 0.65, delay: 0.1 }}
                className="w-24 h-24 bg-emerald-100 dark:bg-emerald-950/60 rounded-full flex items-center justify-center mb-6"
              >
                <CheckCircle2 size={48} className="text-emerald-500" />
              </motion.div>
              <h3 className="text-2xl font-black text-slate-800 dark:text-white mb-2">تم الإرسال بنجاح! 🎉</h3>
              <p className="text-sm font-bold text-slate-500 dark:text-slate-400 leading-relaxed max-w-xs">
                تم إيصال ملفك الاحترافي لمدير التوظيف. تابع رسائلك للردّ. حظاً موفقاً!
              </p>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ── Header (Sticky Top with Safe Area, zero overlap with Navbar) ── */}
        <div
          className="shrink-0 bg-gradient-to-bl from-[#0a66c2] via-[#0d5ca8] to-[#003d7a] pb-4 px-4 sm:px-5 text-white relative overflow-hidden shadow-md z-20"
          style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 12px)' }}
        >
          <div className="w-10 h-1 bg-white/30 rounded-full mx-auto mb-2.5" />
          {coverBannerUrl ? (
            <img src={coverBannerUrl} alt="" className="absolute inset-0 w-full h-full object-cover opacity-35 mix-blend-overlay pointer-events-none" />
          ) : (
            <div className="absolute -top-8 -left-8 w-36 h-36 bg-white/5 rounded-full blur-2xl pointer-events-none" />
          )}
          
          <div className="flex items-center justify-between gap-3 mb-3 relative z-10">
            <button
              type="button"
              onClick={handleClose}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-white/15 hover:bg-white/25 active:scale-95 rounded-2xl transition-all border border-white/20 text-white text-xs font-black shadow-sm cursor-pointer"
              title="رجوع"
            >
              <ArrowRight size={17} />
              <span>رجوع</span>
            </button>
            <span className="text-[10px] font-black text-blue-100 bg-white/15 px-3 py-1 rounded-full border border-white/20">
              {editingApplication ? 'تعديل بيانات طلب التقديم 📝' : 'إكمال التقديم المهني'}
            </span>
          </div>

          <div className="flex items-center gap-3.5 relative z-10">
            {publisher?.avatar ? (
              <img
                src={publisher.avatar}
                alt={publisher.name || applyingJob.company}
                className="w-12 h-12 rounded-2xl object-cover border-2 border-white/30 shadow-lg shrink-0"
              />
            ) : (
              <div className="w-12 h-12 bg-white/15 backdrop-blur-xl rounded-2xl flex items-center justify-center border border-white/20 shadow-lg shrink-0">
                <Briefcase size={22} className="text-white" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <h2 className="text-base md:text-lg font-black tracking-tight leading-snug truncate text-white">{applyingJob.title}</h2>
              <p className="text-blue-100/90 text-xs font-bold flex items-center gap-1.5 truncate mt-0.5">
                <MapPin size={11} className="text-blue-200 shrink-0" />
                {publisher?.name && publisher.name !== applyingJob.company
                  ? `${publisher.name} (${applyingJob.company})`
                  : applyingJob.company} • {applyingJob.location || 'عن بُعد'}
              </p>
            </div>
          </div>
        </div>

        {/* ── Body ── */}
        <div
          className="p-4 sm:p-5 md:p-6 space-y-5 flex-1 min-h-0 overflow-y-auto overflow-x-hidden pro-scrollbar overscroll-y-contain"
          style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-y' }}
        >

          {/* Profile card */}
          <div className="flex items-center gap-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl p-4 border border-slate-100 dark:border-slate-700/60">
            <img
              src={appUser.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(applicantName || appUser.name)}&background=random`}
              className="w-12 h-12 rounded-full border-2 border-white shadow-md object-cover shrink-0"
              referrerPolicy="no-referrer"
            />
            <div className="flex-1 min-w-0">
              <p className="font-black text-slate-800 dark:text-white text-sm truncate">{applicantName || appUser.name}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium truncate">
                {applicantTitle || applicantIndustry || applicantBio?.slice(0, 40) || 'باحث عن عمل'}
              </p>
            </div>
          </div>

          {/* ATS CV Linked Notice */}
          {atsCV && (
            <div className="p-3.5 rounded-2xl bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-950/40 dark:to-indigo-950/40 border border-blue-200 dark:border-blue-800/40 flex items-center justify-between gap-3 shadow-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                  <Sparkles size={16} />
                </div>
                <div className="min-w-0">
                  <h5 className="text-xs font-black text-blue-900 dark:text-blue-200 truncate">سيرتك الذاتية المعتمدة (ATS) مرتبطة بالطلب</h5>
                  <p className="text-[10px] text-blue-600 dark:text-blue-300 font-bold">تم تضمين خبراتك ومهاراتك ولغاتك الموثقة تلقائياً مع هذا الطلب 🛡️</p>
                </div>
              </div>
              <span className="text-[10px] font-black px-2.5 py-1 rounded-full bg-blue-600 text-white shrink-0">
                معتمد ATS
              </span>
            </div>
          )}

          {/* Auto-filled & FULLY editable applicant summary */}
          <div className="bg-blue-50/50 dark:bg-slate-800/50 rounded-2xl p-4 space-y-3 border border-blue-100/60 dark:border-slate-700/60">
            <p className="text-[10px] font-black text-blue-600 dark:text-blue-400 uppercase tracking-widest">
              بياناتك المرسلة في الطلب (يمكنك مراجعتها وتعديل أي حقل)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="min-w-0 bg-white dark:bg-slate-900 rounded-xl p-2.5 border border-slate-100 dark:border-slate-700">
                <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1 block">الاسم الكامل</label>
                <input
                  value={applicantName}
                  onChange={e => setApplicantName(e.target.value)}
                  placeholder="الاسم الكامل"
                  className="w-full min-w-0 text-xs font-bold text-slate-800 dark:text-white bg-transparent outline-none"
                />
              </div>
              <div className="min-w-0 bg-white dark:bg-slate-900 rounded-xl p-2.5 border border-slate-100 dark:border-slate-700">
                <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1 block">رقم الهاتف</label>
                <input
                  value={applicantPhone}
                  onChange={e => setApplicantPhone(e.target.value)}
                  placeholder="07xxxxxxxxx"
                  dir="ltr"
                  className="w-full min-w-0 text-xs font-bold text-slate-800 dark:text-white bg-transparent outline-none text-right"
                />
              </div>
              <div className="min-w-0 bg-white dark:bg-slate-900 rounded-xl p-2.5 border border-slate-100 dark:border-slate-700">
                <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1 block">المسمى الوظيفي</label>
                <input
                  value={applicantTitle}
                  onChange={e => setApplicantTitle(e.target.value)}
                  placeholder="مثال: محاسب / مهندس برمجيات"
                  className="w-full min-w-0 text-xs font-bold text-slate-800 dark:text-white bg-transparent outline-none"
                />
              </div>
              <div className="min-w-0 bg-white dark:bg-slate-900 rounded-xl p-2.5 border border-slate-100 dark:border-slate-700">
                <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1 block">الموقع / المحافظة</label>
                <input
                  value={applicantLocation}
                  onChange={e => setApplicantLocation(e.target.value)}
                  placeholder="بغداد / أربيل..."
                  className="w-full min-w-0 text-xs font-bold text-slate-800 dark:text-white bg-transparent outline-none"
                />
              </div>
              <div className="min-w-0 bg-white dark:bg-slate-900 rounded-xl p-2.5 border border-slate-100 dark:border-slate-700">
                <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1 block">البريد الإلكتروني</label>
                <input
                  type="email"
                  value={applicantEmail}
                  onChange={e => setApplicantEmail(e.target.value)}
                  placeholder="name@example.com"
                  dir="ltr"
                  className="w-full min-w-0 text-xs font-bold text-slate-800 dark:text-white bg-transparent outline-none text-right"
                />
              </div>
              <div className="min-w-0 bg-white dark:bg-slate-900 rounded-xl p-2.5 border border-slate-100 dark:border-slate-700">
                <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1 block">القطاع / الاختصاص</label>
                <input
                  value={applicantIndustry}
                  onChange={e => setApplicantIndustry(e.target.value)}
                  placeholder="مثال: تقنية، هندسة، مبيعات..."
                  className="w-full min-w-0 text-xs font-bold text-slate-800 dark:text-white bg-transparent outline-none"
                />
              </div>
            </div>

            {/* Bio */}
            <div className="bg-white dark:bg-slate-900 rounded-xl p-2.5 border border-slate-100 dark:border-slate-700">
              <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1 block">النبذة التعريفية المختصرة</label>
              <textarea
                rows={2}
                value={applicantBio}
                onChange={e => setApplicantBio(e.target.value)}
                placeholder="اكتب نبذة مختصرة عن تخصصك وأبرز إنجازاتك..."
                className="w-full text-xs font-medium text-slate-800 dark:text-white bg-transparent outline-none resize-none"
              />
            </div>

            {/* Editable Skills */}
            <div className="bg-white dark:bg-slate-900 rounded-xl p-3 border border-slate-100 dark:border-slate-700 space-y-2.5 overflow-hidden">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">المهارات (يمكنك الإضافة أو الحذف)</p>
                <span className="text-[9px] font-black text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30 px-2 py-0.5 rounded-full shrink-0">
                  {applicantSkills.length} مهارة
                </span>
              </div>
              {applicantSkills.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {applicantSkills.map((s: string, i: number) => (
                    <span
                      key={`${s}-${i}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 rounded-lg text-[10px] font-black border border-blue-100 dark:border-blue-800/40"
                    >
                      <span>{s}</span>
                      <button
                        type="button"
                        onClick={() => removeSkill(i)}
                        className="text-blue-400 hover:text-red-500 transition-colors cursor-pointer shrink-0"
                        title="إزالة المهارة"
                      >
                        <X size={11} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <div className="flex items-center gap-2 pt-1 w-full">
                <input
                  value={newSkillInput}
                  onChange={e => setNewSkillInput(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addSkill(); } }}
                  placeholder="أضف مهارة جديدة..."
                  className="min-w-0 flex-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 dark:text-white outline-none focus:border-blue-400"
                />
                <button
                  type="button"
                  onClick={addSkill}
                  className="shrink-0 whitespace-nowrap px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-[11px] font-black inline-flex items-center justify-center gap-1 cursor-pointer active:scale-95 transition-all shadow-xs"
                >
                  <Plus size={13} />
                  <span>إضافة مهارة</span>
                </button>
              </div>
            </div>
          </div>

          {/* Extra fields */}
          <div className="space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
              <Sparkles size={14} className="text-amber-500 shrink-0" />
              <p className="text-[10px] font-black text-slate-700 dark:text-slate-300 uppercase tracking-widest">رسالة التقديم، الخبرة، المؤهل والأعمال السابقة</p>
            </div>

            {/* Cover letter */}
            <div>
              <label htmlFor="apply-cover-letter" className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5 block">رسالة التقديم (Cover Letter)</label>
              <textarea
                id="apply-cover-letter"
                name="coverLetter"
                placeholder="اكتب رسالة مهنية قصيرة تعبّر فيها عن دوافعك ولماذا أنت المرشح المثالي..."
                className="w-full bg-slate-50 dark:bg-slate-800/80 text-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 rounded-2xl px-4 py-3.5 text-sm font-medium min-h-[110px] focus:ring-4 focus:ring-blue-50 dark:focus:ring-blue-900/30 focus:border-blue-300 outline-none resize-none leading-relaxed transition-all"
                value={cvCoverLetter}
                onChange={e => setCvCoverLetter(e.target.value)}
              />
            </div>

            {/* Experience + Education */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label htmlFor="apply-experience" className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5 flex items-center gap-1">
                  <Clock size={10} /> سنوات الخبرة الكلية / خلاصة الخبرة
                </label>
                <input
                  id="apply-experience"
                  name="experience"
                  placeholder="مثال: 5 سنوات في الإدارة والمبيعات"
                  className="w-full min-w-0 bg-slate-50 dark:bg-slate-800/80 text-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-xs font-bold focus:ring-4 focus:ring-blue-50 outline-none transition-all"
                  value={cvExperience}
                  onChange={e => setCvExperience(e.target.value)}
                  autoComplete="off"
                />
              </div>
              <div className="min-w-0">
                <label htmlFor="apply-education" className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5 flex items-center gap-1">
                  <GraduationCap size={10} /> المؤهل العلمي
                </label>
                <input
                  id="apply-education"
                  name="education"
                  placeholder="مثال: بكالوريوس / ماجستير"
                  className="w-full min-w-0 bg-slate-50 dark:bg-slate-800/80 text-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-xs font-bold focus:ring-4 focus:ring-blue-50 outline-none transition-all"
                  value={cvEducation}
                  onChange={e => setCvEducation(e.target.value)}
                  autoComplete="off"
                />
              </div>
            </div>

            {/* --- Previous Jobs Section --- */}
            <div className="space-y-4 pt-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1.5">
                  <Briefcase size={11} />
                  <span>خبرات العمل السابقة ({prevWorks.length})</span>
                </label>
                <button 
                  type="button"
                  onClick={addPrevWork}
                  className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 text-[11px] font-black text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30 px-3.5 py-2 rounded-xl border border-blue-100 dark:border-blue-800/40 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-all cursor-pointer active:scale-95 shadow-xs"
                >
                  <Plus size={13} />
                  <span>إضافة خبرة / عمل سابق</span>
                </button>
              </div>

              <div className="space-y-4">
                {prevWorks.map((work, idx) => (
                  <motion.div 
                    initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
                    key={idx} className="bg-slate-50 dark:bg-slate-800/70 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-700 space-y-3 overflow-hidden"
                  >
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/70 dark:border-slate-700/70">
                      <span className="text-[10px] font-black text-blue-600 dark:text-blue-400">
                        الخبرة العملية #{idx + 1}
                      </span>
                      <button 
                        type="button"
                        onClick={() => removePrevWork(idx)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-black text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition-all cursor-pointer shrink-0"
                      >
                        <Trash2 size={13} />
                        <span>حذف</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="min-w-0 space-y-1">
                        <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">الشركة</p>
                        <input 
                          value={work.company} onChange={e => updatePrevWork(idx, 'company', e.target.value)}
                          placeholder="اسم الشركة أو المؤسسة"
                          className="w-full min-w-0 bg-white dark:bg-slate-900 text-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-bold outline-none focus:border-blue-400"
                        />
                      </div>
                      <div className="min-w-0 space-y-1">
                        <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">المسمى الوظيفي</p>
                        <input 
                          value={work.role} onChange={e => updatePrevWork(idx, 'role', e.target.value)}
                          placeholder="مسمى الدور الوظيفي"
                          className="w-full min-w-0 bg-white dark:bg-slate-900 text-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-bold outline-none focus:border-blue-400"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">المهام والمسؤوليات</p>
                      <textarea 
                        value={work.tasks} onChange={e => updatePrevWork(idx, 'tasks', e.target.value)}
                        placeholder="أهم المهام والإنجازات..."
                        className="w-full min-w-0 bg-white dark:bg-slate-900 text-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-medium outline-none focus:border-blue-400 min-h-[60px] resize-none"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="min-w-0 space-y-1">
                        <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">المهارات المستخدمة</p>
                        <input 
                          value={work.skills} onChange={e => updatePrevWork(idx, 'skills', e.target.value)}
                          placeholder="مثال: Excel، إدارة فرق..."
                          className="w-full min-w-0 bg-white dark:bg-slate-900 text-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-bold outline-none focus:border-blue-400"
                        />
                      </div>
                      <div className="min-w-0 space-y-1">
                        <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">المدة / الساعات والراتب</p>
                        <div className="flex items-center gap-2 w-full">
                           <input 
                             placeholder="المدة / الساعات" value={work.hours} onChange={e => updatePrevWork(idx, 'hours', e.target.value)}
                             className="min-w-0 flex-1 bg-white dark:bg-slate-900 text-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-2 text-[10px] font-bold outline-none focus:border-blue-400"
                           />
                           <input 
                             placeholder="الراتب" value={work.salary} onChange={e => updatePrevWork(idx, 'salary', e.target.value)}
                             className="min-w-0 flex-1 bg-white dark:bg-slate-900 text-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-2 text-[10px] font-bold outline-none focus:border-blue-400"
                           />
                        </div>
                      </div>
                    </div>
                  </motion.div>
                ))}
              </div>
            </div>

            {/* CV Upload (Admin Only - Regular seekers use platform certified ATS CV) */}
            {(appUser?.isAdmin || (appUser as any)?.is_admin) && (
              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5 block">السيرة الذاتية (PDF / Word) [للإدارة فقط]</label>
                <label
                  htmlFor="cv-upload-main"
                  className={`w-full border-2 border-dashed rounded-2xl p-5 flex flex-col items-center justify-center cursor-pointer transition-all block ${
                    cvFileObj || existingCvUrl ? 'bg-blue-50 dark:bg-blue-950/30 border-blue-300 dark:border-blue-700' : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 hover:border-blue-200 hover:bg-blue-50/30'
                  }`}
                >
                  {cvFileObj || existingCvUrl ? (
                    <div className="flex items-center gap-3 w-full">
                      <div className="p-2.5 bg-blue-600 text-white rounded-xl shadow"><FileText size={20} /></div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-black text-slate-800 dark:text-white truncate">{cvFileObj ? cvFileObj.name : 'السيرة الذاتية المرفوعة مسبقاً'}</p>
                        <p className="text-[10px] text-slate-400 font-bold">{cvFileObj ? `${(cvFileObj.size / 1024 / 1024).toFixed(2)} MB` : 'جاهزة للإرسال — اضغط لاستبدالها'}</p>
                      </div>
                      {cvFileObj && (
                        <button
                          type="button"
                          onClick={e => { e.preventDefault(); e.stopPropagation(); setCvFileObj(null); }}
                          className="p-2 hover:bg-red-50 text-red-400 rounded-xl transition-colors"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  ) : (
                    <>
                      <div className="p-3 bg-white dark:bg-slate-900 rounded-2xl shadow-sm text-slate-300 mb-3"><Paperclip size={24} /></div>
                      <p className="text-xs font-bold text-slate-600 dark:text-slate-300">اضغط لرفع السيرة الذاتية</p>
                      <p className="text-[10px] text-slate-400 font-medium mt-1">PDF, DOC, DOCX — الحد الأقصى 20 ميجابايت</p>
                    </>
                  )}
                  <input
                    id="cv-upload-main" type="file" className="hidden"
                    accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      if (file.size > 20 * 1024 * 1024) { addToast('حجم الملف يجب أن لا يتجاوز 20 ميجابايت', 'error'); return; }
                      
                      // تجميد فوري لمحتوى الملف في الذاكرة RAM لحمايته من إفراغ نظام الهاتف
                      try {
                        const ab = await file.arrayBuffer();
                        const mime = file.type || 'application/pdf';
                        const frozen = new File([new Blob([ab], { type: mime })], file.name, { type: mime });
                        (frozen as any)._ab = ab;
                        setCvFileObj(frozen);
                      } catch (readErr) {
                        console.warn('[ApplyJobModal] Could not pre-read arrayBuffer, using raw file:', readErr);
                        setCvFileObj(file);
                      }
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            )}
          </div>
        </div>

        {/* ── Footer (Sticky Bottom with Safe Area) ── */}
        <div
          className="sticky bottom-0 shrink-0 z-30 p-4 md:p-5 border-t border-slate-100 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl shadow-[0_-8px_25px_rgba(0,0,0,0.06)]"
          style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 20px)' }}
        >
          {submitError && (
            <div className="mb-2.5 p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/40 text-red-600 dark:text-red-400 text-xs font-bold flex items-center justify-between gap-2 animate-in fade-in">
              <span className="truncate flex-1 text-[11px]">{submitError}</span>
              <button
                type="button"
                onClick={handleSubmit}
                disabled={isApplying || isUploadingCv}
                className="shrink-0 px-2.5 py-1 bg-red-600 hover:bg-red-700 active:scale-95 text-white rounded-lg text-[10px] font-black transition-all"
              >
                إعادة المحاولة 🔄
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handleSubmit}
            disabled={isApplying || isUploadingCv}
            className={`w-full py-3.5 md:py-4 rounded-2xl font-black text-sm flex items-center justify-center gap-2.5 transition-all shadow-lg active:scale-[0.98] cursor-pointer ${
              isApplying || isUploadingCv
                ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed shadow-none'
                : 'bg-gradient-to-r from-[#0a66c2] via-[#0052a3] to-[#003d7a] hover:brightness-110 text-white shadow-blue-500/25 hover:shadow-blue-500/40'
            }`}
          >
            {isUploadingCv ? (
              <div className="flex items-center gap-2">
                <Loader2 size={16} className="animate-spin" />
                <span>جاري رفع الملف...</span>
              </div>
            ) : isApplying ? (
              <div className="flex items-center gap-2">
                <Loader2 size={16} className="animate-spin" />
                <span>جاري الإرسال...</span>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Send size={16} />
                <span>{editingApplication ? 'حفظ التعديلات وإشعار صاحب العمل 🚀' : 'إرسال التقديم الاحترافي ⚡'}</span>
              </div>
            )}
          </button>
        </div>
      </div>
    </motion.div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
