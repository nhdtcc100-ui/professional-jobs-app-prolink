import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  FileText, Download, CheckCircle, XCircle, Clock, Search, ExternalLink,
  User, Briefcase, FileSpreadsheet, Calendar, MessageCircle, Mail,
  RotateCcw, Trash2, MapPin, Globe, Sparkles, DollarSign, MessageSquare,
  Loader2, Star, StickyNote, ArrowRight, ChevronUp, ChevronDown, Phone, Eye,
  Edit2, X, CheckSquare, Square, Filter
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { AppUser } from '../../../types';
import { sanitizeInput } from '../../../lib/utils/sanitize';
import { GlassCard, CloseButton } from '../../ui';
import { useAppContext } from '../../../contexts/AppContext';
import { openContactMenu, hasAnyContactChannel, telUrl, whatsappUrl } from '../../../lib/utils/contact';
import { openCv, downloadCv } from '../../../lib/utils/cv';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { EmployeeOnboardingModal } from '../erp/EmployeeOnboardingModal';
import { GeneratedCVModal } from '../profile/GeneratedCVModal';
import { isUserAdmin } from '../../../lib/utils/roleUtils';
import { ApplyJobModal } from '../ApplyJobModal';
import { decodeAppMetaFromCoverLetter } from '../../../lib/services/jobService';
interface ApplicantData {
  name?: string;
  email?: string;
  phone?: string;
  location?: string;
  title?: string;
  companyName?: string;
  industry?: string;
  experience?: string;
  education?: string;
  skills?: string | string[];
  avatar?: string;
  cvUrl?: string;
  cv_url?: string;
  prevWorks?: any[];
  bio?: string;
  id?: string;
}

interface JobApplication {
  id: string;
  job_id?: string;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
  applicant_id?: string;
  employer_id?: string;
  applicant_data?: ApplicantData;
  cover_letter?: string;
  cv_url?: string;
  jobTitle?: string;
  job?: {
    id?: string;
    title: string;
    company?: string;
    employer_id?: string;
  };
  jobs?: {
    id?: string;
    title: string;
    company?: string;
    employer_id?: string;
    user_id?: string;
  };
}

const isApprovedStatus = (st?: string) => {
  const s = (st || '').toLowerCase().trim();
  return s === 'approved' || s === 'accepted';
};
const isRejectedStatus = (st?: string) => {
  const s = (st || '').toLowerCase().trim();
  return s === 'rejected' || s === 'declined' || s === 'refused';
};
const isPendingStatus = (st?: string) => {
  const s = (st || '').toLowerCase().trim();
  return !s || s === 'pending' || s === 'under_review' || s === 'reviewing' || s === 'new';
};

const getAppJobKey = (app: JobApplication): string =>
  String(app.job_id || app.jobs?.id || app.job?.id || app.jobTitle || app.jobs?.title || app.job?.title || 'unknown');

const getAppJobTitle = (app: JobApplication): string =>
  app.jobTitle || app.jobs?.title || app.job?.title || 'وظيفة غير محددة';

const escapeExcelCell = (val: any): string =>
  String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

// ─── Professional Excel Export (HTML based .xls) ─────────────────────────────
async function exportToExcel(apps: JobApplication[], label: string, addToast: (msg: string, type?: any) => void, allUsers: AppUser[]) {
  try {
    if (!apps || apps.length === 0) {
      addToast('لا توجد طلبات مطابقة للتصدير في هذا النطاق', 'error');
      return;
    }

    const ERP_HEADERS = [
      'الرقم',
      'الاسم الكامل',
      'البريد الإلكتروني',
      'رقم الهاتف',
      'الموقع الجغرافي',
      'المسمى الحالي',
      'الشركة الحالية',
      'الصناعة',
      'سنوات الخبرة',
      'التربية والتعليم',
      'المهارات',
      'النبذة الشخصية',
      'سجل الخبرات التفصيلي',
      'الوظيفة المتقدم لها',
      'رابط السيرة الذاتية',
      'الحالة',
      'تاريخ التقديم',
    ];

    let tableHtml = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
      <head>
        <meta charset="utf-8">
        <style>
          table { border-collapse: collapse; width: 100%; direction: rtl; font-family: 'Segoe UI', Arial, sans-serif; }
          th { background-color: #1e3a8a; color: #ffffff; font-weight: bold; padding: 15px; border: 1px solid #e2e8f0; text-align: right; font-size: 14px; }
          td { padding: 12px; border: 1px solid #e2e8f0; text-align: right; vertical-align: top; font-size: 12px; color: #334155; }
          .row-even { background-color: #f8fafc; }
          .status-approved { color: #16a34a; font-weight: bold; }
          .status-rejected { color: #dc2626; font-weight: bold; }
          .status-pending { color: #d97706; font-weight: bold; }
          .job-title { color: #0a66c2; font-weight: bold; }
          .cv-link { color: #2563eb; text-decoration: underline; }
        </style>
      </head>
      <body>
        <h2 style="color: #1e3a8a; font-family: sans-serif;">تقرير ProLink لإدارة الكفاءات - ${escapeExcelCell(label)}</h2>
        <p style="color: #64748b; font-size: 12px;">تاريخ الاستخراج: ${escapeExcelCell(new Date().toLocaleString('ar-EG'))} • العدد: ${apps.length}</p>
        <table border="1">
          <thead>
            <tr>${ERP_HEADERS.map(h => `<th>${h}</th>`).join('')}</tr>
          </thead>
          <tbody>
    `;

    apps.forEach((app, idx) => {
      const decoded = decodeAppMetaFromCoverLetter(app.cover_letter);
      const fullProfile = allUsers.find(u => u.id === app.applicant_id);
      const a: any = {
        ...(fullProfile || {}),
        ...(decoded.meta?.applicant_data || {}),
        ...(app.applicant_data || {}),
      };

      const skills = Array.isArray(a.skills) ? a.skills.join(' • ') : (a.skills || '');
      const statusText = isApprovedStatus(app.status) ? 'مقبول' : isRejectedStatus(app.status) ? 'مرفوض' : 'قيد المراجعة';
      const statusClass = isApprovedStatus(app.status) ? 'status-approved' : isRejectedStatus(app.status) ? 'status-rejected' : 'status-pending';
      const rowClass = idx % 2 === 0 ? 'row-even' : '';

      const worksList = Array.isArray(a.prevWorks) && a.prevWorks.length > 0 ? a.prevWorks : a.workExperiences;
      let careerHistory = '-';
      if (worksList && Array.isArray(worksList) && worksList.length > 0) {
        careerHistory = worksList.map((w: any) =>
          `[${w.company || w.companyName || '-'}: ${w.role || w.title || '-'} | المدة: ${w.hours || w.duration || '-'} | الراتب: ${w.salary || 'غير محدد'} | المهام: ${w.tasks || '-'}]`
        ).join('\n');
      }

      const cvUrl = app.cv_url || a.cvUrl || a.cv_url || '-';
      const jobTitle = getAppJobTitle(app);
      const expText = a.experience || (app as any).experience || decoded.meta?.experience || '-';
      const eduText = a.education || (app as any).education || decoded.meta?.education || '-';

      tableHtml += `
        <tr class="${rowClass}">
          <td>${idx + 1}</td>
          <td><b>${escapeExcelCell(a.name || (app as any).applicantName || '-')}</b></td>
          <td>${escapeExcelCell(a.email || '-')}</td>
          <td>${escapeExcelCell(a.phone || '-')}</td>
          <td>${escapeExcelCell(a.location || '-')}</td>
          <td>${escapeExcelCell(a.title || '-')}</td>
          <td>${escapeExcelCell(a.companyName || '-')}</td>
          <td>${escapeExcelCell(a.industry || '-')}</td>
          <td>${escapeExcelCell(expText)}</td>
          <td>${escapeExcelCell(eduText)}</td>
          <td>${escapeExcelCell(skills || '-')}</td>
          <td>${escapeExcelCell(a.bio || decoded.coverLetter || '-')}</td>
          <td style="white-space: pre-wrap;">${escapeExcelCell(careerHistory)}</td>
          <td class="job-title">${escapeExcelCell(jobTitle)}</td>
          <td>${cvUrl !== '-' ? `<a href="${escapeExcelCell(cvUrl)}" class="cv-link">فتح السيرة الذاتية</a>` : '-'}</td>
          <td class="${statusClass}">${statusText}</td>
          <td>${escapeExcelCell(new Date(app.created_at).toLocaleDateString('ar-EG'))}</td>
        </tr>
      `;
    });

    tableHtml += `</tbody></table></body></html>`;

    const date = new Date().toISOString().split('T')[0];
    const safeFileLabel = label.replace(/[^\w\u0600-\u06FF-]+/g, '_').replace(/^_+|_+$/g, '') || 'Report';
    const fileName = `ProLink_Applicants_${safeFileLabel}_${date}.xls`;

    if (Capacitor.isNativePlatform()) {
      const bytes = new TextEncoder().encode('\uFEFF' + tableHtml);
      let bin = '';
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      const base64 = btoa(bin);
      await Filesystem.writeFile({ path: fileName, data: base64, directory: Directory.Cache });
      const { uri } = await Filesystem.getUri({ path: fileName, directory: Directory.Cache });
      await Share.share({
        title: `تقرير المتقدمين (${label})`,
        url: uri,
        dialogTitle: 'حفظ أو مشاركة ملف الإكسل',
      });
      addToast(`✅ تم تجهيز ملف الإكسل (${apps.length} متقدم) للمشاركة أو الحفظ`);
      return;
    }

    const blob = new Blob(['\uFEFF' + tableHtml], { type: 'application/vnd.ms-excel;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    addToast(`✅ تم تصدير ${apps.length} متقدم (${label}) بنجاح`);
  } catch (e) {
    console.error('Export Error:', e);
    addToast('فشل التصدير', 'error');
  }
}

interface ApplicationsListViewProps {
  incomingApplications: JobApplication[];
  isSentView?: boolean;
  handleApplicationAction: (
    appId: string,
    jobTitle: string,
    status: 'approved' | 'rejected' | 'pending',
    extraMeta?: { applicantId?: string; companyName?: string; employerName?: string }
  ) => Promise<void>;
  onDeleteApplication: (appIdOrIds: string | string[]) => Promise<void>;
  addToast: (msg: string, type?: any) => void;
  appUser: AppUser | null;
}

// ── Error Boundary for ApplicationsListView ──
class ApplicationsErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: any }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error: any) {
    return { hasError: true, error };
  }
  componentDidCatch(error: any, errorInfo: any) {
    console.error('ApplicationsListView crashed:', error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="p-8 bg-red-50 dark:bg-red-950/30 rounded-3xl border border-red-200 dark:border-red-800/40 text-center space-y-4">
          <p className="text-sm font-black text-red-600 dark:text-red-400">حدث خطأ أثناء عرض الطلبات</p>
          <button
            onClick={() => this.setState({ hasError: false, error: null })}
            className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-black rounded-xl"
          >
            إعادة المحاولة
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export function ApplicationsListView(props: ApplicationsListViewProps) {
  return (
    <ApplicationsErrorBoundary>
      <ApplicationsListViewContent {...props} />
    </ApplicationsErrorBoundary>
  );
}

function ApplicationsListViewContent({
  incomingApplications = [],
  isSentView = false,
  handleApplicationAction,
  onDeleteApplication,
  addToast,
  appUser,
}: ApplicationsListViewProps) {
  const { setActiveTab, setSelectedChat, allUsers = [], activeTab, canUseMessaging, setIsEditingApp, setSelectedProfile } = useAppContext();
  const isAdmin = isUserAdmin(appUser);

  const openUserProfile = (userId?: string, fallbackData?: any, currentAppId?: string) => {
    if (!userId && !fallbackData) return;
    // 🔙 إخبار App.tsx بأن نقطة العودة هي الطلبات
    window.dispatchEvent(new CustomEvent('prolink_set_return_to_applications', {
      detail: { subTab: isSentView ? 'sent' : 'requests', appId: currentAppId }
    }));
    const targetUser = allUsers.find(u => u.id === userId);
    if (targetUser) {
      if (setSelectedProfile) setSelectedProfile(targetUser);
      setActiveTab('profile');
      setSelectedAppIndex(null);
    } else if (fallbackData) {
      const minimalUser: any = {
        id: userId || fallbackData.id || 'unknown',
        name: fallbackData.name || 'مستخدم',
        avatar: fallbackData.avatar || '',
        coverUrl: fallbackData.cover || fallbackData.coverUrl || '',
        companyName: fallbackData.companyName || '',
        title: fallbackData.title || '',
        role: isSentView ? 'employer' : 'seeker',
      };
      if (setSelectedProfile) setSelectedProfile(minimalUser);
      setActiveTab('profile');
      setSelectedAppIndex(null);
    }
  };
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [jobFilter, setJobFilter] = useState<string>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectedAppIndex, setSelectedAppIndex] = useState<number | null>(null);
  const [highlightedAppId, setHighlightedAppId] = useState<string | null>(null);
  const detailContainerRef = React.useRef<HTMLDivElement>(null);
  const [ratingFilter, setRatingFilter] = useState<number>(0); // 0 = all
  const [previewApplicantCV, setPreviewApplicantCV] = useState<any>(null);
  const [editingApp, setEditingApp] = useState<any>(null);
  const [editCoverLetter, setEditCoverLetter] = useState('');
  const [editExperience, setEditExperience] = useState('');
  const [editEducation, setEditEducation] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editCvFileObj, setEditCvFileObj] = useState<File | null>(null);
  const [isUploadingEditCv, setIsUploadingEditCv] = useState(false);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [editedAppsMap, setEditedAppsMap] = useState<Record<string, any>>({});
  const [fetchedProfilesById, setFetchedProfilesById] = useState<Record<string, any>>({});
  const [appsToDeleteIds, setAppsToDeleteIds] = useState<string[] | null>(null);
  const [deletedAppIds, setDeletedAppIds] = useState<Set<string>>(new Set());

  const rawApps = Array.isArray(incomingApplications) ? incomingApplications : [];
  // ✅ Fix: useMemo ensures safeApps rebuilds whenever editedAppsMap or deletedAppIds change,
  // so the card reflects saved edits immediately without a full data refresh.
  const safeApps = useMemo(
    () =>
      rawApps
        .filter(a => a && !deletedAppIds.has(a.id))
        .map(a => {
          const edited = editedAppsMap[a.id];
          const base = edited
            ? {
                ...a,
                ...edited,
                applicant_data: {
                  ...(a.applicant_data || {}),
                  ...(edited.applicant_data || {}),
                },
              }
            : a;
          const decoded = decodeAppMetaFromCoverLetter(base.cover_letter);
          if (!decoded.meta) return base;
          return {
            ...base,
            cover_letter: decoded.coverLetter,
            experience: (base as any).experience ?? decoded.meta.experience,
            education: (base as any).education ?? decoded.meta.education,
            skills: (base as any).skills ?? decoded.meta.skills,
            applicant_data: {
              ...(decoded.meta.applicant_data || {}),
              ...(base.applicant_data || {}),
            },
          };
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [incomingApplications, editedAppsMap, deletedAppIds]
  );

  const isApplicationOwner = (app: any) =>
    Boolean(appUser?.id && (!app?.applicant_id || app.applicant_id === appUser.id));

  const openEditModal = (app: any) => {
    if (!isApplicationOwner(app)) {
      addToast('لا يحق لك تعديل هذا الطلب — التعديل متاح لصاحب الطلب فقط 🔒', 'error');
      return;
    }
    const edited = editedAppsMap[app.id];
    const resolved = edited
      ? {
          ...app,
          ...edited,
          applicant_data: {
            ...(app.applicant_data || {}),
            ...(edited.applicant_data || {}),
          },
        }
      : app;
    const decoded = decodeAppMetaFromCoverLetter(resolved.cover_letter ?? '');
    const data = {
      ...(decoded.meta?.applicant_data || {}),
      ...(resolved.applicant_data || {}),
    };
    const cvData = data.cv_data || data.atsCV || {};
    setEditingApp({
      ...resolved,
      cover_letter: decoded.coverLetter,
      applicant_data: data,
    });
    setEditCoverLetter(decoded.coverLetter ?? '');
    setEditExperience(
      data.experience !== undefined
        ? data.experience
        : (resolved.experience ?? decoded.meta?.experience ?? cvData.experienceText ?? appUser?.experience ?? '')
    );
    setEditEducation(
      data.education !== undefined
        ? data.education
        : (resolved.education ?? decoded.meta?.education ?? cvData.educationText ?? appUser?.education ?? '')
    );
    setEditPhone(data.phone !== undefined ? data.phone : (appUser?.phone ?? ''));
    setEditCvFileObj(null);
    setIsUploadingEditCv(false);
    setIsSavingEdit(false);
    // إغلاق overlay التفاصيل إذا كان مفتوحاً لتجنب التداخل
    setSelectedAppIndex(null);
    if (setIsEditingApp) setIsEditingApp(true);
  };

  const closeEditModal = () => {
    setEditingApp(null);
    setEditCvFileObj(null);
    setIsUploadingEditCv(false);
    setIsSavingEdit(false);
    if (setIsEditingApp) setIsEditingApp(false);
  };

  // 🛡️ Keep-Alive guard: close the fixed z-[300] overlay when user navigates away.
  // Because MissionsView uses CSS `hidden` (not unmount), this component stays in
  // DOM and the full-screen overlay keeps blocking touches on every other tab.
  useEffect(() => {
    if (activeTab !== 'jobs' && selectedAppIndex !== null) {
      setSelectedAppIndex(null);
      try { document.body.style.overflow = ''; } catch (_) { }
    }
  }, [activeTab, selectedAppIndex]);

  // 🛡️ Always ensure body scrolling is restored on unmount or navigation
  useEffect(() => {
    return () => {
      setSelectedAppIndex(null);
      try {
        document.body.style.overflow = '';
      } catch (_) { }
    };
  }, []);

  // 🛡️ Mobile & Browser Back-Button Handling for Applicant Detail View
  useEffect(() => {
    if (selectedAppIndex !== null) {
      window.history.pushState({ modal: 'applicant-detail' }, '');
      const handlePop = () => {
        setSelectedAppIndex(null);
      };
      window.addEventListener('popstate', handlePop);
      return () => {
        window.removeEventListener('popstate', handlePop);
      };
    }
  }, [selectedAppIndex]);

  // 🛡️ إخفاء الشريط السفلي والعلوي عند فتح overlay تفاصيل الطلب
  // setIsEditingApp(false) تُدار فقط عبر closeEditModal لتجنب التعارض
  useEffect(() => {
    if (selectedAppIndex !== null) {
      if (setIsEditingApp) setIsEditingApp(true);
      document.body.classList.add('hide-bottom-nav');
    } else {
      document.body.classList.remove('hide-bottom-nav');
      // Note: setIsEditingApp(false) is intentionally NOT called here —
      // closeEditModal() handles that to avoid racing with openEditModal().
    }
    return () => {
      document.body.classList.remove('hide-bottom-nav');
    };
  }, [selectedAppIndex]);

  // 🛡️ استعادة البار عند إغلاق كلا الـ overlays
  useEffect(() => {
    if (selectedAppIndex === null && !editingApp) {
      if (setIsEditingApp) setIsEditingApp(false);
    }
  }, [selectedAppIndex, editingApp]);

  // 🛡️ الاستماع لأحداث العودة للطلب أو الربط العميق من الإشعارات أو الملف الشخصي
  useEffect(() => {
    const handleDeepLink = (e: any) => {
      const appId = e.detail?.appId;
      if (!appId || !safeApps.length) return;
      const targetApp = safeApps.find(a => a.id === appId);
      if (targetApp) {
        setStatusFilter('all');
        setHighlightedAppId(appId);
        setTimeout(() => {
          const el = document.getElementById(`app-card-${appId}`);
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 150);
      }
    };

    window.addEventListener('prolink_open_sent_applications', handleDeepLink);
    window.addEventListener('prolink_open_incoming_applications', handleDeepLink);
    return () => {
      window.removeEventListener('prolink_open_sent_applications', handleDeepLink);
      window.removeEventListener('prolink_open_incoming_applications', handleDeepLink);
    };
  }, [safeApps]);

  // CV open/download: signed URLs for private buckets, data:/blob: handled natively.
  const handleOpenApplicantCV = async (cvUrl: string, _name?: string) => {
    if (!cvUrl) {
      addToast('لا يوجد ملف سيرة ذاتية مرفق لهذا الطلب', 'error');
      return;
    }
    try {
      await openCv(cvUrl);
    } catch (e: any) {
      addToast(e?.message || 'تعذر فتح السيرة الذاتية', 'error');
    }
  };

  const handleDownloadApplicantCV = async (cvUrl: string, name?: string) => {
    if (!isAdmin) {
      addToast('تحميل الملفات المرفقة متاح للإدارة فقط 🛡️', 'warning');
      return;
    }
    if (!cvUrl) return;
    try {
      await downloadCv(cvUrl, name || 'applicant');
    } catch (e: any) {
      addToast(e?.message || 'تعذر تنزيل السيرة الذاتية', 'error');
    }
  };

  const normalizeWorkHistory = (rawWorks: any): any[] => {
    let list = rawWorks;
    if (typeof list === 'string') {
      try { list = JSON.parse(list); } catch { list = []; }
    }
    if (!Array.isArray(list)) return [];
    return list
      .filter((w: any) => w && typeof w === 'object' && (w.company || w.companyName || w.role || w.title || w.position || w.tasks || w.description))
      .map((w: any) => ({
        company: w.company || w.companyName || '',
        role: w.role || w.title || w.position || '',
        period: w.period || w.duration || (w.startDate ? `${w.startDate}${w.endDate ? ` - ${w.endDate}` : ''}` : '') || w.hours || '',
        hours: w.hours || '',
        salary: w.salary || '',
        tasks: w.tasks || w.description || w.summary || '',
        skills: w.skills || '',
      }));
  };

  const normalizeLanguages = (rawLangs: any): string[] => {
    let list = rawLangs;
    if (typeof list === 'string') {
      try {
        const parsed = JSON.parse(list);
        list = Array.isArray(parsed) ? parsed : list.split(/[,،]/);
      } catch {
        list = list.split(/[,،]/);
      }
    }
    if (!Array.isArray(list)) return [];
    return list
      .map((l: any) => {
        if (typeof l === 'string') return l.trim();
        if (l && typeof l === 'object') {
          const name = l.name || l.language || l.title || '';
          const level = l.level || l.proficiency || '';
          return name ? (level ? `${name} (${level})` : name) : '';
        }
        return '';
      })
      .filter(Boolean);
  };

  // Helper to reliably retrieve complete applicant profile (employer view & seeker view)
  const resolveApplicant = (app: JobApplication) => {
    const cachedUser = allUsers.find(u => u.id === app.applicant_id);
    const fetchedProfile = app.applicant_id ? fetchedProfilesById[app.applicant_id] : null;
    const joinedProfile = (app as any).applicant;
    const seekerFallback = isSentView ? appUser : null;
    const profile: any = {
      ...(cachedUser || {}),
      ...(seekerFallback || {}),
      ...(joinedProfile || {}),
      ...(fetchedProfile || {}),
    };
    const data: any = app.applicant_data || {};
    const appCvData: any = data.cv_data || data.atsCV || {};
    const profileCvData: any = profile?.cv_data || profile?.atsCV || {};
    const mergedCvData: any = { ...profileCvData, ...appCvData };

    const appWorks = normalizeWorkHistory(data.prevWorks);
    const appWorkExps = normalizeWorkHistory(data.workExperiences || (app as any).work_experiences);
    const appCvWorks = normalizeWorkHistory(appCvData.workExperiences || appCvData.prevWorks || appCvData.experiences);
    const profWorks = normalizeWorkHistory(profile?.prevWorks || profile?.work_experiences || profile?.workExperiences);
    const profCvWorks = normalizeWorkHistory(profileCvData.workExperiences || profileCvData.prevWorks || profileCvData.experiences);
    const hasExplicitWorks = data.isATSVerified && (Array.isArray(data.prevWorks) || Array.isArray(data.workExperiences));
    const workHistory = appWorks.length > 0 ? appWorks
      : appWorkExps.length > 0 ? appWorkExps
      : hasExplicitWorks ? []
      : appCvWorks.length > 0 ? appCvWorks
      : profWorks.length > 0 ? profWorks
      : profCvWorks;

    const rawSkills =
      (Array.isArray(data.skills)
        ? (data.skills.length > 0 || data.isATSVerified ? data.skills : null)
        : (typeof data.skills === 'string' && data.skills.trim() ? data.skills : null)) ||
      ((app as any).skills && (Array.isArray((app as any).skills) ? (app as any).skills.length > 0 : Boolean(String((app as any).skills).trim())) ? (app as any).skills : null) ||
      (mergedCvData.skills && (Array.isArray(mergedCvData.skills) ? mergedCvData.skills.length > 0 : Boolean(mergedCvData.skills)) ? mergedCvData.skills : null) ||
      profile?.skills ||
      [];

    const languages = normalizeLanguages(data.languages || mergedCvData.languages || profile?.languages);
    const experienceSummary =
      (data.experience !== undefined ? data.experience : undefined) ??
      (app as any).experience ??
      mergedCvData.experienceText ??
      profile?.experience ??
      (workHistory.length > 0
        ? workHistory.map(w => `${w.role || ''}${w.company ? ` - ${w.company}` : ''}${w.period ? ` (${w.period})` : ''}`).filter(Boolean).join('\n')
        : '');

    return {
      ...profile,
      ...data,
      id: app.applicant_id || profile?.id || data.id,
      name: (data.name !== undefined ? data.name : undefined) || (app as any).applicantName || profile?.name || profile?.full_name || 'متقدم',
      avatar: data.avatar || profile?.avatar || profile?.avatar_url || '',
      phone: data.phone !== undefined ? data.phone : (mergedCvData.phone || profile?.phone || ''),
      email: data.email !== undefined ? data.email : (mergedCvData.email || profile?.email || ''),
      location: data.location !== undefined ? data.location : (mergedCvData.location || profile?.location || ''),
      title: data.title !== undefined ? data.title : (mergedCvData.title || profile?.title || profile?.job_title || profile?.headline || ''),
      bio: data.bio !== undefined ? data.bio : (mergedCvData.summary || profile?.bio || ''),
      experience: experienceSummary,
      education: data.education !== undefined ? data.education : ((app as any).education || mergedCvData.educationText || profile?.education || ''),
      skills: rawSkills,
      prevWorks: workHistory,
      workHistory,
      languages,
      cv_data: mergedCvData,
      cvUrl: app.cv_url || data.cvUrl || data.cv_url || profile?.cvUrl || profile?.cv_url || '',
    };
  };

  // Helper to retrieve employer info (used in isSentView — job seeker sees employer header)
  const resolveEmployer = (app: JobApplication) => {
    const empId = app.employer_id || (app as any).employerId || app.jobs?.employer_id || app.jobs?.user_id || app.job?.employer_id;
    const empProfile = empId ? allUsers.find(u => u.id === empId) : null;
    const jobCompany = (app as any).company || app.jobs?.company || app.job?.company || (app as any).companyName;
    const candidateName = empProfile?.name || (app as any).employer_name || (app as any).employerName || jobCompany;
    return {
      id: empId || '',
      name: candidateName && candidateName !== 'صاحب العمل' ? candidateName : (jobCompany || 'جهة التوظيف'),
      avatar: empProfile?.avatar || (empProfile as any)?.avatar_url || (app as any).employer_avatar || '',
      cover: (app as any).employer_cover || empProfile?.coverUrl || (empProfile as any)?.cover_url || (app.jobs as any)?.image_url || '',
      companyName: empProfile?.companyName || jobCompany || '',
      title: empProfile?.title || empProfile?.displayTitle || (empProfile as any)?.job_title || '',
      phone: empProfile?.phone || '',
      email: empProfile?.email || '',
      location: empProfile?.location || (app.jobs as any)?.location || '',
    };
  };

  // ── Rating system (localStorage) ─────────────────────────────────────
  const getRatings = (): Record<string, number> => {
    try { return JSON.parse(localStorage.getItem('prolink_app_ratings') || '{}'); } catch { return {}; }
  };
  const getNotes = (): Record<string, string> => {
    try { return JSON.parse(localStorage.getItem('prolink_app_notes') || '{}'); } catch { return {}; }
  };
  const [ratings, setRatings] = useState<Record<string, number>>(getRatings);
  const [notes, setNotes] = useState<Record<string, string>>(getNotes);
  const [showNotesFor, setShowNotesFor] = useState<string | null>(null);

  // ── Return to specific applicant in the list & auto-scroll ─────────────
  const handleReturnToApplicant = (index?: number) => {
    const targetIdx = index !== undefined ? index : (selectedAppIndex ?? 0);
    const targetApp = filteredApps[targetIdx];
    setSelectedAppIndex(null);
    setShowScheduler(false);

    if (targetApp) {
      setHighlightedAppId(targetApp.id);
      setTimeout(() => {
        const el = document.getElementById(`app-card-${targetApp.id}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 150);

      setTimeout(() => {
        setHighlightedAppId(null);
      }, 3500);
    }
  };

  const setRating = (appId: string, rating: number) => {
    const next = { ...(ratings || {}), [appId]: rating };
    setRatings(next);
    localStorage.setItem('prolink_app_ratings', JSON.stringify(next));
  };

  const saveNote = (appId: string, note: string) => {
    const next = { ...(notes || {}), [appId]: note };
    setNotes(next);
    localStorage.setItem('prolink_app_notes', JSON.stringify(next));
  };

  // Interview Scheduler State
  const [showScheduler, setShowScheduler] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [interviewDate, setInterviewDate] = useState('');
  const [interviewTime, setInterviewTime] = useState('');

  const isApproved = isApprovedStatus;
  const isRejected = isRejectedStatus;
  const isPending = isPendingStatus;

  const uniqueJobs = useMemo(() => {
    const map = new Map<string, { key: string; title: string; count: number }>();
    for (const app of safeApps) {
      const key = getAppJobKey(app);
      const title = getAppJobTitle(app);
      const existing = map.get(key);
      if (existing) existing.count += 1;
      else map.set(key, { key, title, count: 1 });
    }
    return Array.from(map.values());
  }, [safeApps]);

  const activeJobInfo = useMemo(
    () => (jobFilter === 'all' ? null : uniqueJobs.find(j => j.key === jobFilter) || null),
    [jobFilter, uniqueJobs]
  );

  useEffect(() => {
    if (jobFilter !== 'all' && !uniqueJobs.some(j => j.key === jobFilter)) {
      setJobFilter('all');
    }
  }, [jobFilter, uniqueJobs]);

  const jobScopedApps = useMemo(
    () => (jobFilter === 'all' ? safeApps : safeApps.filter(a => getAppJobKey(a) === jobFilter)),
    [safeApps, jobFilter]
  );

  const pendingCount = jobScopedApps.filter(a => isPending(a.status)).length;
  const approvedCount = jobScopedApps.filter(a => isApproved(a.status)).length;
  const rejectedCount = jobScopedApps.filter(a => isRejected(a.status)).length;

  const filteredApps = jobScopedApps.filter(app => {
    if (!app) return false;
    const name = (app.applicant_data?.name || (app as any).applicantName || '').toLowerCase();
    const company = ((app as any).company || (app.jobs as any)?.company || (app as any).job?.company || (app as any).employer_name || '').toLowerCase();
    const title = (app.job?.title || app.jobs?.title || (app as any).jobTitle || '').toLowerCase();
    const employer = ((app as any).employer_name || (app as any).employerName || '').toLowerCase();
    const query = (searchQuery || '').toLowerCase();
    const matchesSearch = !query || name.includes(query) || title.includes(query) || company.includes(query) || employer.includes(query);

    let matchesStatus = true;
    if (statusFilter === 'approved') matchesStatus = isApproved(app.status);
    else if (statusFilter === 'rejected') matchesStatus = isRejected(app.status);
    else if (statusFilter === 'pending') matchesStatus = isPending(app.status);

    return matchesSearch && matchesStatus;
  });

  useEffect(() => {
    const validIds = new Set(safeApps.map(a => a.id));
    setSelectedIds(prev => {
      let changed = false;
      const next = new Set<string>();
      prev.forEach(id => {
        if (validIds.has(id)) next.add(id);
        else changed = true;
      });
      return changed ? next : prev;
    });
  }, [safeApps]);

  const toggleSelectOne = (appId: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(appId)) next.delete(appId);
      else next.add(appId);
      return next;
    });
  };

  const allFilteredSelected = filteredApps.length > 0 && filteredApps.every(a => selectedIds.has(a.id));

  const toggleSelectAllFiltered = () => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        filteredApps.forEach(a => next.delete(a.id));
      } else {
        filteredApps.forEach(a => next.add(a.id));
      }
      return next;
    });
  };

  const selectedApps = useMemo(
    () => safeApps.filter(a => selectedIds.has(a.id)),
    [safeApps, selectedIds]
  );

  const exportScopePrefix = activeJobInfo ? `${activeJobInfo.title} - ` : '';

  // 🔍 جلب البروفايل الكامل للمتقدم عند عرض الطلبات الواردة لصاحب العمل لضمان عرض كافة الخبرات والأعمال واللغات
  useEffect(() => {
    if (isSentView) return;
    const idsToFetch = new Set<string>();
    const currentApp = selectedAppIndex !== null ? filteredApps[selectedAppIndex] : null;
    if (currentApp?.applicant_id && !fetchedProfilesById[currentApp.applicant_id]) {
      idsToFetch.add(currentApp.applicant_id);
    }
    if (idsToFetch.size === 0 && safeApps.length > 0) {
      safeApps.slice(0, 20).forEach(a => {
        if (a?.applicant_id && !fetchedProfilesById[a.applicant_id]) {
          const ap = (a as any).applicant;
          if (!ap || (ap.cv_data === undefined && ap.work_experiences === undefined && ap.experience === undefined)) {
            idsToFetch.add(a.applicant_id);
          }
        }
      });
    }
    if (idsToFetch.size === 0) return;
    let active = true;
    (async () => {
      try {
        const { data } = await (supabase as any)
          .from('profiles')
          .select('*')
          .in('id', Array.from(idsToFetch));
        if (!active || !Array.isArray(data) || data.length === 0) return;
        setFetchedProfilesById(prev => {
          const next = { ...prev };
          data.forEach((p: any) => { if (p?.id) next[p.id] = p; });
          return next;
        });
      } catch (_) {}
    })();
    return () => { active = false; };
  }, [isSentView, selectedAppIndex, safeApps.length]);

  const selectedApp = selectedAppIndex !== null && filteredApps[selectedAppIndex] ? filteredApps[selectedAppIndex] : null;

  // Snap Scroll Navigation for detail view
  useEffect(() => {
    if (selectedAppIndex !== null) {
      const el = document.getElementById(`app-detail-item-${selectedAppIndex}`);
      if (el) {
        el.scrollIntoView({ behavior: 'instant', block: 'start' });
      }
    }
  }, [selectedAppIndex]);

  // Automatically mark currently opened applicant as seen
  useEffect(() => {
    if (selectedAppIndex !== null && filteredApps[selectedAppIndex] && appUser?.id) {
      const currentId = filteredApps[selectedAppIndex].id;
      try {
        const raw = localStorage.getItem(`prolink_seen_apps_${appUser.id}`);
        const set = raw ? new Set(JSON.parse(raw)) : new Set<string>();
        if (!set.has(currentId)) {
          set.add(currentId);
          localStorage.setItem(`prolink_seen_apps_${appUser.id}`, JSON.stringify(Array.from(set)));
          window.dispatchEvent(new Event('prolink_seen_apps_updated'));
        }
      } catch (_) { }
    }
  }, [selectedAppIndex, filteredApps, appUser?.id]);

  const scrollToApp = (index: number) => {
    if (index < 0 || index >= filteredApps.length) return;
    setSelectedAppIndex(index);
    if (detailContainerRef.current) {
      detailContainerRef.current.scrollTo({
        top: 0,
        behavior: 'instant'
      });
    }
  };

  const handleScheduleInterview = async () => {
    if (!interviewDate || !interviewTime || !appUser || !selectedApp) {
      addToast('يرجى تحديد التاريخ والوقت أولاً', 'error');
      return;
    }

    const phone = selectedApp.applicant_data?.phone || '';
    const name = selectedApp.applicant_data?.name || (selectedApp as any).applicantName || 'متقدمنا العزيز';
    const jobTitle = selectedApp.job?.title || selectedApp.jobs?.title || (selectedApp as any).jobTitle || 'الوظيفة';

    // 📨 1. Internal Message (Professional Card Template)
    const professionalMessage = `
🗓️ **دعوة رسمية لمقابلة عمل**

عزيزي/تـي **${name}**،
يسرنا إبلاغك بأنه قد تم ترشيحك لإجراء مقابلة عمل لوظيفة **"${jobTitle}"** في شركتنا، وذلك بناءً على تميز سيرتك الذاتية.

📍 **تفاصيل الموعد:**
- **التاريخ:** ${interviewDate}
- **الوقت:** ${interviewTime}

نحن بانتظار حضورك في الوقت المحدد لمناقشة فرص انضمامك لفريقنا المتميز. 
يرجى تأكيد استلامك لهذه الدعوة.

تمنياتنا لك بالتوفيق والنجاح.
    `.trim();

    try {
      if (selectedApp.applicant_id) {
        await (supabase.from('messages') as any).insert([{
          sender_id: appUser.id,
          receiver_id: selectedApp.applicant_id,
          content: professionalMessage
        }]);
      }

      const userAccountName = appUser?.name 
        ? (appUser?.companyName && appUser.companyName !== appUser.name ? `${appUser.name} (${appUser.companyName})` : appUser.name)
        : (appUser?.companyName || (selectedApp as any).company || 'مستخدم المنصة');

      // 🚀 Update status in Database silently and professionally
      await handleApplicationAction(selectedApp.id, jobTitle, 'approved', {
        applicantId: selectedApp.applicant_id,
        companyName: userAccountName,
        employerName: userAccountName,
      });

      setShowScheduler(false);
      addToast('✅ تم قبول الطلب وتحديد موعد المقابلة بنجاح');
    } catch (err: any) {
      addToast('فشل في حفظ موعد المقابلة: ' + err.message, 'error');
    }
  };

  return (
    <div className="space-y-6" dir="rtl">
      {/* Header & Filter Area */}
      {/* Header & Control Area (White Theme Horizontal Bars) */}
      <div className="bg-white dark:bg-slate-800 p-6 rounded-[2.5rem] border border-slate-100 dark:border-slate-700 shadow-sm space-y-5 transition-colors">

        {/* Title Row */}
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-black text-slate-800 dark:text-white">طلبات التوظيف</h2>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-widest mt-0.5">
              إدارة وتنظيم {incomingApplications.length} طلب تقديم
            </p>
          </div>
          <span className="px-3 py-1 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-full text-[10px] font-black border border-blue-100 dark:border-blue-800/40">
            {statusFilter === 'all'
              ? `الكل (${filteredApps.length})`
              : statusFilter === 'pending'
                ? (isSentView ? `قيد الانتظار (${filteredApps.length})` : `قيد المراجعة (${filteredApps.length})`)
                : statusFilter === 'approved'
                  ? (isSentView ? `المقبولة (${filteredApps.length})` : `المقبولين (${filteredApps.length})`)
                  : (isSentView ? `المعتذر عنها (${filteredApps.length})` : `المرفوضين (${filteredApps.length})`)}
          </span>
        </div>

        {/* ── JOB FILTER (Employer: select specific job or all jobs) ── */}
        {!isSentView && uniqueJobs.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest flex items-center gap-1.5">
              <Filter size={11} className="text-blue-500" />
              <span>تصفية وسحب المتقدمين حسب الوظيفة:</span>
            </p>
            <select
              value={jobFilter}
              onChange={(e) => {
                setJobFilter(e.target.value);
                setSelectedAppIndex(null);
                setSelectedIds(new Set());
              }}
              className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl px-4 py-3 text-xs font-black text-slate-800 dark:text-white outline-none focus:ring-4 focus:ring-blue-50/50 dark:focus:ring-blue-900/30 cursor-pointer"
            >
              <option value="all">كل الوظائف المنشورة ({safeApps.length} متقدم)</option>
              {uniqueJobs.map(j => (
                <option key={j.key} value={j.key}>
                  {j.title} ({j.count} متقدم)
                </option>
              ))}
            </select>
          </div>
        )}

        {/* ── BAR 1 (Upper Horizontal Bar): Filter Tabs ── */}
        <div className="space-y-1.5">
          <p className="text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">تصفية الحالات:</p>
          <div className="flex gap-2 items-center flex-wrap w-full overflow-x-auto pb-1">
            {[
              { id: 'all', label: `الكل (${jobScopedApps.length})` },
              { id: 'pending', label: isSentView ? `قيد الانتظار (${pendingCount})` : `قيد المراجعة (${pendingCount})` },
              { id: 'approved', label: isSentView ? `المقبولة (${approvedCount})` : `المقبولين (${approvedCount})` },
              { id: 'rejected', label: isSentView ? `المعتذر عنها (${rejectedCount})` : `المرفوضين (${rejectedCount})` }
            ].map(f => (
              <button
                key={f.id}
                onClick={() => {
                  setStatusFilter(f.id as any);
                  setSelectedAppIndex(null);
                }}
                className={`flex-1 sm:flex-none min-w-[90px] text-center px-4 py-2.5 rounded-2xl text-[11px] font-black transition-all cursor-pointer ${statusFilter === f.id
                  ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20'
                  : 'bg-slate-100 dark:bg-slate-700/60 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* ── BAR 2 (Lower Horizontal Bar): Excel Export Buttons (Job-Aware + Selected-Aware) ── */}
        {!isSentView && (
          <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-700/60">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <p className="text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest flex items-center gap-1.5">
                <FileSpreadsheet size={12} className="text-emerald-600" />
                <span>تصدير وتقارير الإكسل:</span>
              </p>
              <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-800/40 truncate max-w-full">
                {activeJobInfo ? `الوظيفة: ${activeJobInfo.title}` : 'نطاق التصدير: جميع الوظائف'}
              </span>
            </div>
            <div className="flex gap-2 items-center flex-wrap w-full">
              {selectedApps.length > 0 && (
                <button
                  type="button"
                  onClick={() => exportToExcel(selectedApps, `${exportScopePrefix}المحددين (${selectedApps.length})`, addToast, allUsers)}
                  className="flex-1 min-w-[140px] flex items-center justify-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl text-[11px] font-black transition-all shadow-md shadow-indigo-500/20 cursor-pointer active:scale-95"
                >
                  <Download size={14} /> المحددين فقط ({selectedApps.length})
                </button>
              )}
              <button
                type="button"
                onClick={() => exportToExcel(jobScopedApps, `${exportScopePrefix}الكل`, addToast, allUsers)}
                disabled={jobScopedApps.length === 0}
                className="flex-1 min-w-[110px] flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-2xl text-[11px] font-black border border-blue-100 dark:border-blue-800/50 hover:bg-blue-100 transition-all disabled:opacity-50 shadow-sm cursor-pointer"
              >
                <Download size={14} /> الكل ({jobScopedApps.length})
              </button>
              <button
                type="button"
                onClick={() => exportToExcel(jobScopedApps.filter(a => isApproved(a.status)), `${exportScopePrefix}المقبولين`, addToast, allUsers)}
                disabled={approvedCount === 0}
                className="flex-1 min-w-[110px] flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 rounded-2xl text-[11px] font-black border border-emerald-100 dark:border-emerald-800/50 hover:bg-emerald-100 transition-all disabled:opacity-50 shadow-sm cursor-pointer"
              >
                <Download size={14} /> المقبولين ({approvedCount})
              </button>
              <button
                type="button"
                onClick={() => exportToExcel(jobScopedApps.filter(a => isPending(a.status)), `${exportScopePrefix}قيد المراجعة`, addToast, allUsers)}
                disabled={pendingCount === 0}
                className="flex-1 min-w-[110px] flex items-center justify-center gap-2 px-4 py-2.5 bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 rounded-2xl text-[11px] font-black border border-amber-100 dark:border-amber-800/50 hover:bg-amber-100 transition-all disabled:opacity-50 shadow-sm cursor-pointer"
              >
                <Download size={14} /> قيد المراجعة ({pendingCount})
              </button>
              <button
                type="button"
                onClick={() => exportToExcel(jobScopedApps.filter(a => isRejected(a.status)), `${exportScopePrefix}المرفوضين`, addToast, allUsers)}
                disabled={rejectedCount === 0}
                className="flex-1 min-w-[110px] flex items-center justify-center gap-2 px-4 py-2.5 bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-400 rounded-2xl text-[11px] font-black border border-red-100 dark:border-red-800/50 hover:bg-red-100 transition-all disabled:opacity-50 shadow-sm cursor-pointer"
              >
                <Download size={14} /> المرفوضين ({rejectedCount})
              </button>
            </div>
          </div>
        )}

        {/* ── BAR 3 (Selection & Bulk Delete Bar for Employer) ── */}
        {!isSentView && filteredApps.length > 0 && (
          <div className="flex items-center justify-between gap-2 flex-wrap pt-2 border-t border-slate-100 dark:border-slate-700/60">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={toggleSelectAllFiltered}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[11px] font-black border transition-all cursor-pointer active:scale-95 ${
                  allFilteredSelected
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                    : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                }`}
              >
                {allFilteredSelected ? <CheckSquare size={14} /> : <Square size={14} />}
                <span>{allFilteredSelected ? `إلغاء تحديد الكل (${filteredApps.length})` : `تحديد الكل (${filteredApps.length})`}</span>
              </button>

              {selectedIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="px-3 py-2 rounded-xl text-[11px] font-black bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 transition-all cursor-pointer"
                >
                  إلغاء التحديد ({selectedIds.size})
                </button>
              )}
            </div>

            {selectedIds.size > 0 && (
              <button
                type="button"
                onClick={() => setAppsToDeleteIds(Array.from(selectedIds))}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[11px] font-black bg-red-600 hover:bg-red-700 text-white shadow-md shadow-red-500/20 transition-all cursor-pointer active:scale-95"
              >
                <Trash2 size={14} />
                <span>حذف المحددين ({selectedIds.size})</span>
              </button>
            )}
          </div>
        )}

        {/* Search Bar */}
        <div className="relative pt-1">
          <Search className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500" size={16} />
          <input
            type="text"
            placeholder="ابحث باسم المتقدم أو المسمى الوظيفي..."
            className="w-full bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-2xl py-3.5 pr-12 pl-4 text-xs font-bold text-slate-800 dark:text-white outline-none focus:ring-4 focus:ring-blue-50/50 dark:focus:ring-blue-900/30 transition-all placeholder:text-slate-400 dark:placeholder:text-slate-500"
            value={searchQuery}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSearchQuery(sanitizeInput(e.target.value))}
          />
        </div>
      </div>


      {/* Vertical Single-Column List of Applicant Cards */}
      <div className="flex flex-col space-y-4 w-full">

        <AnimatePresence mode="popLayout">
          {filteredApps.length === 0 ? (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="col-span-full py-20 text-center bg-white/50 dark:bg-slate-800/50 rounded-[2.5rem] border-2 border-dashed border-slate-100 dark:border-slate-700">
              <FileText className="mx-auto text-slate-200 dark:text-slate-600 mb-4" size={48} />
              <p className="text-sm font-bold text-slate-400 dark:text-slate-500">لا توجد طلبات مطابقة حالياً</p>
            </motion.div>
          ) : filteredApps.map((app, i) => {
            const isHighlighted = highlightedAppId === app.id;
            return (
              <motion.div
                key={app.id}
                id={`app-card-${app.id}`}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ delay: i * 0.05 }}
                layout
                className="scroll-mt-24 transition-all duration-300"
              >
                <GlassCard 
                  onClick={() => {
                    const idx = filteredApps.findIndex(a => a.id === app.id);
                    setSelectedAppIndex(idx >= 0 ? idx : 0);
                  }}
                  className={`rounded-[2.2rem] transition-all duration-300 group relative overflow-hidden cursor-pointer ${isHighlighted
                  ? 'ring-4 ring-blue-500/80 border-blue-500 shadow-2xl shadow-blue-500/30 scale-[1.01] bg-blue-50/70 dark:bg-blue-950/50'
                  : selectedIds.has(app.id) && !isSentView
                    ? 'ring-2 ring-blue-600 border-blue-400 bg-blue-50/40 dark:bg-blue-950/30 shadow-md'
                    : 'border border-white dark:border-slate-700 shadow-sm hover:shadow-xl hover:translate-y-[-4px] bg-white/90 dark:bg-slate-800/90'
                  } ${isSentView ? 'p-0' : 'p-4 sm:p-5'}`}>
                  {isHighlighted && (
                    <div className="absolute top-2 left-2 z-20 px-3 py-1 bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-full text-[9px] font-black shadow-lg flex items-center gap-1.5 animate-bounce">
                      <Sparkles size={11} className="text-amber-300" />
                      <span>{isSentView ? 'الطلب المعروض حالياً 📍' : 'المتقدم المعروض حالياً 📍'}</span>
                    </div>
                  )}
                  {(() => {
                    const resolved = resolveApplicant(app);
                    const employerInfo = resolveEmployer(app);
                    // 🏢 في الطلبات المرسلة للباحث نعرض صورة وغلاف صاحب العمل، وعند صاحب العمل نعرض المتقدم
                    const cardParty = isSentView ? employerInfo : resolved;
                    const cardCover = isSentView ? (employerInfo.cover || (app.jobs as any)?.image_url || (app as any).job?.image_url) : null;

                    return (
                      <div className="w-full flex flex-col">
                        {/* 🖼️ غلاف متجاوب يغطي النصف العلوي في كروت الطلبات المرسلة للباحث */}
                        {isSentView && (
                          <div className="relative w-full h-24 sm:h-28 overflow-hidden bg-slate-200 dark:bg-slate-800 rounded-t-[2.2rem]">
                            {cardCover ? (
                              <img
                                src={cardCover}
                                alt="Cover"
                                className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                              />
                            ) : (
                              <div className="w-full h-full bg-gradient-to-r from-blue-700 via-indigo-700 to-slate-900 flex items-center justify-center">
                                <Briefcase className="text-white/20" size={32} />
                              </div>
                            )}
                            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
                            <div className="absolute top-3 left-3 text-[10px] font-black text-white bg-black/40 backdrop-blur-md px-3 py-1 rounded-xl flex items-center gap-1">
                              {isApproved(app.status) && <><CheckCircle size={12} className="text-emerald-400" /> <span>{isSentView ? 'تم القبول' : 'مقبول'}</span></>}
                              {isRejected(app.status) && <><XCircle size={12} className="text-red-400" /> <span>{isSentView ? 'معتذر عنه' : 'مرفوض'}</span></>}
                              {isPending(app.status) && <><Clock size={12} className="text-amber-400" /> <span>{isSentView ? 'قيد الانتظار' : 'قيد المراجعة'}</span></>}
                            </div>
                          </div>
                        )}

                        <div className={`flex items-start gap-3 sm:gap-4 ${isSentView ? 'p-4 sm:p-5 pt-0' : ''}`}>
                          {!isSentView && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleSelectOne(app.id);
                              }}
                              className={`mt-2.5 w-6 h-6 rounded-lg flex items-center justify-center shrink-0 border transition-all cursor-pointer ${
                                selectedIds.has(app.id)
                                  ? 'bg-blue-600 border-blue-600 text-white shadow-sm'
                                  : 'bg-slate-50 dark:bg-slate-900 border-slate-300 dark:border-slate-600 text-slate-400 hover:border-blue-400'
                              }`}
                              title={selectedIds.has(app.id) ? 'إلغاء تحديد المتقدم' : 'تحديد المتقدم للتصدير أو الحذف'}
                            >
                              {selectedIds.has(app.id) ? <CheckSquare size={14} /> : <Square size={14} />}
                            </button>
                          )}
                          <div
                            onClick={(e) => {
                              e.stopPropagation();
                              openUserProfile(cardParty.id, cardParty, app.id);
                            }}
                            className={`relative cursor-pointer group/avatar shrink-0 ${isSentView ? '-mt-7 z-10' : ''}`}
                            title="عرض الملف الشخصي"
                          >
                            <img
                              src={cardParty.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(cardParty.name || 'U')}&background=0a66c2&color=fff`}
                              className={`rounded-2xl object-cover shadow-md border-2 transition-transform group-hover/avatar:scale-105 ${
                                isSentView ? 'w-14 h-14 sm:w-16 sm:h-16 border-white dark:border-slate-800 shadow-xl' : 'w-12 h-12 sm:w-14 sm:h-14'
                              } ${isHighlighted ? 'border-blue-500 scale-105' : 'border-white dark:border-slate-700'}`}
                              alt=""
                            />
                            <div className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-full border-2 border-white dark:border-slate-700 flex items-center justify-center shadow-sm ${isApproved(app.status) ? 'bg-emerald-500' :
                              isRejected(app.status) ? 'bg-red-500' :
                                'bg-amber-500'
                              }`}>
                              {isApproved(app.status) ? <CheckCircle size={10} className="text-white" /> :
                                isRejected(app.status) ? <XCircle size={10} className="text-white" /> :
                                  <Clock size={10} className="text-white" />}
                            </div>
                          </div>

                          <div className={`flex-1 min-w-0 ${isSentView ? 'pt-2' : ''}`}>
                            <div className="flex items-start justify-between">
                              <div>
                                <h3 className="text-sm font-black text-slate-800 dark:text-white truncate">
                                  {isSentView ? (app.jobTitle || app.jobs?.title || 'وظيفة مهنية') : resolved.name}
                                </h3>
                                <p 
                                  onClick={(e) => {
                                    if (isSentView) {
                                      e.stopPropagation();
                                      openUserProfile(employerInfo.id, employerInfo, app.id);
                                    }
                                  }}
                                  className={`text-[10px] text-blue-600 dark:text-blue-400 font-bold mb-1 flex items-center gap-1 ${isSentView ? 'hover:underline cursor-pointer' : ''}`}
                                >
                                  <Briefcase size={10} /> {isSentView ? (employerInfo.name || (app as any).company || (app.jobs as any)?.company || 'الشركة المعلنة') : (app.jobTitle || app.jobs?.title || app.job?.title)}
                                </p>

                              {/* Status badge & live edited summary for sent applications */}
                              {isSentView && (
                                <div className="mt-1.5 mb-1.5 space-y-1.5">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    {isApproved(app.status) && (
                                      <span className="inline-flex items-center gap-1 px-3 py-1 bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 rounded-xl text-[10px] font-black">
                                        <CheckCircle size={12} /> تم قبول طلبك بنجاح 🎉
                                      </span>
                                    )}
                                    {isRejected(app.status) && (
                                      <span className="inline-flex items-center gap-1 px-3 py-1 bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300 rounded-xl text-[10px] font-black">
                                        <XCircle size={12} /> تم الاعتذار عن الطلب 😔
                                      </span>
                                    )}
                                    {isPending(app.status) && (
                                      <span className="inline-flex items-center gap-1 px-3 py-1 bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 rounded-xl text-[10px] font-black">
                                        <Clock size={12} /> قيد المراجعة والانتظار ⏳
                                      </span>
                                    )}
                                  </div>
                                  {(() => {
                                    const cleanSentCover = decodeAppMetaFromCoverLetter(app.cover_letter).coverLetter;
                                    if (!resolved.title && !resolved.phone && !cleanSentCover) return null;
                                    return (
                                      <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 line-clamp-1 break-words [overflow-wrap:anywhere] min-w-0">
                                        {[resolved.title, resolved.phone, cleanSentCover].filter(Boolean).join(' • ')}
                                      </p>
                                    );
                                  })()}
                                </div>
                              )}

                              {/* 💼 Compact Experience & Skills Summary for Employer Card */}
                              {!isSentView && (() => {
                                const cardSkills = Array.isArray(resolved.skills)
                                  ? resolved.skills
                                  : typeof resolved.skills === 'string'
                                    ? resolved.skills.split(/[,،]/).map((s: string) => s.trim()).filter(Boolean)
                                    : [];
                                const hasExp = Boolean(resolved.experience) || (resolved.workHistory && resolved.workHistory.length > 0);
                                if (!hasExp && cardSkills.length === 0) return null;
                                return (
                                  <div className="mb-2 space-y-1.5">
                                    {hasExp && (
                                      <p className="text-[10px] font-bold text-slate-600 dark:text-slate-300 line-clamp-1 flex items-center gap-1">
                                        <Sparkles size={10} className="text-amber-500 shrink-0" />
                                        <span className="truncate">
                                          {resolved.workHistory?.length > 0 ? `(${resolved.workHistory.length} خبرات عملية) ` : ''}
                                          {resolved.experience || (resolved.workHistory?.[0] ? `${resolved.workHistory[0].role || ''} - ${resolved.workHistory[0].company || ''}` : '')}
                                        </span>
                                      </p>
                                    )}
                                    {cardSkills.length > 0 && (
                                      <div className="flex flex-wrap gap-1">
                                        {cardSkills.slice(0, 3).map((sk: any, i: number) => (
                                          <span key={i} className="px-2 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-md text-[9px] font-black border border-slate-200/70 dark:border-slate-700/70">
                                            {String(sk).trim()}
                                          </span>
                                        ))}
                                        {cardSkills.length > 3 && (
                                          <span className="px-1.5 py-0.5 text-[9px] font-black text-blue-600 dark:text-blue-400">
                                            +{cardSkills.length - 3}
                                          </span>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                );
                              })()}

                              {/* ⭐ Star Rating - Employer view only */}
                              {!isSentView && (
                                <div className="flex items-center gap-0.5 mb-2">
                                  {[1, 2, 3, 4, 5].map(star => (
                                    <button
                                      key={star}
                                      onClick={(e) => { e.stopPropagation(); setRating(app.id, star); }}
                                      className="p-0.5 transition-transform hover:scale-125 active:scale-95"
                                    >
                                      <Star
                                        size={12}
                                        className={star <= (ratings[app.id] || 0) ? 'text-amber-400 fill-amber-400' : 'text-slate-200 dark:text-slate-600'}
                                      />
                                    </button>
                                  ))}
                                  {ratings[app.id] > 0 && (
                                    <button
                                      onClick={(e) => { e.stopPropagation(); setShowNotesFor(showNotesFor === app.id ? null : app.id); }}
                                      className={`mr-1 p-0.5 rounded transition-all ${notes[app.id] ? 'text-blue-500' : 'text-slate-300 hover:text-blue-400'}`}
                                      title="ملاحظة خاصة"
                                    >
                                      <StickyNote size={11} />
                                    </button>
                                  )}
                                </div>
                              )}
                              {/* Notes input */}
                              {!isSentView && (
                                <AnimatePresence>
                                  {showNotesFor === app.id && (
                                    <motion.div
                                      initial={{ opacity: 0, height: 0 }}
                                      animate={{ opacity: 1, height: 'auto' }}
                                      exit={{ opacity: 0, height: 0 }}
                                      onClick={(e) => e.stopPropagation()}
                                      className="mb-2 overflow-hidden"
                                    >
                                      <textarea
                                        autoFocus
                                        defaultValue={notes[app.id] || ''}
                                        onBlur={(e) => saveNote(app.id, e.target.value)}
                                        placeholder="أضف ملاحظة خاصة..."
                                        className="w-full text-[10px] font-bold bg-slate-50 dark:bg-slate-700 border border-slate-100 dark:border-slate-600 rounded-xl px-3 py-2 outline-none focus:ring-2 focus:ring-blue-100 resize-none"
                                        rows={2}
                                      />
                                    </motion.div>
                                  )}
                                </AnimatePresence>
                              )}
                            </div>
                            <span className="text-[9px] text-slate-400 dark:text-slate-500 font-bold whitespace-nowrap">
                              {new Date(app.created_at).toLocaleDateString('ar-EG')}
                            </span>
                          </div>

                          {isSentView ? (
                            <div className="flex items-center gap-2 mt-3 flex-wrap">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const idx = filteredApps.findIndex(a => a.id === app.id);
                                  setSelectedAppIndex(idx >= 0 ? idx : 0);
                                }}
                                className="flex-1 min-w-[90px] py-2.5 px-3 bg-slate-900 dark:bg-slate-800 text-white rounded-xl text-[10px] font-black hover:bg-slate-800 transition-all flex items-center justify-center gap-1.5 shadow-sm active:scale-95 cursor-pointer"
                              >
                                <User size={13} />
                                <span>عرض طلبي</span>
                              </button>

                              {isApplicationOwner(app) && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openEditModal(app);
                                  }}
                                  className="py-2.5 px-3 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/50 rounded-xl text-[10px] font-black flex items-center justify-center gap-1.5 active:scale-95 border border-blue-200/50 dark:border-blue-800/50 cursor-pointer"
                                  title="تعديل خطاب التقديم والبيانات"
                                >
                                  <Edit2 size={13} />
                                  <span>تعديل</span>
                                </button>
                              )}

                              {app.status === 'approved' && canUseMessaging && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const targetEmployer = allUsers.find(u => u.id === (app as any).employer_id);
                                    if (targetEmployer) {
                                      setSelectedChat(targetEmployer);
                                      setActiveTab('messages');
                                    } else {
                                      addToast('يمكنك التواصل مع الشركة عبر صفحة الوظيفة أو الرسائل', 'info');
                                    }
                                  }}
                                  className="py-2.5 px-3 bg-emerald-600 text-white rounded-xl text-[10px] font-black flex items-center justify-center gap-1.5 shadow-md shadow-emerald-500/20 active:scale-95 cursor-pointer"
                                >
                                  <MessageSquare size={13} />
                                  <span>محادثة</span>
                                </button>
                              )}

                              {app.status === 'approved' && !canUseMessaging && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const targetEmployer = allUsers.find(u => u.id === (app as any).employer_id);
                                    openContactMenu({ phone: targetEmployer?.phone, email: targetEmployer?.email, name: targetEmployer?.name, website: (targetEmployer as any)?.website });
                                  }}
                                  className="py-2.5 px-3 bg-emerald-600 text-white rounded-xl text-[10px] font-black flex items-center justify-center gap-1.5 shadow-md shadow-emerald-500/20 active:scale-95 cursor-pointer"
                                >
                                  <Phone size={13} />
                                  <span>تواصل</span>
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setAppsToDeleteIds([app.id]);
                                }}
                                className="py-2.5 px-3 bg-red-50 text-red-600 dark:bg-red-900/20 dark:text-red-400 rounded-xl text-[10px] font-black hover:bg-red-100 transition-all flex items-center justify-center gap-1.5 active:scale-95 border border-red-200/50 dark:border-red-800/40 cursor-pointer"
                                title="سحب الطلب نهائياً"
                              >
                                <Trash2 size={13} />
                                <span>سحب</span>
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2 mt-3">
                              <button
                                onClick={() => {
                                  const idx = filteredApps.findIndex(a => a.id === app.id);
                                  setSelectedAppIndex(idx >= 0 ? idx : 0);
                                  setShowScheduler(false);
                                  if (appUser?.id) {
                                    try {
                                      const raw = localStorage.getItem(`prolink_seen_apps_${appUser.id}`);
                                      const set = raw ? new Set(JSON.parse(raw)) : new Set<string>();
                                      set.add(app.id);
                                      localStorage.setItem(`prolink_seen_apps_${appUser.id}`, JSON.stringify(Array.from(set)));
                                      window.dispatchEvent(new Event('prolink_seen_apps_updated'));
                                    } catch (_) { }
                                  }
                                }}
                                className="flex-[2] py-2.5 bg-slate-900 dark:bg-slate-800 text-white rounded-xl text-[10px] font-black hover:bg-slate-800 dark:hover:bg-slate-700 transition-all flex items-center justify-center gap-2 shadow-sm border border-transparent dark:border-slate-700 active:scale-95"
                              >
                                <User size={12} /> التفاصيل
                              </button>

                              {/* Quick Actions */}
                              <div className="flex gap-1.5">
                                {app.status === 'approved' && canUseMessaging ? (
                                  <motion.button
                                    whileHover={{ scale: 1.1, y: -2 }}
                                    whileTap={{ scale: 0.9 }}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      const targetUser = allUsers.find(u => u.id === app.applicant_id);
                                      if (targetUser) {
                                        setSelectedChat(targetUser);
                                        setActiveTab('messages');
                                      } else {
                                        addToast('لم يتم العثور على حساب المتقدم', 'error');
                                      }
                                    }}
                                    className="w-9 h-9 flex items-center justify-center rounded-xl bg-blue-600 text-white shadow-lg shadow-blue-200 dark:shadow-blue-900/40 transition-all"
                                    title="دردشة فورية"
                                  >
                                    <MessageSquare size={16} />
                                  </motion.button>
                                ) : (
                                  <motion.button
                                    whileHover={{ scale: 1.1, y: -2 }}
                                    whileTap={{ scale: 0.9 }}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      const compName = appUser?.name 
  ? (appUser?.companyName && appUser.companyName !== appUser.name ? `${appUser.name} (${appUser.companyName})` : appUser.name)
  : (appUser?.companyName || (app as any).company || (app as any).job?.company || (app as any).jobs?.company || 'مستخدم المنصة');
                                      handleApplicationAction(app.id, app.job?.title || app.jobs?.title || app.jobTitle || 'وظيفة', 'approved', {
                                        applicantId: app.applicant_id || (app as any).applicantId,
                                        companyName: compName,
                                        employerName: compName,
                                      });
                                    }}
                                    className="w-9 h-9 flex items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-900/20 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-800/30 hover:bg-emerald-500 hover:text-white transition-all"
                                    title="قبول الطلب"
                                  >
                                    <CheckCircle size={16} />
                                  </motion.button>
                                )}

                                <motion.button
                                  whileHover={{ scale: 1.1, y: -2 }}
                                  whileTap={{ scale: 0.9 }}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (app.status !== 'rejected') {
                                      const compName = appUser?.name 
  ? (appUser?.companyName && appUser.companyName !== appUser.name ? `${appUser.name} (${appUser.companyName})` : appUser.name)
  : (appUser?.companyName || (app as any).company || (app as any).job?.company || (app as any).jobs?.company || 'مستخدم المنصة');
                                      handleApplicationAction(app.id, app.job?.title || app.jobs?.title || app.jobTitle || 'وظيفة', 'rejected', {
                                        applicantId: app.applicant_id || (app as any).applicantId,
                                        companyName: compName,
                                        employerName: compName,
                                      });
                                    }
                                  }}
                                  className={`w-9 h-9 flex items-center justify-center rounded-xl transition-all ${app.status === 'rejected'
                                    ? 'bg-red-500 text-white shadow-lg shadow-red-200 dark:shadow-red-900/40 cursor-default'
                                    : 'bg-red-50 text-red-600 dark:bg-red-900/20 dark:text-red-400 border border-red-100 dark:border-red-800/30 hover:bg-red-500 hover:text-white hover:shadow-lg hover:shadow-red-200 dark:hover:shadow-red-900/40'
                                    }`}
                                  title="رفض الطلب"
                                >
                                  <XCircle size={16} />
                                </motion.button>

                                <motion.button
                                  whileHover={{ scale: 1.1, y: -2 }}
                                  whileTap={{ scale: 0.9 }}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setAppsToDeleteIds([app.id]);
                                  }}
                                  className="w-9 h-9 flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-red-600 hover:text-white hover:border-red-600 transition-all cursor-pointer"
                                  title="حذف الطلب"
                                >
                                  <Trash2 size={15} />
                                </motion.button>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                    );
                  })()}
                </GlassCard>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      {/* Details Full Page Feed with Snap Scrolling — Portaled above Navbar & MobileNav */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {selectedAppIndex !== null && filteredApps.length > 0 && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="fixed inset-0 h-[100dvh] max-h-[100dvh] z-[300] bg-slate-950 text-slate-800 dark:text-white flex flex-col overflow-hidden"
              dir="rtl"
            >
            {/* ── Top Bar with Counter, Back & Prev/Next ── */}
            <div
              className="shrink-0 relative z-30 flex items-center justify-between px-3 md:px-6 py-2.5 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border-b border-slate-200 dark:border-slate-800 shadow-sm gap-2"
              style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 12px)' }}
            >
              {/* Back Button to Applications List */}
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleReturnToApplicant(selectedAppIndex)}
                  className="flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white rounded-2xl text-xs font-black transition-all active:scale-95 shadow-md shadow-blue-500/30 shrink-0"
                  title="الرجوع لصفحة الطلبات"
                >
                  <ArrowRight size={18} />
                  <span>رجوع للطلبات</span>
                </button>

                <span className="hidden sm:inline-flex px-3 py-1 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-full text-[11px] font-black border border-slate-200 dark:border-slate-700">
                  طلب {selectedAppIndex + 1} من {filteredApps.length}
                </span>
              </div>

              {/* Current party mini info (صاحب العمل للباحث، والمتقدم لصاحب العمل) */}
              {(() => {
                const currentApp = filteredApps[selectedAppIndex];
                if (!currentApp) return null;
                const topMiniInfo = isSentView ? resolveEmployer(currentApp) : resolveApplicant(currentApp);
                const titleOrJob = isSentView
                  ? (currentApp.job?.title || currentApp.jobs?.title || (currentApp as any).jobTitle || 'وظيفة مهنية')
                  : topMiniInfo.name;
                return (
                  <div 
                    onClick={() => openUserProfile(isSentView ? topMiniInfo.id : (resolveApplicant(currentApp).id || currentApp.applicant_id), topMiniInfo, currentApp.id)}
                    className="flex items-center gap-2 min-w-0 cursor-pointer group/top hover:opacity-80 transition-opacity"
                    title="عرض الملف الشخصي"
                  >
                    <img
                      src={topMiniInfo.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(topMiniInfo.name || 'U')}&background=random`}
                      className="w-7 h-7 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0 transition-transform group-hover/top:scale-110"
                      alt=""
                    />
                    <div className="flex flex-col min-w-0">
                      <span className="text-xs font-black text-slate-800 dark:text-white truncate max-w-[130px] md:max-w-[200px] group-hover/top:text-blue-600 dark:group-hover/top:text-blue-400 transition-colors">
                        {topMiniInfo.name}
                      </span>
                      {isSentView && (
                        <span className="text-[9px] font-bold text-blue-600 dark:text-blue-400 truncate max-w-[130px] md:max-w-[200px]">
                          {titleOrJob}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Prev / Next Controls */}
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => scrollToApp(selectedAppIndex - 1)}
                  disabled={selectedAppIndex <= 0}
                  className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-30 disabled:pointer-events-none transition-all active:scale-95 border border-slate-200 dark:border-slate-700"
                  title="الطلب السابق"
                >
                  <ChevronUp size={16} />
                </button>
                <span className="sm:hidden text-[10px] font-black text-slate-400 px-1">
                  {selectedAppIndex + 1}/{filteredApps.length}
                </span>
                <button
                  onClick={() => scrollToApp(selectedAppIndex + 1)}
                  disabled={selectedAppIndex >= filteredApps.length - 1}
                  className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-30 disabled:pointer-events-none transition-all active:scale-95 border border-slate-200 dark:border-slate-700"
                  title="الطلب التالي"
                >
                  <ChevronDown size={16} />
                </button>
              </div>
            </div>

            {/* ── Desktop Floating Side Navigation ── */}
            <div className="fixed left-6 top-1/2 -translate-y-1/2 z-[310] hidden lg:flex flex-col gap-2 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl p-2 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl">
              <button
                onClick={() => scrollToApp(selectedAppIndex - 1)}
                disabled={selectedAppIndex <= 0}
                className="p-2.5 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-blue-900/30 hover:text-blue-600 disabled:opacity-20 disabled:pointer-events-none transition-all"
                title="الطلب السابق (أعلى)"
              >
                <ChevronUp size={20} />
              </button>
              <div className="text-[10px] font-black text-center text-blue-600 dark:text-blue-400 py-1 border-y border-slate-100 dark:border-slate-800">
                {selectedAppIndex + 1}/{filteredApps.length}
              </div>
              <button
                onClick={() => scrollToApp(selectedAppIndex + 1)}
                disabled={selectedAppIndex >= filteredApps.length - 1}
                className="p-2.5 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-blue-900/30 hover:text-blue-600 disabled:opacity-20 disabled:pointer-events-none transition-all"
                title="الطلب التالي (أسفل)"
              >
                <ChevronDown size={20} />
              </button>
            </div>

            {/* ── Single Isolated Scroll Container for Applicant Details ── */}
            <div
              ref={detailContainerRef}
              className="flex-1 overflow-y-auto no-scrollbar overscroll-contain bg-slate-100 dark:bg-slate-950 flex flex-col"
              style={{
                overscrollBehaviorY: 'contain',
                touchAction: 'pan-y',
                WebkitOverflowScrolling: 'touch' as any,
              }}
            >
              {(() => {
                if (selectedAppIndex === null) return null;
                const app = filteredApps[selectedAppIndex];
                if (!app) return null;
                const index = selectedAppIndex;
                const resolved = resolveApplicant(app);
                // 🏢 عند isSentView (باحث عن عمل يعرض طلباته) → headerInfo = بيانات صاحب العمل، بينما حقول التفاصيل أدناه = بيانات الباحث المرسلة للمراجعة والتعديل
                // 👤 عند !isSentView (صاحب العمل يعرض الطلبات الواردة) → headerInfo وبيانات التواصل = بيانات المتقدم
                const headerInfo = isSentView ? resolveEmployer(app) : resolved;
                const statusBadge = isApproved(app.status)
                  ? { label: isSentView ? 'تم قبول طلبك 🎉' : 'مقبول', cls: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-600 dark:text-emerald-400' }
                  : isRejected(app.status)
                    ? { label: isSentView ? 'تم الاعتذار 😔' : 'مرفوض', cls: 'bg-red-500/15 border-red-500/30 text-red-600 dark:text-red-400' }
                    : { label: isSentView ? 'قيد الانتظار ⏳' : 'قيد المراجعة', cls: 'bg-amber-500/15 border-amber-500/30 text-amber-600 dark:text-amber-400' };

                return (
                  <motion.div
                    key={app.id || index}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.15 }}
                    className="w-full flex-1 flex flex-col justify-between"
                  >
                    {/* Inner Scrollable Content with comfortable bottom padding */}
                    <div
                      className="p-4 md:p-8 space-y-6 max-w-4xl w-full mx-auto"
                      style={{ paddingBottom: 'max(calc(env(safe-area-inset-bottom, 0px) + 140px), 160px)' }}
                    >

                      {/* 👤 Hero Applicant Header Card */}
                      <div className="bg-gradient-to-r from-[#0a66c2] via-[#0052a3] to-[#003d7a] rounded-[2.5rem] p-6 md:p-8 text-white shadow-xl shadow-blue-500/10 relative overflow-hidden">
                        <div className="absolute top-0 right-0 w-48 h-48 bg-white/5 rounded-full -translate-y-24 translate-x-24" />
                        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5 relative z-10">
                          <div className="flex items-center gap-4">
                            <div 
                              onClick={() => openUserProfile(isSentView ? headerInfo.id : (resolved.id || app.applicant_id), headerInfo, app.id)}
                              className="relative group cursor-pointer"
                              title="عرض الملف الشخصي"
                            >
                              <img
                                src={headerInfo.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(headerInfo.name || 'U')}&background=random`}
                                className="w-16 h-16 sm:w-20 sm:h-20 rounded-3xl object-cover border-4 border-white/30 shadow-2xl transition-transform group-hover:scale-105 active:scale-95"
                                referrerPolicy="no-referrer"
                                alt=""
                              />
                              <div className={`absolute -bottom-1 -right-1 w-6 h-6 rounded-full border-2 border-white flex items-center justify-center text-white ${isApproved(app.status) ? 'bg-emerald-500' : isRejected(app.status) ? 'bg-red-500' : 'bg-amber-500'
                                }`}>
                                {isApproved(app.status) ? <CheckCircle size={12} /> : isRejected(app.status) ? <XCircle size={12} /> : <Clock size={12} />}
                              </div>
                            </div>
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 
                                  onClick={() => openUserProfile(isSentView ? headerInfo.id : (resolved.id || app.applicant_id), headerInfo, app.id)}
                                  className="text-xl sm:text-2xl font-black text-white hover:underline cursor-pointer"
                                  title="عرض الملف الشخصي"
                                >
                                  {headerInfo.name}
                                </h3>
                                <span className={`px-3 py-1 rounded-full text-[10px] font-black border bg-white/20 text-white border-white/30`}>
                                  {statusBadge.label}
                                </span>
                              </div>
                              {/* isSentView: عرض اسم الشركة + مسمى الوظيفة | !isSentView: عرض مسمى المتقدم + الوظيفة */}
                              {isSentView ? (
                                <>
                                  {(headerInfo as any).companyName && (headerInfo as any).companyName !== headerInfo.name && (
                                    <p className="text-xs sm:text-sm font-bold text-blue-100/80 flex items-center gap-1.5 mt-0.5">
                                      <Briefcase size={13} className="text-blue-200" />
                                      {(headerInfo as any).companyName}
                                    </p>
                                  )}
                                  <p className="text-xs sm:text-sm font-bold text-blue-100/80 flex items-center gap-1.5 mt-1">
                                    <Briefcase size={14} className="text-blue-200" />
                                    {app.job?.title || app.jobs?.title || (app as any).jobTitle || 'وظيفة مهنية'}
                                  </p>
                                </>
                              ) : (
                                <p className="text-xs sm:text-sm font-bold text-blue-100/80 flex items-center gap-1.5 mt-1">
                                  <Briefcase size={14} className="text-blue-200" />
                                  {app.job?.title || app.jobs?.title || (app as any).jobTitle}
                                </p>
                              )}
                              <span className="text-[10px] text-blue-200/60 font-bold block mt-1">
                                تاريخ التقديم: {new Date(app.created_at).toLocaleDateString('ar-EG')}
                              </span>
                            </div>
                          </div>

                          {/* Quick Rating on Hero (صاحب العمل فقط) */}
                          {!isSentView && (
                            <div className="flex items-center gap-1 bg-white/10 backdrop-blur-md px-3 py-2 rounded-2xl border border-white/15">
                              {[1, 2, 3, 4, 5].map(star => (
                                <button
                                  key={star}
                                  onClick={(e) => { e.stopPropagation(); setRating(app.id, star); }}
                                  className="p-0.5 transition-transform hover:scale-125 active:scale-95"
                                >
                                  <Star
                                    size={15}
                                    className={star <= (ratings[app.id] || 0) ? 'text-amber-300 fill-amber-300' : 'text-white/30'}
                                  />
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Top Hero Return Button */}
                        <div className="mt-4 pt-3 border-t border-white/15 flex items-center justify-between gap-3 flex-wrap relative z-10">
                          <button
                            onClick={() => handleReturnToApplicant(index)}
                            className="flex items-center gap-2 px-4 py-2 bg-white/20 hover:bg-white/30 text-white rounded-2xl text-xs font-black backdrop-blur-md border border-white/30 transition-all active:scale-95 shadow-sm"
                          >
                            <ArrowRight size={16} />
                            <span>الرجوع لصفحة الطلبات</span>
                          </button>
                          <span className="text-[10px] text-blue-200/80 font-bold">
                            طلب {index + 1} من {filteredApps.length}
                          </span>
                        </div>
                      </div>

                      {/* 📞 Applicant Submitted Contact & Profile Info (Shows YOUR submitted data in isSentView for inspection & edit) */}
                      <section className="space-y-3">
                        <div className="flex items-center justify-between gap-2 px-1">
                          <h4 className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest flex items-center gap-2">
                            <User size={14} className="text-blue-600 dark:text-blue-400" />
                            {isSentView ? 'بياناتك المرسلة في الطلب (للمراجعة والتعديل)' : 'بيانات الاتصال والتواصل المباشر'}
                          </h4>
                          {isSentView && isApplicationOwner(app) && (
                            <button
                              type="button"
                              onClick={() => openEditModal(app)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 hover:bg-blue-600 hover:text-white text-[10px] font-black border border-blue-200/60 dark:border-blue-800/40 transition-all cursor-pointer"
                            >
                              <Edit2 size={11} />
                              <span>تعديل البيانات</span>
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 flex items-center gap-3 shadow-sm">
                            <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 shadow-sm"><User size={18} /></div>
                            <div className="min-w-0 flex-1">
                              <span className="block text-[9px] font-black text-slate-400 uppercase tracking-widest">الاسم الكامل</span>
                              <span className="text-sm font-black text-slate-800 dark:text-white truncate block">{resolved.name || 'غير محدد'}</span>
                            </div>
                          </div>

                          <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3 shadow-sm">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 shadow-sm"><Phone size={18} /></div>
                              <div className="min-w-0">
                                <span className="block text-[9px] font-black text-slate-400 uppercase tracking-widest">رقم الهاتف</span>
                                <span className="text-sm font-black text-slate-800 dark:text-white truncate block" dir="ltr">{resolved.phone || 'غير متوفر'}</span>
                              </div>
                            </div>
                            {!isSentView && resolved.phone && (
                              <div className="flex gap-1.5 shrink-0">
                                <a
                                  href={telUrl(resolved.phone)}
                                  className="p-2 bg-emerald-50 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500 hover:text-white rounded-xl transition-all shadow-sm"
                                  title="اتصال هاتفي"
                                >
                                  <Phone size={14} />
                                </a>
                                <a
                                  href={whatsappUrl(resolved.phone)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="p-2 bg-green-50 dark:bg-green-900/40 text-green-600 dark:text-green-400 hover:bg-[#25D366] hover:text-white rounded-xl transition-all shadow-sm"
                                  title="مراسلة واتساب"
                                >
                                  <MessageCircle size={14} />
                                </a>
                              </div>
                            )}
                          </div>

                          <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3 shadow-sm">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 shadow-sm"><Mail size={18} /></div>
                              <div className="min-w-0">
                                <span className="block text-[9px] font-black text-slate-400 uppercase tracking-widest">البريد الإلكتروني</span>
                                <span className="text-xs font-bold text-slate-700 dark:text-slate-200 truncate block">{resolved.email || 'غير متوفر'}</span>
                              </div>
                            </div>
                            {!isSentView && resolved.email && (
                              <a
                                href={`mailto:${resolved.email}`}
                                className="p-2 bg-amber-50 dark:bg-amber-900/40 text-amber-600 dark:text-amber-400 hover:bg-amber-500 hover:text-white rounded-xl transition-all shadow-sm shrink-0"
                                title="إرسال بريد"
                              >
                                <Mail size={14} />
                              </a>
                            )}
                          </div>

                          <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 flex items-center gap-3 shadow-sm">
                            <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0 shadow-sm"><MapPin size={18} /></div>
                            <div className="min-w-0 flex-1">
                              <span className="block text-[9px] font-black text-slate-400 uppercase tracking-widest">الموقع السكني</span>
                              <span className="text-xs font-bold text-slate-700 dark:text-slate-200 truncate block">{resolved.location || 'غير محدد'}</span>
                            </div>
                          </div>

                          {resolved.title && (
                            <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 flex items-center gap-3 shadow-sm sm:col-span-2">
                              <div className="w-10 h-10 rounded-xl bg-purple-50 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0 shadow-sm"><Briefcase size={18} /></div>
                              <div className="min-w-0 flex-1">
                                <span className="block text-[9px] font-black text-slate-400 uppercase tracking-widest">المسمى الوظيفي</span>
                                <span className="text-xs font-bold text-slate-700 dark:text-slate-200 truncate block">{resolved.title}</span>
                              </div>
                            </div>
                          )}
                        </div>
                      </section>

                      {/* 📝 Cover Letter */}
                      {(() => {
                        const cleanCoverLetterText = decodeAppMetaFromCoverLetter(app.cover_letter).coverLetter;
                        if (!cleanCoverLetterText) return null;
                        return (
                          <section className="space-y-3 min-w-0 max-w-full">
                            <h4 className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest flex items-center gap-2 px-1">
                              <MessageSquare size={14} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
                              <span>رسالة التقديم المرفقة</span>
                            </h4>
                            <div className="p-4 sm:p-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden max-w-full min-w-0">
                              <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed font-medium whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                                {cleanCoverLetterText}
                              </p>
                            </div>
                          </section>
                        );
                      })()}

                      {/* 🏆 Experience, Education & Skills */}
                      <section className="space-y-3">
                        <h4 className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest flex items-center gap-2 px-1">
                          <Sparkles size={14} className="text-amber-500" />
                          نبذة الخبرة والمؤهلات والمهارات
                        </h4>
                        <div className="p-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4">
                          <div>
                            <span className="block text-[9px] font-black text-amber-600 dark:text-amber-400 uppercase tracking-widest mb-2 flex items-center gap-2">
                              <Clock size={11} /> خلاصة الخبرة العملية
                            </span>
                            <p className="text-sm font-medium text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                              {resolved.experience || 'لا توجد نبذة خبرة مسجلة.'}
                            </p>
                          </div>
                          {resolved.education && (
                            <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                              <span className="block text-[9px] font-black text-blue-600 dark:text-blue-400 uppercase tracking-widest mb-1.5 flex items-center gap-2">
                                <FileText size={11} /> المؤهل العلمي
                              </span>
                              <p className="text-sm font-medium text-slate-700 dark:text-slate-200 leading-relaxed">
                                {resolved.education}
                              </p>
                            </div>
                          )}
                          {resolved.languages && resolved.languages.length > 0 && (
                            <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                              <span className="block text-[9px] font-black text-emerald-600 dark:text-emerald-400 uppercase tracking-widest mb-1.5 flex items-center gap-2">
                                <Globe size={11} /> اللغات
                              </span>
                              <div className="flex flex-wrap gap-1.5">
                                {resolved.languages.map((lang: string, i: number) => (
                                  <span key={i} className="px-2.5 py-1 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/40 rounded-lg text-[10px] font-black">
                                    {lang}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                        {resolved.skills && (Array.isArray(resolved.skills) ? resolved.skills.length > 0 : Boolean(resolved.skills)) && (
                          <div className="flex flex-wrap gap-2 px-1">
                            {(Array.isArray(resolved.skills)
                              ? resolved.skills
                              : typeof resolved.skills === 'string'
                                ? resolved.skills.split(/[,،]/)
                                : []
                            ).filter((s: any) => String(s).trim()).map((s: any, i: number) => (
                              <span key={i} className="px-3 py-1.5 bg-slate-900 dark:bg-white text-white dark:text-slate-900 rounded-xl text-[10px] font-black shadow-md">{String(s).trim()}</span>
                            ))}
                          </div>
                        )}
                      </section>

                      {/* 🏢 Detailed Work History (Shown to both Employer & Seeker from all profile/application sources) */}
                      {Array.isArray(resolved.workHistory) && resolved.workHistory.length > 0 && (
                        <section className="space-y-3">
                          <h4 className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest flex items-center gap-2 px-1">
                            <Briefcase size={14} className="text-emerald-600 dark:text-emerald-400" />
                            سجل الخبرات العملية التفصيلي ({resolved.workHistory.length})
                          </h4>
                          <div className="space-y-3">
                            {resolved.workHistory.map((work: any, idx: number) => (
                              <div key={idx} className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200/80 dark:border-slate-800 shadow-sm relative overflow-hidden">
                                <div className="absolute top-0 right-0 w-1 h-full bg-blue-500" />
                                <div className="flex items-start gap-3 mb-3 pr-3">
                                  <span className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center text-[11px] font-black shrink-0">{idx + 1}</span>
                                  <div className="min-w-0">
                                    <h5 className="text-sm font-black text-slate-800 dark:text-white">{work?.company || work?.companyName || 'جهة عمل'}</h5>
                                    <p className="text-xs font-bold text-blue-600 dark:text-blue-400">{work?.role || work?.title || 'مسمى وظيفي'}</p>
                                  </div>
                                </div>
                                {work?.tasks && (
                                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed bg-slate-50 dark:bg-slate-800 p-3 rounded-xl pr-3 whitespace-pre-wrap">{work.tasks}</p>
                                )}
                                <div className="flex flex-wrap gap-3 mt-3 pr-3">
                                  {work?.period && <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold">📅 {work.period}</span>}
                                  {work?.hours && work.hours !== work?.period && <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold">⏰ {work.hours}</span>}
                                  {work?.salary && <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold">💰 {work.salary}</span>}
                                  {work?.skills && <span className="text-[10px] text-blue-600 dark:text-blue-400 font-bold">⚡ {work.skills}</span>}
                                </div>
                              </div>
                            ))}
                          </div>
                        </section>
                      )}

                      {/* 📎 CV Options: Direct Native Zero-Freeze Viewer & Download (100% No Freezing) */}
                      {(() => {
                        const cvTargetUrl = app.cv_url || app.applicant_data?.cvUrl || (app.applicant_data as any)?.cv_url || resolved.cvUrl;
                        const openPlatformCV = () => {
                          const applicantUserId = app.applicant_id || resolved.id || (app.applicant_data as any)?.user_id;
                          setPreviewApplicantCV({
                            user: {
                              ...resolved,
                              id: applicantUserId,
                            },
                            applicantData: {
                              ...(app.applicant_data || {}),
                              userId: applicantUserId,
                              applicant_id: applicantUserId,
                              name: resolved.name,
                              avatar: resolved.avatar,
                              title: resolved.title,
                              industry: resolved.industry,
                              location: resolved.location,
                              phone: resolved.phone,
                              email: resolved.email,
                              bio: resolved.bio,
                              experience: (app as any).experience ?? (resolved as any).experience,
                              education: (app as any).education ?? (resolved as any).education,
                              skills: (app as any).skills ?? (resolved as any).skills,
                              prevWorks: (app.applicant_data as any)?.prevWorks ?? (resolved as any).prevWorks ?? [],
                            },
                            coverLetter: app.cover_letter,
                          });
                        };

                        if (!cvTargetUrl) {
                          return (
                            <div className="p-4 bg-slate-100 dark:bg-slate-850 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 text-right">
                              <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-xl bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                                  <FileText size={18} />
                                </div>
                                <div>
                                  <span className="text-xs font-black text-slate-700 dark:text-slate-300 block">السيرة الذاتية للمتقدم</span>
                                  <span className="text-[10px] text-slate-400 font-bold block">منشأة تلقائياً بواسطة المنصة</span>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={openPlatformCV}
                                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-[#0a66c2] text-white text-xs font-black flex items-center gap-2 shadow-sm hover:scale-[1.02] active:scale-[0.98] transition-all cursor-pointer"
                              >
                                <Eye size={14} />
                                <span>معاينة السيرة الذاتية ↗</span>
                              </button>
                            </div>
                          );
                        }
                        return (
                          <div className="space-y-2.5">
                            <h4 className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest flex items-center gap-2 px-1">
                              <FileText size={14} className="text-blue-600 dark:text-blue-400" />
                              ملف السيرة الذاتية (CV) للمتقدم
                            </h4>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              {/* Option 1: Preview Platform-Generated CV */}
                              <button
                                type="button"
                                onClick={openPlatformCV}
                                className="flex items-center justify-between p-4 bg-gradient-to-r from-blue-600 to-[#0a66c2] hover:from-blue-700 hover:to-[#08529c] rounded-2xl text-white shadow-lg hover:scale-[1.01] active:scale-[0.99] transition-all group text-right cursor-pointer"
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center border border-white/30 shrink-0">
                                    <FileText size={18} />
                                  </div>
                                  <div className="min-w-0">
                                    <span className="text-xs font-black block truncate">معاينة السيرة الذاتية</span>
                                    <span className="text-[9px] text-blue-100 font-bold block">السيرة المنشأة عبر المنصة ↗</span>
                                  </div>
                                </div>
                                <div className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/20 text-white text-[11px] font-black group-hover:bg-white/30 transition-colors shrink-0">
                                  <Eye size={13} />
                                  <span>معاينة</span>
                                </div>
                              </button>

                              {/* Option 2: Direct Download / Open Attached File (Admin Only) */}
                              {isAdmin && (
                                <button
                                  type="button"
                                  onClick={() => handleDownloadApplicantCV(cvTargetUrl, resolved.name)}
                                  className="flex items-center justify-between p-4 bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 rounded-2xl text-white shadow-lg hover:scale-[1.01] active:scale-[0.99] transition-all group text-right cursor-pointer"
                                >
                                  <div className="flex items-center gap-3 min-w-0">
                                    <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center border border-white/30 shrink-0">
                                      <Download size={18} />
                                    </div>
                                    <div className="min-w-0">
                                      <span className="text-xs font-black block truncate">تنزيل الملف المرفق</span>
                                      <span className="text-[9px] text-emerald-100 font-bold block">تحميل مباشر للملف الأصلي (للأدمن) ⬇</span>
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/20 text-white text-[11px] font-black group-hover:bg-white/30 transition-colors shrink-0">
                                    <Download size={13} />
                                    <span>تنزيل</span>
                                  </div>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })()}

                      {/* ⚡ Decision & Action Controls Section (مخصص ومفصول تماماً بين صاحب العمل والباحث) */}
                      {!isSentView ? (
                        <section className="pt-4 space-y-4">
                          <div className="flex items-center justify-between px-1">
                            <div className="flex items-center gap-2">
                              <div className="w-2.5 h-2.5 rounded-full bg-blue-500 animate-pulse" />
                              <h4 className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">
                                إجراءات واتخاذ القرار على الطلب
                              </h4>
                            </div>
                            {index < filteredApps.length - 1 && (
                              <span className="text-[10px] text-blue-600 dark:text-blue-400 font-bold flex items-center gap-1">
                                طلب {index + 1} من {filteredApps.length}
                              </span>
                            )}
                          </div>

                          <div className="bg-white dark:bg-slate-900 rounded-[2.5rem] p-5 md:p-6 border border-slate-200/80 dark:border-slate-800 shadow-xl space-y-3.5">
                            {/* Primary Action Buttons */}
                            <div className="flex flex-wrap gap-2.5">
                              {app.status !== 'approved' && (
                                <button
                                  onClick={() => {
                                    const compName = appUser?.name 
  ? (appUser?.companyName && appUser.companyName !== appUser.name ? `${appUser.name} (${appUser.companyName})` : appUser.name)
  : (appUser?.companyName || (app as any).company || (app as any).job?.company || (app as any).jobs?.company || 'مستخدم المنصة');
                                    handleApplicationAction(app.id, app.job?.title || app.jobs?.title || app.jobTitle || 'وظيفة', 'approved', {
                                      applicantId: app.applicant_id || (app as any).applicantId,
                                      companyName: compName,
                                      employerName: compName,
                                    });
                                  }}
                                  className="flex-1 min-w-[130px] py-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl text-xs font-black transition-all flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/25 active:scale-95 cursor-pointer"
                                >
                                  <CheckCircle size={16} /> قبول الطلب
                                </button>
                              )}

                              {app.status !== 'rejected' && (
                                <>
                                  {canUseMessaging && (
                                    <button
                                      onClick={() => {
                                        const applicantId = app.applicant_id;
                                        if (applicantId) {
                                          const targetUser = allUsers.find(u => u.id === applicantId);
                                          if (targetUser) {
                                            setSelectedChat(targetUser);
                                            setActiveTab('messages');
                                            setSelectedAppIndex(null);
                                          } else {
                                            addToast('لم يتم العثور على حساب المتقدم', 'error');
                                          }
                                        }
                                      }}
                                      className="flex-1 min-w-[130px] py-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl text-xs font-black transition-all flex items-center justify-center gap-2 shadow-lg shadow-indigo-500/25 active:scale-95 cursor-pointer"
                                    >
                                      <MessageSquare size={16} /> دردشة فورية
                                    </button>
                                  )}
                                  {!canUseMessaging && hasAnyContactChannel({ phone: app.applicant_data?.phone, email: app.applicant_data?.email }) && (
                                    <button
                                      onClick={() => openContactMenu({ phone: app.applicant_data?.phone, email: app.applicant_data?.email, name: app.applicant_data?.name, cvUrl: app.cv_url || (app.applicant_data as any)?.cvUrl })}
                                      title="تواصل"
                                      className="flex-1 min-w-[130px] py-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl text-xs font-black transition-all flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/25 active:scale-95 cursor-pointer"
                                    >
                                      <Phone size={15} />
                                      <span>تواصل</span>
                                    </button>
                                  )}
                                </>
                              )}

                              {app.status !== 'rejected' && (
                                <button
                                  onClick={() => {
                                    const compName = appUser?.name 
  ? (appUser?.companyName && appUser.companyName !== appUser.name ? `${appUser.name} (${appUser.companyName})` : appUser.name)
  : (appUser?.companyName || (app as any).company || (app as any).job?.company || (app as any).jobs?.company || 'مستخدم المنصة');
                                    handleApplicationAction(app.id, app.job?.title || app.jobs?.title || app.jobTitle || 'وظيفة', 'rejected', {
                                      applicantId: app.applicant_id || (app as any).applicantId,
                                      companyName: compName,
                                      employerName: compName,
                                    });
                                  }}
                                  className="flex-1 min-w-[130px] py-4 bg-red-500 hover:bg-red-600 text-white rounded-2xl text-xs font-black transition-all flex items-center justify-center gap-2 shadow-lg shadow-red-500/25 active:scale-95 cursor-pointer"
                                >
                                  <XCircle size={16} /> رفض الطلب
                                </button>
                              )}
                            </div>

                            {/* Secondary Actions (حذف الطلب & إعادة للمراجعة) */}
                            <div className="flex gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                              {app.status !== 'pending' && (
                                <button
                                  onClick={() => {
                                    const compName = appUser?.name 
  ? (appUser?.companyName && appUser.companyName !== appUser.name ? `${appUser.name} (${appUser.companyName})` : appUser.name)
  : (appUser?.companyName || (app as any).company || (app as any).job?.company || (app as any).jobs?.company || 'مستخدم المنصة');
                                    handleApplicationAction(app.id, app.job?.title || app.jobs?.title || app.jobTitle || 'وظيفة', 'pending', {
                                      applicantId: app.applicant_id || (app as any).applicantId,
                                      companyName: compName,
                                      employerName: compName,
                                    });
                                  }}
                                  className="flex-1 py-3.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-2xl text-[11px] font-black transition-all flex items-center justify-center gap-1.5 active:scale-95 cursor-pointer"
                                >
                                  <RotateCcw size={14} /> إعادة لقيد المراجعة
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setAppsToDeleteIds([app.id]);
                                }}
                                className="flex-1 py-3.5 bg-red-50 dark:bg-red-900/20 hover:bg-red-500 hover:text-white text-red-600 dark:text-red-400 border border-red-200 dark:border-red-800/40 rounded-2xl text-[11px] font-black transition-all flex items-center justify-center gap-1.5 shadow-sm active:scale-95 cursor-pointer"
                              >
                                <Trash2 size={14} /> حذف الطلب نهائياً
                              </button>
                            </div>
                          </div>

                          {/* Transition Button to Next Request */}
                          {index < filteredApps.length - 1 && (
                            <div className="pt-2 text-center">
                              <button
                                onClick={() => scrollToApp(index + 1)}
                                className="inline-flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-2xl text-xs font-black shadow-lg shadow-blue-500/25 active:scale-95 transition-all"
                              >
                                <span>الانتقال إلى الطلب التالي ({filteredApps[index + 1]?.applicant_data?.name?.split(' ')[0] || 'المتقدم التالي'})</span>
                                <ChevronDown size={16} />
                              </button>
                            </div>
                          )}
                        </section>
                      ) : (
                        /* ── Seeker Sent Application Status & Action Panel ── */
                        <section className="pt-4 space-y-4">
                          <div className="flex items-center gap-2 px-1">
                            <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                            <h4 className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">
                              حالة وإجراءات طلبي المرسل
                            </h4>
                          </div>

                          <div className="bg-white dark:bg-slate-900 rounded-[2.5rem] p-5 md:p-6 border border-slate-200/80 dark:border-slate-800 shadow-xl space-y-4">
                            {/* Status Card Banner */}
                            {isApproved(app.status) && (
                              <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/50 flex items-center gap-3">
                                <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-md">
                                  <CheckCircle size={20} />
                                </div>
                                <div className="min-w-0">
                                  <h4 className="text-xs font-black text-emerald-800 dark:text-emerald-300">
                                    تهانينا! تم قبول طلبك من قبل صاحب العمل 🎉
                                  </h4>
                                  <p className="text-[10px] text-emerald-700/80 dark:text-emerald-400 font-bold mt-0.5">
                                    يمكنك الآن بدء التواصل المباشر مع الشركة لمتابعة إجراءات المقابلة والتوظيف.
                                  </p>
                                </div>
                              </div>
                            )}

                            {isRejected(app.status) && (
                              <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/50 flex items-center gap-3">
                                <div className="w-10 h-10 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0 shadow-md">
                                  <XCircle size={20} />
                                </div>
                                <div className="min-w-0">
                                  <h4 className="text-xs font-black text-rose-800 dark:text-rose-300">
                                    تم الاعتذار عن قبول الطلب في الوقت الحالي ℹ️
                                  </h4>
                                  <p className="text-[10px] text-rose-700/80 dark:text-rose-400 font-bold mt-0.5">
                                    نتمنى لك التوفيق في فرص وظيفية أخرى قريباً عبر منصة ProLink.
                                  </p>
                                </div>
                              </div>
                            )}

                            {isPending(app.status) && (
                              <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/50 flex items-center gap-3">
                                <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-md">
                                  <Clock size={20} />
                                </div>
                                <div className="min-w-0">
                                  <h4 className="text-xs font-black text-amber-800 dark:text-amber-300">
                                    طلبك قيد المراجعة والتدقيق لدى الشركة المعلنة ⏳
                                  </h4>
                                  <p className="text-[10px] text-amber-700/80 dark:text-amber-400 font-bold mt-0.5">
                                    سيصلك إشعار فوري هنا فور قيام صاحب العمل بمراجعة واتخاذ قرار على طلبك.
                                  </p>
                                </div>
                              </div>
                            )}

                            {/* Seeker Action Buttons */}
                            <div className="flex flex-wrap gap-2.5 pt-1">
                              {/* Contact Employer (Only if approved) */}
                              {app.status === 'approved' && (() => {
                                const targetEmployer = allUsers.find(u => u.id === (app as any).employer_id || u.id === (app as any).employerId);
                                if (canUseMessaging && targetEmployer) {
                                  return (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedChat(targetEmployer);
                                        setActiveTab('messages');
                                        setSelectedAppIndex(null);
                                      }}
                                      className="flex-1 min-w-[140px] py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl text-xs font-black transition-all flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/25 active:scale-95 cursor-pointer"
                                    >
                                      <MessageSquare size={16} /> مراسلة الشركة المعلنة
                                    </button>
                                  );
                                }
                                if (targetEmployer && hasAnyContactChannel({ phone: targetEmployer.phone, email: targetEmployer.email, website: (targetEmployer as any)?.website })) {
                                  return (
                                    <button
                                      type="button"
                                      onClick={() => openContactMenu({ phone: targetEmployer.phone, email: targetEmployer.email, name: targetEmployer.name, website: (targetEmployer as any)?.website })}
                                      className="flex-1 min-w-[140px] py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl text-xs font-black transition-all flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/25 active:scale-95 cursor-pointer"
                                    >
                                      <Phone size={16} /> تواصل مع الشركة
                                    </button>
                                  );
                                }
                                return null;
                              })()}

                              {/* Edit My Application Button (Owner Only) */}
                              {isApplicationOwner(app) && (
                                <button
                                  type="button"
                                  onClick={() => openEditModal(app)}
                                  className="flex-1 min-w-[130px] py-3.5 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl text-xs font-black transition-all flex items-center justify-center gap-2 shadow-lg shadow-blue-500/25 active:scale-95 cursor-pointer"
                                >
                                  <Edit2 size={15} /> تعديل بيانات طلبي
                                </button>
                              )}

                              {/* Withdraw / Delete My Application */}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setAppsToDeleteIds([app.id]);
                                }}
                                className="py-3.5 px-4 bg-red-50 dark:bg-red-950/30 hover:bg-red-600 hover:text-white text-red-600 dark:text-red-400 border border-red-200 dark:border-red-800/40 rounded-2xl text-xs font-black transition-all flex items-center justify-center gap-1.5 active:scale-95 cursor-pointer"
                                title="سحب الطلب نهائياً"
                              >
                                <Trash2 size={15} /> سحب الطلب
                              </button>
                            </div>
                          </div>
                        </section>
                      )}
                    </div>
                  </motion.div>
                );
              })()}
            </div>
          </motion.div>
        )}
      </AnimatePresence>,
      document.body
      )}

      <EmployeeOnboardingModal
        show={showOnboarding}
        app={selectedApp}
        employerId={appUser?.id || ''}
        addToast={addToast}
        onClose={() => { setShowOnboarding(false); }}
      />

      <GeneratedCVModal
        isOpen={Boolean(previewApplicantCV)}
        onClose={() => setPreviewApplicantCV(null)}
        user={previewApplicantCV?.user}
        applicantData={previewApplicantCV?.applicantData}
        coverLetter={previewApplicantCV?.coverLetter}
      />

      {/* ── Edit Application Modal for Job Seeker (Opens exact same full application form) ── */}
      <AnimatePresence>
        {editingApp && appUser && (
          <ApplyJobModal
            applyingJob={{
              id: editingApp.job_id || editingApp.jobs?.id || editingApp.job?.id || 'job-edit',
              title: editingApp.jobTitle || editingApp.jobs?.title || editingApp.job?.title || 'فرصة عمل',
              company: editingApp.company || editingApp.jobs?.company || editingApp.job?.company || 'الشركة المعلنة',
              employer_id: editingApp.employer_id || editingApp.jobs?.user_id || editingApp.jobs?.employer_id,
              location: editingApp.jobs?.location || 'العراق',
              salary: editingApp.jobs?.salary || '',
              jobType: editingApp.jobs?.jobType || 'دوام كامل',
              image_url: editingApp.jobs?.image_url || null,
            } as any}
            appUser={appUser}
            allUsers={allUsers}
            applySuccess={false}
            setApplySuccess={() => {}}
            setApplyingJob={(j) => { if (!j) closeEditModal(); }}
            cvCoverLetter={editCoverLetter}
            setCvCoverLetter={setEditCoverLetter}
            cvFileObj={editCvFileObj}
            setCvFileObj={setEditCvFileObj}
            cvExperience={editExperience}
            setCvExperience={setEditExperience}
            cvEducation={editEducation}
            setCvEducation={setEditEducation}
            isApplying={isSavingEdit}
            setIsApplying={setIsSavingEdit}
            isUploadingCv={isUploadingEditCv}
            setIsUploadingCv={setIsUploadingEditCv}
            addToast={addToast}
            editingApplication={editingApp}
            onEditSaved={(updatedApp?: any) => {
              if (updatedApp && editingApp?.id) {
                setEditedAppsMap(prev => ({ ...prev, [editingApp.id]: updatedApp }));
              }
              closeEditModal();
            }}
          />
        )}
      </AnimatePresence>

      {/* ── Custom Withdraw / Delete Application Confirmation Modal (Single & Bulk) ── */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {appsToDeleteIds && appsToDeleteIds.length > 0 && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[500] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-6"
              onClick={() => setAppsToDeleteIds(null)}
            >
              <motion.div
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.9, opacity: 0 }}
                onClick={(e) => e.stopPropagation()}
                className="bg-white dark:bg-slate-900 rounded-3xl p-6 max-w-sm w-full text-center shadow-2xl space-y-4 border border-slate-100 dark:border-slate-800"
              >
                <div className="w-14 h-14 bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 rounded-2xl flex items-center justify-center mx-auto shadow-inner">
                  <Trash2 size={26} />
                </div>

                <div>
                  <h3 className="font-black text-lg text-slate-900 dark:text-white">
                    {isSentView
                      ? 'تأكيد سحب الطلب'
                      : appsToDeleteIds.length > 1
                        ? `تأكيد حذف ${appsToDeleteIds.length} طلبات`
                        : 'تأكيد حذف الطلب'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed font-bold">
                    {isSentView
                      ? 'هل أنت متأكد من رغبتك في سحب هذا الطلب؟ لا يمكن التراجع عن هذا الإجراء.'
                      : appsToDeleteIds.length > 1
                        ? `هل أنت متأكد من رغبتك في حذف الطلبات المحددة (${appsToDeleteIds.length}) نهائياً؟ لا يمكن التراجع عن هذا الإجراء.`
                        : 'هل أنت متأكد من رغبتك في حذف هذا الطلب؟ لا يمكن التراجع عن هذا الإجراء.'}
                  </p>
                </div>

                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setAppsToDeleteIds(null)}
                    className="flex-1 py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 font-black text-xs transition-all active:scale-95 cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const ids = [...appsToDeleteIds];
                      setAppsToDeleteIds(null);
                      setSelectedAppIndex(null);
                      setSelectedIds(prev => {
                        const next = new Set(prev);
                        ids.forEach(id => next.delete(id));
                        return next;
                      });
                      setDeletedAppIds(prev => {
                        const next = new Set(prev);
                        ids.forEach(id => next.add(id));
                        return next;
                      });
                      await onDeleteApplication(ids.length === 1 ? ids[0] : ids);
                    }}
                    className="flex-1 py-3 rounded-2xl bg-red-600 hover:bg-red-700 text-white font-black text-xs transition-all shadow-lg shadow-red-500/25 active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 size={14} />
                    <span>
                      {isSentView
                        ? 'سحب الطلب'
                        : appsToDeleteIds.length > 1
                          ? `حذف (${appsToDeleteIds.length})`
                          : 'حذف الطلب'}
                    </span>
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}

    </div>
  );
}
