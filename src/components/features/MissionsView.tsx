import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Plus, Search, Briefcase, BookOpen, Sparkles, RefreshCw, MapPin } from 'lucide-react';
import { jobService, decodeAppMetaFromCoverLetter } from '../../lib/services/jobService';
import { courseService } from '../../lib/services/courseService';
import { filterAndRankJobs } from '../../lib/services/matchingService';
import { supabase } from '../../lib/supabase';
import { Job, AppUser, Course } from '../../types';
import { useAppContext } from '../../contexts/AppContext';
import { sanitizeInput } from '../../lib/utils/sanitize';
import { isJobPoster, isUserAdmin } from '../../lib/utils/roleUtils';
import { SkeletonJobCardCompact, SkeletonJobCard, SkeletonApplicationCard } from '../ui';
import { RecedeCard } from '../common/RecedeCard';
import { SuggestedCandidates } from './missions/SuggestedCandidates';
import { DetailFeedPage } from './DetailFeedPage';
import {
  JobCard,
  JobDetailModal,
  JobPostForm,
  ApplicationsListView,
  MyJobsView,
  CoursesView,
  PostCourseModal,
  CoursePostForm,
  CoursePostFormData,
  AnalyticsDashboard,
} from './missions';

import { getJobCategory, isJobActive } from '../../lib/utils/jobCategoryUtils';
import { withSessionRecovery } from '../../lib/services/sessionRecovery';

interface MissionsViewProps {
  jobs: Job[];
  appUser: AppUser | null;
  allUsers: AppUser[];
  addToast: (m: string, t?: any) => void;
  messages: any[];
  onApplyJob: (job: Job) => void;
  setActiveTab?: (tab: string) => void;
  onPublisherClick?: (user: any, job?: any) => void;
  initialSelectedJob?: Job | null;
  onClearInitialJob?: () => void;
  onViewJob?: (job: Job, jobsList?: Job[]) => void;
}

const EMPTY_JOB_FORM = {
  title: '', company: '', description: '', requirements: '',
  location: '', salary: '', jobType: 'دوام كامل', category: '', working_hours: '', imageUrl: '', is_active: true
};

const EMPTY_COURSE_FORM: CoursePostFormData = {
  title: '',
  description: '',
  requirements: '',
  outcomes: '',
  image_url: '',
  duration: '',
  price: 'مجاني',
  level: 'مبتدئ',
  is_active: true,
};

type MainTab = 'jobs' | 'courses';
type JobSubTab = 'discover' | 'my-posts' | 'requests' | 'analytics';

export function MissionsView({
  jobs, appUser, allUsers, addToast, messages, onApplyJob, setActiveTab, onPublisherClick,
  initialSelectedJob, onClearInitialJob, onViewJob
}: MissionsViewProps) {
  const { refreshData, markJobApplicationNotificationsAsRead, handleDeleteJob: deleteJobGlobal, setJobs } = useAppContext();
  const isAdmin = isUserAdmin(appUser);

  const [mainTab, setMainTab] = useState<MainTab>('jobs');
  const [activeSubTab, setActiveSubTab] = useState<JobSubTab>('discover');
  const [isPosting, setIsPosting] = useState(false);
  const [isPostingCourse, setIsPostingCourse] = useState(false);
  const [showPostForm, setShowPostForm] = useState(false);

  useEffect(() => {
    if (!isAdmin && mainTab === 'courses') {
      setMainTab('jobs');
    }
  }, [isAdmin, mainTab]);
  const [showPostCourse, setShowPostCourse] = useState(false);
  const [selectedJobDetails, setSelectedJobDetails] = useState<Job | null>(null);

  const handleOpenJobDetail = (job: Job) => {
    const jobsList = filteredJobs.length > 0 ? filteredJobs.map(r => r.job) : jobs;
    if (onViewJob) {
      onViewJob(job, jobsList);
    } else {
      setSelectedJobDetails(job);
    }
  };

  useEffect(() => {
    if (initialSelectedJob) {
      handleOpenJobDetail(initialSelectedJob);
      onClearInitialJob?.();
    }
  }, [initialSelectedJob]);

  const [formData, setFormData] = useState(EMPTY_JOB_FORM);
  const [courseFormData, setCourseFormData] = useState<CoursePostFormData>(EMPTY_COURSE_FORM);
  const [searchTitle, setSearchTitle] = useState('');
  const [searchLocation, setSearchLocation] = useState('');
  const [filterType, setFilterType] = useState('الكل');
  const [editingJobId, setEditingJobId] = useState<string | null>(null);
  const [editingCourseId, setEditingCourseId] = useState<string | null>(null);
  const [editCourseData, setEditCourseData] = useState<Course | null>(null);
  const [jobToDelete, setJobToDelete] = useState<string | null>(null);
  const [incomingApplications, setIncomingApplications] = useState<any[]>([]);
  const [sentApplications, setSentApplications] = useState<any[]>([]);
  const [appsLoading, setAppsLoading] = useState(false);

  const [seenAppIds, setSeenAppIds] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem(`prolink_seen_apps_${appUser?.id}`);
      return raw ? new Set(JSON.parse(raw)) : new Set<string>();
    } catch { return new Set<string>(); }
  });

  const markAllIncomingAsSeen = React.useCallback(() => {
    if (!appUser?.id || incomingApplications.length === 0) return;
    const allIds = incomingApplications.map(a => a.id);

    setSeenAppIds(prev => {
      const hasUnseen = allIds.some(id => !prev.has(id));
      if (!hasUnseen) return prev; // 🛡️ CRITICAL: Stop infinite re-render loop if all are already seen

      const updated = new Set([...prev, ...allIds]);
      try {
        localStorage.setItem(`prolink_seen_apps_${appUser.id}`, JSON.stringify(Array.from(updated)));
        window.dispatchEvent(new Event('prolink_seen_apps_updated'));
      } catch (_) { }
      return updated;
    });

    if (markJobApplicationNotificationsAsRead) {
      markJobApplicationNotificationsAsRead();
    }
  }, [appUser?.id, incomingApplications, markJobApplicationNotificationsAsRead]);

  // When employer opens requests tab, mark them as seen and clear notifications
  useEffect(() => {
    if (activeSubTab === 'requests' && incomingApplications.length > 0) {
      markAllIncomingAsSeen();
    }
  }, [activeSubTab, incomingApplications.length, markAllIncomingAsSeen]);

  // 🔔 Listen for deep link events to switch Job sub-tabs (e.g. from Notifications)
  useEffect(() => {
    const handleOpenJobsTab = (e: any) => {
      const tab = e?.detail;
      if (tab && ['discover', 'my-posts', 'requests', 'analytics'].includes(tab)) {
        setActiveSubTab(tab as JobSubTab);
      }
    };
    window.addEventListener('openJobsTab', handleOpenJobsTab);
    return () => window.removeEventListener('openJobsTab', handleOpenJobsTab);
  }, []);

  const appUserRef = React.useRef(appUser);
  React.useEffect(() => {
    appUserRef.current = appUser;
  }, [appUser]);

  // ── Applications ─────────────────────────────────────────────────────────────
  const fetchApplications = React.useCallback(async () => {
    const latestUser = appUserRef.current || appUser;
    if (!latestUser?.id) { setAppsLoading(false); return; }
    setAppsLoading(true);

    // Safety timeout — if stuck for 5s, stop loading
    const safetyTimer = setTimeout(() => setAppsLoading(false), 5000);

    try {
      let incomingRes = await (supabase as any)
        .from('job_applications')
        .select('*, jobs(title, company, description, requirements), applicant:profiles!applicant_id(*)')
        .eq('employer_id', latestUser.id)
        .order('created_at', { ascending: false });

      if (incomingRes.error) {
        incomingRes = await (supabase as any)
          .from('job_applications')
          .select('*, jobs(title, company, description, requirements)')
          .eq('employer_id', latestUser.id)
          .order('created_at', { ascending: false });
      }

      const incoming = incomingRes.data;

      if (incoming) {
        // 🛡️ Fallback batch fetch profiles if join failed or omitted full profile fields
        const missingProfileIds = Array.from(new Set(
          (incoming as any[])
            .filter(a => a?.applicant_id && !a?.applicant)
            .map(a => a.applicant_id)
        ));
        const fetchedProfilesMap: Record<string, any> = {};
        if (missingProfileIds.length > 0) {
          try {
            const { data: profs } = await (supabase as any)
              .from('profiles')
              .select('*')
              .in('id', missingProfileIds);
            if (Array.isArray(profs)) {
              profs.forEach((p: any) => { if (p?.id) fetchedProfilesMap[p.id] = p; });
            }
          } catch (_) {}
        }

        setIncomingApplications((incoming as any[]).map((app: any) => {
          const decoded = decodeAppMetaFromCoverLetter(app.cover_letter);
          const job = app.jobs || jobs.find((j: any) => j.id === app.job_id);
          const cachedProfile = allUsers.find((u: any) => u.id === app.applicant_id) || {};
          const userProfile: any = {
            ...cachedProfile,
            ...(fetchedProfilesMap[app.applicant_id] || {}),
            ...(app.applicant || {}),
          };
          const rawAppData = {
            ...(decoded.meta?.applicant_data || {}),
            ...(app.applicant_data || {}),
          };
          const mergedCvData: any = {
            ...(userProfile?.cv_data || userProfile?.atsCV || {}),
            ...(rawAppData.cv_data || rawAppData.atsCV || {}),
          };
          const resolvedWorks =
            (Array.isArray(rawAppData.prevWorks) && (rawAppData.prevWorks.length > 0 || rawAppData.isATSVerified) ? rawAppData.prevWorks : null) ||
            (Array.isArray(rawAppData.workExperiences) && (rawAppData.workExperiences.length > 0 || rawAppData.isATSVerified) ? rawAppData.workExperiences : null) ||
            (Array.isArray(mergedCvData.workExperiences) && mergedCvData.workExperiences.length > 0 ? mergedCvData.workExperiences : null) ||
            (Array.isArray(mergedCvData.prevWorks) && mergedCvData.prevWorks.length > 0 ? mergedCvData.prevWorks : null) ||
            (Array.isArray(userProfile?.work_experiences) && userProfile.work_experiences.length > 0 ? userProfile.work_experiences : null) ||
            (Array.isArray(userProfile?.workExperiences) && userProfile.workExperiences.length > 0 ? userProfile.workExperiences : null) ||
            (Array.isArray(userProfile?.prevWorks) && userProfile.prevWorks.length > 0 ? userProfile.prevWorks : null) ||
            [];
          const resolvedSkills =
            (Array.isArray(rawAppData.skills) ? (rawAppData.skills.length > 0 || rawAppData.isATSVerified ? rawAppData.skills : null) : (typeof rawAppData.skills === 'string' && rawAppData.skills.trim() ? rawAppData.skills : null)) ||
            (decoded.meta?.skills && Array.isArray(decoded.meta.skills) ? decoded.meta.skills : null) ||
            (app.skills && (Array.isArray(app.skills) ? app.skills.length > 0 : Boolean(String(app.skills).trim())) ? app.skills : null) ||
            (mergedCvData.skills && (Array.isArray(mergedCvData.skills) ? mergedCvData.skills.length > 0 : Boolean(mergedCvData.skills)) ? mergedCvData.skills : null) ||
            userProfile?.skills ||
            [];
          const resolvedExp =
            rawAppData.experience !== undefined ? rawAppData.experience :
            (decoded.meta?.experience !== undefined ? decoded.meta.experience :
            (app.experience ??
            mergedCvData.experienceText ??
            userProfile?.experience ??
            ''));
          const resolvedEdu =
            rawAppData.education !== undefined ? rawAppData.education :
            (decoded.meta?.education !== undefined ? decoded.meta.education :
            (app.education ??
            mergedCvData.educationText ??
            userProfile?.education ??
            ''));
          const resolvedLangs =
            (Array.isArray(rawAppData.languages) && rawAppData.languages.length > 0 ? rawAppData.languages : null) ||
            (Array.isArray(mergedCvData.languages) && mergedCvData.languages.length > 0 ? mergedCvData.languages : null) ||
            userProfile?.languages ||
            [];

          const applicantData = {
            ...userProfile,
            ...rawAppData,
            name: rawAppData.name || app.applicant_name || userProfile?.name || userProfile?.full_name || 'متقدم',
            avatar: rawAppData.avatar || app.applicant_avatar || userProfile?.avatar || userProfile?.avatar_url || null,
            phone: rawAppData.phone !== undefined ? rawAppData.phone : (mergedCvData.phone || userProfile?.phone || ''),
            email: rawAppData.email !== undefined ? rawAppData.email : (mergedCvData.email || userProfile?.email || ''),
            location: rawAppData.location !== undefined ? rawAppData.location : (mergedCvData.location || userProfile?.location || ''),
            title: rawAppData.title !== undefined ? rawAppData.title : (mergedCvData.title || userProfile?.title || userProfile?.job_title || userProfile?.headline || ''),
            bio: rawAppData.bio !== undefined ? rawAppData.bio : (mergedCvData.summary || userProfile?.bio || ''),
            experience: resolvedExp,
            education: resolvedEdu,
            skills: resolvedSkills,
            prevWorks: resolvedWorks,
            workExperiences: resolvedWorks,
            languages: resolvedLangs,
            cv_data: Object.keys(mergedCvData).length > 0 ? mergedCvData : null,
            cvUrl: app.cv_url || rawAppData.cvUrl || rawAppData.cv_url || userProfile?.cvUrl || userProfile?.cv_url || null,
          };
          return {
            ...app,
            cover_letter: decoded.coverLetter,
            applicant: userProfile,
            experience: resolvedExp,
            education: resolvedEdu,
            skills: resolvedSkills,
            applicant_data: applicantData,
            applicantName: applicantData.name,
            jobTitle: job?.title || 'وظيفة غير معروفة',
            requirements: job?.requirements || job?.description || ''
          };
        }));
      } else {
        setIncomingApplications([]);
      }

      let sentRes = await (supabase as any)
        .from('job_applications')
        .select('*, jobs(id, title, company, description, requirements, employer_id, image_url, location, salary, job_type, is_active)')
        .eq('applicant_id', latestUser.id)
        .order('created_at', { ascending: false });

      if (sentRes.error) {
        sentRes = await (supabase as any)
          .from('job_applications')
          .select('*')
          .eq('applicant_id', latestUser.id)
          .order('created_at', { ascending: false });
      }

      const sent = sentRes.data;

      if (sent) {
        setSentApplications((sent as any[]).map((app: any) => {
          const decoded = decodeAppMetaFromCoverLetter(app.cover_letter);
          const job = jobs.find(j => j.id === app.job_id) || app.jobs;
          const empId = app.employer_id || job?.employer_id || job?.user_id;
          const empUser = allUsers.find(u => u.id === empId);
          const companyName = job?.company || app.jobs?.company || empUser?.companyName || (empUser?.name ? `${empUser.name}` : 'شركة معتمدة');
          const employerName = empUser?.name || companyName;
          const employerCover = empUser?.coverUrl || (empUser as any)?.cover_url || job?.image_url || app.jobs?.image_url || null;
          // 🛡️ ضمان توفر بيانات الباحث عن عمل كاملة عند عرض تفاصيل الطلب المرسل (للمراجعة أو التعديل)
          const currentSeeker: any = appUserRef.current || latestUser || {};
          const rawData = {
            ...(decoded.meta?.applicant_data || {}),
            ...(app.applicant_data || {}),
          };
          const mergedSeekerCv = {
            ...(currentSeeker?.cv_data || currentSeeker?.atsCV || {}),
            ...(rawData.cv_data || rawData.atsCV || {}),
          };
          const seekerWorks =
            (Array.isArray(rawData.prevWorks) && (rawData.prevWorks.length > 0 || rawData.isATSVerified) ? rawData.prevWorks : null) ||
            (Array.isArray(rawData.workExperiences) && (rawData.workExperiences.length > 0 || rawData.isATSVerified) ? rawData.workExperiences : null) ||
            (Array.isArray(mergedSeekerCv.workExperiences) && mergedSeekerCv.workExperiences.length > 0 ? mergedSeekerCv.workExperiences : null) ||
            (Array.isArray(currentSeeker?.work_experiences) && currentSeeker.work_experiences.length > 0 ? currentSeeker.work_experiences : null) ||
            (Array.isArray(currentSeeker?.workExperiences) && currentSeeker.workExperiences.length > 0 ? currentSeeker.workExperiences : null) ||
            [];
          const seekerLangs =
            (Array.isArray(rawData.languages) && rawData.languages.length > 0 ? rawData.languages : null) ||
            (Array.isArray(mergedSeekerCv.languages) && mergedSeekerCv.languages.length > 0 ? mergedSeekerCv.languages : null) ||
            currentSeeker?.languages ||
            [];
          const resolvedSeekerExp =
            rawData.experience !== undefined ? rawData.experience :
            (decoded.meta?.experience !== undefined ? decoded.meta.experience :
            (app.experience ?? mergedSeekerCv.experienceText ?? currentSeeker.experience ?? ''));
          const resolvedSeekerEdu =
            rawData.education !== undefined ? rawData.education :
            (decoded.meta?.education !== undefined ? decoded.meta.education :
            (app.education ?? mergedSeekerCv.educationText ?? currentSeeker.education ?? ''));
          const resolvedSeekerSkills =
            rawData.skills !== undefined ? rawData.skills :
            (decoded.meta?.skills !== undefined ? decoded.meta.skills :
            (app.skills ?? mergedSeekerCv.skills ?? currentSeeker.skills ?? []));
          const enrichedApplicantData = {
            ...rawData,
            name: rawData.name !== undefined ? rawData.name : (app.applicant_name || currentSeeker.name || currentSeeker.fullName || ''),
            avatar: rawData.avatar || currentSeeker.avatar || '',
            phone: rawData.phone !== undefined ? rawData.phone : (currentSeeker.phone || ''),
            email: rawData.email !== undefined ? rawData.email : (currentSeeker.email || ''),
            location: rawData.location !== undefined ? rawData.location : (currentSeeker.location || ''),
            title: rawData.title !== undefined ? rawData.title : (currentSeeker.title || currentSeeker.headline || ''),
            industry: rawData.industry !== undefined ? rawData.industry : (currentSeeker.industry || ''),
            bio: rawData.bio !== undefined ? rawData.bio : (currentSeeker.bio || ''),
            experience: resolvedSeekerExp,
            education: resolvedSeekerEdu,
            skills: resolvedSeekerSkills,
            prevWorks: seekerWorks,
            workExperiences: seekerWorks,
            languages: seekerLangs,
            cv_data: Object.keys(mergedSeekerCv).length > 0 ? mergedSeekerCv : null,
            cvUrl: app.cv_url || rawData.cvUrl || rawData.cv_url || currentSeeker.cvUrl || currentSeeker.cv_url || '',
          };
          return {
            ...app,
            cover_letter: decoded.coverLetter,
            experience: resolvedSeekerExp,
            education: resolvedSeekerEdu,
            skills: resolvedSeekerSkills,
            applicant_data: enrichedApplicantData,
            jobTitle: job?.title || app.jobs?.title || 'وظيفة مهنية',
            company: companyName,
            employer_id: empId,
            employer_name: employerName,
            employer_avatar: empUser?.avatar || (empUser as any)?.avatar_url || null,
            employer_cover: employerCover,
          };
        }));
      } else {
        setSentApplications([]);
      }
    } catch (err) {
      console.error('fetchApplications error:', err);
      setIncomingApplications([]);
      setSentApplications([]);
    } finally {
      clearTimeout(safetyTimer);
      setAppsLoading(false);
    }
  }, [appUser?.id, jobs, allUsers]);

  useEffect(() => {
    if (!appUser?.id) return;
    fetchApplications();
    const channel = supabase.channel(`apps-sync-${appUser.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'job_applications' }, (payload: any) => {
        const row = payload.new || payload.old;
        const eventType = payload.eventType || payload.type;

        const mergeRealtimeRow = (a: any) => {
          if (a.id !== row.id) return a;
          const decoded = row.cover_letter !== undefined ? decodeAppMetaFromCoverLetter(row.cover_letter) : null;
          const nextAppData = {
            ...(a.applicant_data || {}),
            ...(decoded?.meta?.applicant_data || {}),
            ...(row.applicant_data || {}),
          };
          return {
            ...a,
            status: row.status ?? a.status,
            cover_letter: decoded ? decoded.coverLetter : a.cover_letter,
            cv_url: row.cv_url ?? a.cv_url,
            experience: row.experience ?? decoded?.meta?.experience ?? a.experience,
            education: row.education ?? decoded?.meta?.education ?? a.education,
            skills: row.skills ?? decoded?.meta?.skills ?? a.skills,
            applicant_data: nextAppData,
          };
        };

        // ⚡ تحديث فوري لحالة وبيانات الطلبات المرسلة (للباحث عن عمل) بدون الانتظار لـ fetchApplications
        if (eventType === 'UPDATE' && row?.applicant_id === appUser.id) {
          setSentApplications(prev => prev.map(mergeRealtimeRow));
        }
        // ⚡ تحديث فوري للطلبات الواردة (لصاحب العمل) عند تقديم جديد أو تعديل الطلب
        if (eventType === 'UPDATE' && row?.employer_id === appUser.id) {
          setIncomingApplications(prev => prev.map(mergeRealtimeRow));
        }
        // إعادة تحميل كاملة لتحديث البيانات المرتبطة
        fetchApplications();
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [appUser?.id]);

  useEffect(() => {
    (window as any).refreshApplications = fetchApplications;

    const onAppSent = (e: any) => {
      const appData = e.detail;
      if (appData) {
        setSentApplications(prev => {
          const exists = prev.some(a => a.id === appData.id || (a.job_id === appData.job_id && a.applicant_id === appData.applicant_id));
          if (exists) {
            return prev.map(a => (a.id === appData.id || a.job_id === appData.job_id) ? { ...a, ...appData } : a);
          }
          return [appData, ...prev];
        });
      }
      setTimeout(() => fetchApplications(), 300);
    };
    window.addEventListener('prolink_application_sent', onAppSent);

    // ⚡ استقبال تحديث الحالة الفوري من صاحب العمل (نفس الجلسة)
    const onStatusChanged = (e: any) => {
      const { appId, status } = e.detail || {};
      if (appId && status) {
        setSentApplications(prev => prev.map((a: any) =>
          a.id === appId ? { ...a, status } : a
        ));
      }
    };
    window.addEventListener('prolink_application_status_changed', onStatusChanged);

    // ⚡ تحديث فوري عند تعديل طلب التقديم في نفس الجلسة (للباحث وصاحب العمل)
    const onAppUpdated = (e: any) => {
      const updated = e.detail;
      if (updated?.id) {
        const mergeUpdated = (a: any) => a.id === updated.id
          ? {
              ...a,
              ...updated,
              applicant_data: { ...(a.applicant_data || {}), ...(updated.applicant_data || {}) },
            }
          : a;
        setSentApplications(prev => prev.map(mergeUpdated));
        setIncomingApplications(prev => prev.map(mergeUpdated));
      }
      setTimeout(() => fetchApplications(), 350);
    };
    window.addEventListener('prolink_application_updated', onAppUpdated);

    return () => {
      delete (window as any).refreshApplications;
      window.removeEventListener('prolink_application_sent', onAppSent);
      window.removeEventListener('prolink_application_status_changed', onStatusChanged);
      window.removeEventListener('prolink_application_updated', onAppUpdated);
    };
  }, [fetchApplications]);

  const myPostedJobs = React.useMemo(() => jobs.filter(j => j.employer_id === appUser?.id), [jobs, appUser?.id]);

  // ── Smart Ranked Jobs ────────────────────────────────────────────────────────
  // Uses matchingService to rank jobs by relevance to the current user's title,
  // location, and skills. Falls back to date-order if no profile data exists.
  const rankedJobs = React.useMemo(
    () => filterAndRankJobs(jobs, appUser),
    [jobs, appUser]
  );

  const filteredJobs = React.useMemo(() => {
    const qTitle = searchTitle.trim().toLowerCase();
    const qLoc = searchLocation.trim().toLowerCase();
    return rankedJobs
      .filter(({ job }) => {
        const matchesTitle =
          !qTitle ||
          job.title.toLowerCase().includes(qTitle) ||
          job.company.toLowerCase().includes(qTitle) ||
          (job.description || '').toLowerCase().includes(qTitle) ||
          (job.requirements || '').toLowerCase().includes(qTitle);

        const matchesLoc =
          !qLoc ||
          (job.location || '').toLowerCase().includes(qLoc);

        const matchesType = filterType === 'الكل' || (job as any).job_type === filterType || (job as any).jobType === filterType;
        return matchesTitle && matchesLoc && matchesType;
      });
  }, [rankedJobs, searchTitle, searchLocation, filterType]);

  // ── Post Job ─────────────────────────────────────────────────────────────────
  const handlePostJob = async () => {
    if (!appUser) { addToast('يجب تسجيل الدخول أولاً', 'error'); return; }
    const title = formData.title.trim() || 'فرصة عمل جديدة';
    const company = formData.company.trim() || appUser.companyName || appUser.name || 'منشأة معتمدة';
    const category = (formData.category && formData.category.trim()) || 'أخرى';

    setIsPosting(true);

    // Safety timeout — resets loading after 15 seconds no matter what
    const safetyTimer = setTimeout(() => {
      setIsPosting(false);
      addToast('انتهت المهلة، يرجى المحاولة مجدداً', 'error');
    }, 15000);

    try {
      // لا نحفظ الصورة مرتين — نستخدم employer_id لجلب صورة صاحب العمل من جدول profiles عند العرض
      const postData = {
        title,
        company,
        description: formData.description,
        requirements: formData.requirements,
        location: formData.location || appUser.location || 'عن بُعد',
        salary: formData.salary,
        jobType: formData.jobType,
        category,
        working_hours: formData.working_hours,
        employer_id: appUser.id,
        imageUrl: formData.imageUrl || appUser.coverUrl || (appUser as any)?.cover_url || null,
        is_active: formData.is_active,
      };

      const res = editingJobId
        ? await jobService.updateJob(editingJobId, appUser.id, postData, isAdmin)
        : await jobService.postJob(postData);

      const { data, error } = res as any;
      if (error) throw error;
      if (editingJobId && (!data || data.length === 0)) {
        throw new Error('تعذر حفظ تعديلات الوظيفة: تأكد من صلاحيات ملكية الإعلان');
      }

      // ⚡ التحديث الفوري في الذاكرة والكاش لاستبدال القديم بالجديد فوراً
      if (editingJobId && setJobs) {
        const savedRow = Array.isArray(data) && data[0] ? data[0] : {};
        setJobs(prev => prev.map(j => {
          if (j.id === editingJobId) {
            return {
              ...j,
              ...savedRow,
              ...postData,
              description: savedRow.description || postData.description,
              jobType: postData.jobType,
              job_type: postData.jobType,
              category: postData.category,
              workingHours: postData.working_hours,
              working_hours: postData.working_hours,
              imageUrl: postData.imageUrl,
              image_url: postData.imageUrl,
              is_active: Boolean(savedRow.is_active ?? postData.is_active),
            };
          }
          return j;
        }));
      }

      addToast(editingJobId ? '✅ تم حفظ تعديلات الوظيفة وتحديثها بنجاح!' : '🚀 تم نشر الوظيفة!');
      setFormData({ ...EMPTY_JOB_FORM, company: appUser.companyName || '' });
      setShowPostForm(false);
      setEditingJobId(null);
      if (refreshData) refreshData(true);
    } catch (e: any) {
      addToast('فشل: ' + (e.message || 'خطأ غير معروف'), 'error');
    } finally {
      clearTimeout(safetyTimer);
      setIsPosting(false);
    }
  };

  // ── Post / Edit Course ───────────────────────────────────────────────────────────────
  const handlePostCourseSubmit = async () => {
    if (!appUser) { addToast('يجب تسجيل الدخول أولاً', 'error'); return; }
    if (!courseFormData.title.trim()) { addToast('يرجى إدخال عنوان الدورة', 'error'); return; }
    if (!courseFormData.description.trim()) { addToast('يرجى إدخال وصف الدورة', 'error'); return; }

    setIsPostingCourse(true);
    try {
      const payload = {
        ...courseFormData,
        provider_id: appUser.id,
        image_url: courseFormData.image_url || appUser.coverUrl || null,
      };
      const { error } = editingCourseId
        ? await courseService.updateCourse(editingCourseId, payload)
        : await courseService.postCourse(payload);
      if (error) throw new Error(error.message);

      addToast(editingCourseId ? '🎓 تم تحديث بيانات الدورة بنجاح!' : '🎓 تم نشر الدورة التدريبية بنجاح!');
      setShowPostCourse(false);
      setEditingCourseId(null);
      setEditCourseData(null);
      setCourseFormData(EMPTY_COURSE_FORM);
    } catch (e: any) {
      addToast('فشل النشر: ' + (e.message || ''), 'error');
    } finally {
      setIsPostingCourse(false);
    }
  };

  const handleEditCourse = (course: Course) => {
    setEditCourseData(course);
    setEditingCourseId(course.id);
    setCourseFormData({
      title: course.title || '',
      description: course.description || '',
      requirements: course.requirements || '',
      outcomes: course.outcomes || '',
      image_url: course.image_url || '',
      duration: course.duration || '',
      price: course.price || 'مجاني',
      level: course.level || 'مبتدئ',
      is_active: course.is_active !== false,
    });
    setShowPostCourse(true);
  };

  const handleEditJob = (job: Job) => {
    setFormData({
      title: job.title,
      company: job.company,
      description: job.description,
      requirements: job.requirements || '',
      location: job.location || '',
      salary: job.salary || '',
      jobType: (job as any).job_type || (job as any).jobType || 'دوام كامل',
      category: getJobCategory(job),
      working_hours: job.working_hours || (job as any).workingHours || '',
      imageUrl: job.image_url || (job as any).imageUrl || '',
      is_active: isJobActive(job),
    });
    setEditingJobId(job.id);
    setShowPostForm(true);
  };

  const handleToggleJobActive = async (job: Job, nextActive: boolean) => {
    if (!appUser?.id) { addToast('يجب تسجيل الدخول أولاً', 'error'); return; }
    try {
      const { data, error } = await jobService.toggleJobActive(job.id, appUser.id, nextActive, isAdmin);
      if (error) throw error;
      if (!data || data.length === 0) {
        throw new Error('تعذر تحديث حالة الوظيفة: تأكد من الصلاحيات');
      }

      const savedIsActive = typeof data[0]?.is_active === 'boolean' ? data[0].is_active : nextActive;
      if (setJobs) {
        setJobs(prev => prev.map(j => j.id === job.id ? { ...j, is_active: savedIsActive } : j));
      }
      addToast(
        savedIsActive
          ? '🔓 تم إعادة فتح التقديم على الوظيفة — يمكن للباحثين التقديم الآن'
          : '🔒 تم إغلاق التقديم على الوظيفة — الطلبات السابقة ما زالت محفوظة في قسم الطلبات',
        'success'
      );
      if (refreshData) refreshData(true);
    } catch (err: any) {
      addToast('تعذر تغيير حالة الوظيفة: ' + (err?.message || 'خطأ غير معروف'), 'error');
    }
  };

  const calculateMatchScore = (jobRequirements: string) => {
    if (!appUser?.skills || !jobRequirements) return 0;
    const reqs = jobRequirements.toLowerCase();
    const rawSkills = Array.isArray(appUser.skills)
      ? appUser.skills
      : typeof appUser.skills === 'string'
        ? (appUser.skills as string).split(/[,\n،]+/)
        : [];
    const skills = rawSkills.map(s => String(s).trim().toLowerCase()).filter(Boolean);
    if (skills.length === 0) return 0;
    const matches = skills.filter(skill => reqs.includes(skill));
    // Cap at 100%, based on top 5 skills match
    const score = Math.round((matches.length / Math.min(skills.length, 5)) * 100);
    return Math.min(score, 100);
  };

  const handleDeleteJob = async (jobId: string) => {
    if (!appUser?.id) { addToast('يجب تسجيل الدخول أولاً', 'error'); return; }
    // ✅ الحذف عبر المعالج العام يزيل الوظيفة من الحالة المشتركة فوراً
    // فتختفي من الرئيسية وصفحة الوظائف معاً بدون رفرش.
    const ok = await deleteJobGlobal(jobId);
    if (ok) {
      setJobToDelete(null);
      refreshData();
    }
  };

  const handleDeleteApplication = async (appIdOrIds: string | string[]) => {
    const ids = (Array.isArray(appIdOrIds) ? appIdOrIds : [appIdOrIds]).filter(Boolean);
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const isEmployerUser = isJobPoster(appUser);

    // ⚡ تحديث فوري فائق السرعة يزيل الطلب/الطلبات من القائمة بدون الحاجة لأي رفرش
    setSentApplications(prev => prev.filter(a => !idSet.has(a.id)));
    setIncomingApplications(prev => prev.filter(a => !idSet.has(a.id)));

    try {
      await withSessionRecovery(async () => {
        const query = ids.length === 1
          ? supabase.from('job_applications').delete().eq('id', ids[0]).select('id')
          : supabase.from('job_applications').delete().in('id', ids).select('id');
        const { data: deletedRows, error } = await query;
        if (error) throw error;
        if (!deletedRows || deletedRows.length === 0) {
          throw new Error('تعذر حذف الطلب من الخادم — تأكد من الصلاحيات');
        }
        return deletedRows;
      });
      if (isEmployerUser) {
        addToast(ids.length > 1 ? `تم حذف ${ids.length} طلبات بنجاح 🗑️` : 'تم حذف الطلب بنجاح 🗑️', 'success');
      } else {
        addToast(ids.length > 1 ? `تم سحب ${ids.length} طلبات بنجاح` : 'تم سحب الطلب بنجاح', 'success');
      }
    } catch (e: any) {
      console.error('Error deleting application:', e);
      addToast(isEmployerUser ? 'تعذر حذف الطلب، يرجى المحاولة مرة أخرى' : 'تعذر سحب الطلب، يرجى المحاولة مرة أخرى', 'error');
      fetchApplications();
    }
  };

  const handleApplicationAction = async (
    appId: string,
    jobTitle: string,
    status: 'approved' | 'rejected' | 'pending',
    extraMeta?: { applicantId?: string; companyName?: string; employerName?: string }
  ) => {
    if (!appUser) return;
    try {
      await withSessionRecovery(async () => {
        const { data: updatedRows, error } = await (supabase as any).from('job_applications').update({ status }).eq('id', appId).select('id, applicant_id');
        if (error) throw error;
        if (!updatedRows || updatedRows.length === 0) throw new Error('لا تملك صلاحية تعديل هذا الطلب');
        return updatedRows;
      });

      // 🔔 Send immediate notification to applicant
      const targetApp = incomingApplications.find((a: any) => a.id === appId);
      let applicantId = extraMeta?.applicantId || targetApp?.applicant_id || (targetApp as any)?.applicantId;

      if (!applicantId) {
        try {
          const { data: dbApp } = await (supabase.from('job_applications') as any).select('applicant_id').eq('id', appId).maybeSingle();
          if (dbApp?.applicant_id) applicantId = dbApp.applicant_id;
        } catch (_) { }
      }

      if (applicantId) {
        try {
          const notifType = status === 'approved' ? 'application_approved' : status === 'rejected' ? 'application_rejected' : 'application_pending';
          const companyName = extraMeta?.companyName || appUser.companyName || (targetApp as any)?.company || '';
          const userAccountName = extraMeta?.employerName || appUser.name || 'حساب التوظيف';
          const fullDisplayName = companyName && companyName !== userAccountName
            ? `${userAccountName} (${companyName})`
            : (companyName || userAccountName);

          const notifTitle = status === 'approved'
            ? `وافق ${fullDisplayName} على طلبك لوظيفة "${jobTitle}" 🎉`
            : status === 'rejected'
              ? `اعتذر ${fullDisplayName} عن طلب التقديم لوظيفة "${jobTitle}" ℹ️`
              : `طلبك لوظيفة "${jobTitle}" قيد المراجعة لدى ${fullDisplayName} 🔄`;

          const notifMessage = status === 'approved'
            ? `وافق ${userAccountName}${companyName ? ` من شركة ${companyName}` : ''} على طلب تقديمك لوظيفة "${jobTitle}". يمكنك الآن بدء المحادثة وتنسيق المقابلة 🎉`
            : status === 'rejected'
              ? `اعتذر ${userAccountName}${companyName ? ` من شركة ${companyName}` : ''} عن قبول طلب تقديمك لوظيفة "${jobTitle}". نتمنى لك التوفيق في الفرص القادمة ℹ️`
              : `قام ${userAccountName}${companyName ? ` من شركة ${companyName}` : ''} بإعادة طلبك لوظيفة "${jobTitle}" إلى قيد المراجعة والتدقيق 🔄`;

          await (supabase.from('notifications') as any).insert([{
            user_id: applicantId,
            to_id: applicantId,
            from_id: appUser.id,
            from_name: fullDisplayName,
            from_avatar: appUser.avatar || null,
            type: notifType,
            title: notifTitle,
            message: notifMessage,
            data: {
              application_id: appId,
              job_title: jobTitle,
              employer_id: appUser.id,
              employer_name: userAccountName,
              company: companyName || userAccountName,
              company_name: companyName,
              target_tab: 'jobs',
              sub_tab: 'requests'
            },
            read: false,
            created_at: new Date().toISOString()
          }]);
        } catch (notifErr) {
          console.warn('Applicant notification warning:', notifErr);
        }
      }

      setIncomingApplications(prev => prev.map((a: any) => a.id === appId ? { ...a, status } : a));
      addToast(status === 'approved' ? '✅ تم قبول الطلب بنجاح' : status === 'rejected' ? 'تم الرفض' : '🔄 تمت الإعادة للمراجعة');

      // ⚡ بث فوري لتحديث الباحث عن عمل في نفس الجلسة (نفس الجهاز أو التبويب)
      window.dispatchEvent(new CustomEvent('prolink_application_status_changed', {
        detail: { appId, status, jobTitle }
      }));

      await fetchApplications();
    } catch (e: any) {
      addToast('خطأ: ' + e.message, 'error');
    }
  };

  const handleQuickApply = async (job: Job) => {
    if (!appUser) return;
    if (!isJobActive(job)) { addToast('هذه الوظيفة مغلقة حالياً للتقديم 🔒', 'error'); return; }
    if (!job.employer_id) { addToast('بيانات صاحب العمل مفقودة', 'error'); return; }
    try {
      addToast('جاري إرسال طلبك... ⚡');
      const cvUrl = (appUser as any).cvUrl || (appUser as any).cv_url || '';
      const quickWorks = (appUser as any).workExperiences || (appUser as any).work_experiences || (appUser as any).cv_data?.workExperiences || [];
      const quickSkills = appUser.skills || (appUser as any).cv_data?.skills || [];
      const quickExp = (appUser as any).experience || (appUser as any).cv_data?.experienceText || '';
      const quickEdu = (appUser as any).education || (appUser as any).cv_data?.educationText || '';
      const quickLangs = (appUser as any).languages || (appUser as any).cv_data?.languages || [];
      const { error } = await jobService.applyToJob(appUser.id, job.employer_id, {
        jobId: job.id,
        skills: quickSkills,
        cvUrl: cvUrl,
        applicantData: {
          name: appUser.name || (appUser as any).fullName || 'متقدم',
          avatar: appUser.avatar || '',
          title: (appUser as any).title || (appUser as any).specialty || '',
          industry: (appUser as any).industry || (appUser as any).specialty || '',
          location: (appUser as any).location || '',
          phone: (appUser as any).phone || '',
          bio: (appUser as any).bio || '',
          email: appUser.email || '',
          skills: quickSkills,
          experience: quickExp,
          education: quickEdu,
          prevWorks: quickWorks,
          workExperiences: quickWorks,
          languages: quickLangs,
          cv_data: (appUser as any).cv_data || (appUser as any).cvData || null,
          cvUrl: cvUrl,
        },
        experience: quickExp,
        education: quickEdu,
        coverLetter: 'أرغب في التقديم عبر ملفي الشخصي.'
      });
      if (error) throw error;
      if (job.employer_id && job.employer_id !== appUser.id) {
        try {
          await (supabase as any).from('notifications').insert({
            user_id: job.employer_id,
            from_id: appUser.id,
            type: 'job_application',
            target_id: job.id,
            title: 'طلب توظيف جديد',
            message: `تقدم ${appUser.name || 'مرشح'} لوظيفة ${job.title || 'شاغرة'}`,
            read: false,
            data: {
              job_id: job.id,
              job_title: job.title,
              company: job.company,
              applicant_id: appUser.id,
              applicant_name: appUser.name || (appUser as any).fullName || '',
            },
          });
        } catch (_) {}
      }
      addToast('🚀 تم التقديم بنجاح!');
      setSelectedJobDetails(null);
      fetchApplications();
    } catch (e: any) {
      addToast('فشل التقديم: ' + e.message, 'error');
    }
  };

  // ── إذا كان نموذج نشر الوظيفة مفتوحاً — اعرضه كصفحة كاملة ───────────────────────────
  if (showPostForm) {
    return (
      <JobPostForm
        show={true}
        formData={formData}
        setFormData={setFormData}
        onSubmit={handlePostJob}
        isPosting={isPosting}
        onClose={() => { setShowPostForm(false); setEditingJobId(null); setFormData(EMPTY_JOB_FORM); }}
        isEditing={!!editingJobId}
        appUser={appUser}
      />
    );
  }

  // ── إذا كان نموذج نشر الدورة التدريبية مفتوحاً — اعرضه كصفحة كاملة متطابقة ─────────
  if (showPostCourse) {
    return (
      <CoursePostForm
        formData={courseFormData}
        setFormData={setCourseFormData}
        onSubmit={handlePostCourseSubmit}
        isPosting={isPostingCourse}
        onClose={() => {
          setShowPostCourse(false);
          setEditingCourseId(null);
          setEditCourseData(null);
          setCourseFormData(EMPTY_COURSE_FORM);
        }}
        isEditing={!!editingCourseId}
        appUser={appUser}
      />
    );
  }

  return (
    <div className="space-y-6 pb-36 min-h-screen" dir="rtl">

      {/* ── Main Tab Switcher: Jobs / Courses (Visible to Admins ONLY) ── */}
      {isAdmin && (
        <div className="flex gap-2 bg-white p-1.5 rounded-[1.5rem] border border-slate-100 dark:border-slate-700 shadow-xl dark:shadow-none backdrop-blur-md">
          <button
            onClick={() => setMainTab('jobs')}
            className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-xl text-sm font-black transition-all active:scale-[0.98] ${mainTab === 'jobs'
                ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/20'
                : 'text-slate-900 dark:text-slate-400 hover:text-blue-600 dark:hover:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-700/50'
              }`}
          >
            <Briefcase size={16} />
            <span>الوظائف</span>
          </button>
          <button
            onClick={() => setMainTab('courses')}
            className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-xl text-sm font-black transition-all active:scale-[0.98] ${mainTab === 'courses'
                ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/20'
                : 'text-slate-900 dark:text-slate-400 hover:text-blue-600 dark:hover:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-700/50'
              }`}
          >
            <BookOpen size={16} />
            <span>الدورات التدريبية 👑</span>
          </button>
        </div>
      )}

      {/* ── JOBS TAB ── */}
      <AnimatePresence mode="wait">
        {mainTab === 'jobs' && (
          <motion.div key="jobs" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }} className="space-y-4">
            {/* Sub-tabs (Tailored per User Role — Employer / Recruiter vs Job Seeker) */}
            {(() => {
              // ✅ Single source of truth — seekers always blocked
              const isEmployerUser = isJobPoster(appUser);
              const availableSubTabs = isEmployerUser ? [
                { id: 'discover', label: 'اكتشف الفرص' },
                { id: 'my-posts', label: `وظائفي (${myPostedJobs.length})` },
                { id: 'requests', label: 'الطلبات الواردة', badge: incomingApplications.filter(a => a.status === 'pending' && !seenAppIds.has(a.id)).length },
                { id: 'analytics', label: 'إحصائيات' }
              ] : [
                { id: 'discover', label: 'اكتشف الوظائف والفرص' },
                { id: 'requests', label: `طلباتي المرسلة (${sentApplications.length})` }
              ];

              return (
                <div className="relative group">
                  <div
                    className="flex gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-100 dark:border-slate-700 shadow-xl dark:shadow-none overflow-x-auto no-scrollbar scroll-smooth"
                    style={{ touchAction: 'pan-x pan-y' }}
                  >
                    {availableSubTabs.map((tab) => (
                      <button
                        key={tab.id}
                        onClick={() => setActiveSubTab(tab.id as any)}
                        className={`relative flex-1 py-2.5 px-4 rounded-xl text-[10px] font-black transition-all active:scale-95 whitespace-nowrap flex items-center justify-center gap-2 ${activeSubTab === tab.id
                            ? 'bg-blue-600 text-white shadow-[0_10px_25px_rgba(37,99,235,0.3)] ring-2 ring-blue-600/10'
                            : 'text-slate-900 dark:text-slate-400 hover:text-blue-600 dark:hover:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-700/30'
                          }`}
                      >
                        {tab.label}
                        {tab.badge !== undefined && tab.badge > 0 && (
                          <span className={`absolute -top-1.5 -right-1.5 flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-[9px] font-black shadow-md border-2 border-white dark:border-slate-800 ${activeSubTab === tab.id ? 'bg-white text-blue-600' : 'bg-red-500 text-white'
                            }`}>
                            {tab.badge}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })()}

            {activeSubTab === 'discover' && (
              <>
                <div className="bg-white dark:bg-slate-800/40 rounded-[2rem] border border-slate-100 dark:border-slate-800 shadow-sm p-5 transition-colors">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2">
                      <h2 className="text-xl font-black text-slate-800 dark:text-white">الفرص المهنية</h2>
                      <button
                        onClick={async () => {
                          if (refreshData) await refreshData();
                          addToast('تم تحديث قائمة الوظائف بنجاح 🔄');
                        }}
                        className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-900/30 text-slate-500 hover:text-blue-600 transition-all border border-slate-100 dark:border-slate-700 shadow-sm active:scale-95"
                        title="تحديث الوظائف"
                      >
                        <RefreshCw size={13} />
                      </button>
                    </div>
                    {isJobPoster(appUser) && (
                      <button onClick={() => setShowPostForm(true)} className="bg-blue-600 text-white px-5 py-2.5 rounded-full font-black text-xs hover:shadow-[0_0_20px_rgba(59,130,246,0.4)] flex items-center gap-2 hover:bg-blue-700 transition-all border border-transparent shadow-lg shadow-blue-500/20 active:scale-95 cursor-pointer">
                        <Plus size={16} /> نشر وظيفة
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {/* Field 1: Job Title / Company / Keyword */}
                    <div className="relative">
                      <Search size={15} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                      <input
                        className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl pr-10 pl-8 py-3 text-xs sm:text-sm font-bold outline-none dark:text-white transition-all focus:border-blue-500 focus:bg-white dark:focus:bg-slate-900 shadow-xs"
                        placeholder="المسمى الوظيفي أو الشركة..."
                        value={searchTitle}
                        onChange={e => setSearchTitle(sanitizeInput(e.target.value))}
                      />
                      {searchTitle && (
                        <button
                          type="button"
                          onClick={() => setSearchTitle('')}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xs font-black p-1"
                        >
                          ✕
                        </button>
                      )}
                    </div>

                    {/* Field 2: Location / City */}
                    <div className="relative">
                      <MapPin size={15} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-blue-500 dark:text-blue-400" />
                      <input
                        className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl pr-10 pl-8 py-3 text-xs sm:text-sm font-bold outline-none dark:text-white transition-all focus:border-blue-500 focus:bg-white dark:focus:bg-slate-900 shadow-xs"
                        placeholder="المدينة أو المكان (بغداد، أربيل، عن بُعد...)"
                        value={searchLocation}
                        onChange={e => setSearchLocation(sanitizeInput(e.target.value))}
                      />
                      {searchLocation && (
                        <button
                          type="button"
                          onClick={() => setSearchLocation('')}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xs font-black p-1"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  </div>
                </div>
                {/* Smart match hint for seekers */}
                {appUser?.role === 'seeker' && (appUser?.title || appUser?.location) && filteredJobs.some(r => r.score > 0) && (
                  <div className="flex items-center gap-2 px-1 mb-1">
                    <Sparkles size={12} className="text-blue-500" />
                    <p className="text-[10px] font-black text-blue-500 uppercase tracking-widest">
                      مرتبة حسب تطابقها مع ملفك الشخصي
                    </p>
                  </div>
                )}
                <div className={filteredJobs.length >= 3 ? "flex flex-col gap-2" : "grid gap-4 md:grid-cols-2 lg:grid-cols-3"}>
                  {filteredJobs.length === 0 && !appsLoading ? (
                    <div className="col-span-full py-16 text-center">
                      <Briefcase className="mx-auto text-slate-200 mb-3" size={40} />
                      <p className="text-sm font-bold text-slate-400">لا توجد وظائف مطابقة</p>
                    </div>
                  ) : filteredJobs.map(({ job, score }, i) => (
                    <RecedeCard key={job.id}>
                      <JobCard
                        job={job}
                        onClick={handleOpenJobDetail}
                        delay={Math.min(i * 0.02, 0.2)}
                        compact={filteredJobs.length >= 3}
                        matchScore={score > 0 ? score : calculateMatchScore(job.requirements || job.description || '')}
                        onEditJob={handleEditJob}
                        onPublisherClick={onPublisherClick}
                        onDeleteJob={handleDeleteJob}
                      />
                    </RecedeCard>
                  ))}
                </div>
              </>
            )}

            {activeSubTab === 'my-posts' && (
              <div className="space-y-5">
                <div className="flex items-center justify-between bg-white dark:bg-slate-800/40 rounded-[2rem] border border-slate-100 dark:border-slate-800 p-5 shadow-sm">
                  <div>
                    <h3 className="text-lg font-black text-slate-800 dark:text-white">الوظائف والفرص المعلنة من قبلك</h3>
                    <p className="text-[11px] font-bold text-slate-400">إدارة التعديل، المسح، ومتابعة الطلبات المتقدمة</p>
                  </div>
                  <button
                    onClick={() => {
                      setEditingJobId(null);
                      setFormData({ ...EMPTY_JOB_FORM, company: appUser?.companyName || '' });
                      setShowPostForm(true);
                    }}
                    className="bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 rounded-full font-black text-xs flex items-center gap-2 shadow-lg shadow-blue-500/20 active:scale-95 transition-all"
                  >
                    <Plus size={16} /> إعلان وظيفة جديدة
                  </button>
                </div>
                <MyJobsView
                  myPostedJobs={myPostedJobs}
                  onDeleteJob={setJobToDelete}
                  onEditJob={handleEditJob}
                  onViewJob={handleOpenJobDetail}
                  onToggleJobActive={handleToggleJobActive}
                  allUsers={allUsers}
                  onUserClick={(userId: string) => {
                    const u = allUsers.find((x: AppUser) => x.id === userId);
                    if (u && (appUser as any).setSelectedProfile) {
                      (appUser as any).setSelectedProfile(u);
                    } else {
                      const event = new CustomEvent('viewUserProfile', { detail: userId });
                      window.dispatchEvent(event);
                    }
                  }}
                />
              </div>
            )}

            {activeSubTab === 'requests' && (
              appsLoading ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {[...Array(4)].map((_, i) => <SkeletonApplicationCard key={i} />)}
                </div>
              ) : (
                <ApplicationsListView
                  incomingApplications={isJobPoster(appUser) ? incomingApplications : sentApplications}
                  isSentView={!isJobPoster(appUser)}
                  handleApplicationAction={handleApplicationAction}
                  onDeleteApplication={handleDeleteApplication}
                  addToast={addToast}
                  appUser={appUser}
                />
              )
            )}

            {activeSubTab === 'analytics' && (
              <AnalyticsDashboard
                incomingApplications={incomingApplications}
                myPostedJobs={myPostedJobs}
                loading={appsLoading}
              />
            )}
          </motion.div>
        )}

        {/* ── COURSES TAB (Admin Only) ── */}
        {mainTab === 'courses' && isAdmin && (
          <motion.div key="courses" initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 10 }}>
            <CoursesView
              appUser={appUser}
              allUsers={allUsers}
              addToast={addToast}
              onPostCourse={() => {
                if (!appUser?.isAdmin) {
                  addToast('هذه الخاصية مخصصة للإدارة فقط', 'error');
                  return;
                }
                setEditingCourseId(null);
                setEditCourseData(null);
                setShowPostCourse(true);
              }}
              onEditCourse={handleEditCourse}
              onOpenProfile={(user) => {
                const event = new CustomEvent('viewUserProfile', { detail: user.id });
                window.dispatchEvent(event);
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>




      {/* Delete Confirmation */}
      <AnimatePresence>
        {jobToDelete && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[150] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-6"
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.9, y: 20 }}
              className="bg-white rounded-[2rem] p-8 max-w-sm w-full shadow-2xl text-center"
            >
              <div className="w-20 h-20 bg-red-50 rounded-3xl flex items-center justify-center text-red-500 mx-auto mb-6">
                <Plus size={32} className="rotate-45" />
              </div>
              <h3 className="text-xl font-black text-slate-800 mb-2">تأكيد الحذف</h3>
              <p className="text-slate-500 text-sm font-medium mb-8 leading-relaxed">
                هل أنت متأكد؟ لا يمكن التراجع.
              </p>
              <div className="flex gap-3">
                <button onClick={() => setJobToDelete(null)} className="flex-1 py-3.5 rounded-2xl bg-slate-100 text-slate-600 font-black text-sm hover:bg-slate-200 transition-all">
                  إلغاء
                </button>
                <button onClick={() => handleDeleteJob(jobToDelete)} className="flex-1 py-3.5 rounded-2xl bg-red-500 text-white font-black text-sm hover:bg-red-600 transition-all shadow-lg shadow-red-200">
                  حذف
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Job Detail Feed Page (Full View matching requested navigation: No Prev/Next buttons, No swipe-down) */}
      <AnimatePresence>
        {selectedJobDetails && (
          <DetailFeedPage
            type="job"
            items={filteredJobs.length > 0 ? filteredJobs.map(r => r.job) : jobs}
            initialIndex={Math.max(0, (filteredJobs.length > 0 ? filteredJobs.map(r => r.job) : jobs).findIndex((j: any) => j.id === selectedJobDetails.id))}
            onClose={() => setSelectedJobDetails(null)}
            onApplyJob={(job) => {
              if (!isJobActive(job)) {
                addToast('هذه الوظيفة مغلقة للتقديم 🔒', 'error');
                return;
              }
              setSelectedJobDetails(null);
              onApplyJob(job);
            }}
            onNavigateHome={() => {
              setSelectedJobDetails(null);
              if (setActiveTab) {
                setActiveTab('home');
              }
            }}
            onNavigateTab={(tab) => {
              setSelectedJobDetails(null);
              if (setActiveTab) {
                setActiveTab(tab);
              }
            }}
            allUsers={allUsers}
            appUser={appUser}
            onPublisherClick={(user: any, job?: any) => {
              if (onPublisherClick) {
                onPublisherClick(user, job || selectedJobDetails);
              }
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
