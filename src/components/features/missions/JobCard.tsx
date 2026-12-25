import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { 
  MapPin, DollarSign, Clock, ArrowLeft, Building2, 
  Send, CheckCircle, XCircle, Bookmark, Sparkles, 
  Briefcase, Shield, Edit2, Trash2, Loader2, Check, X
} from 'lucide-react';
import { Job, AppUser } from '../../../types';
import { useAppContext } from '../../../contexts/AppContext';
import { safeTimeAgo, parseDateSafe } from '../../../lib/utils/formatDate';
import { supabase } from '../../../lib/supabase';
import { jobService } from '../../../lib/services/jobService';
import { getJobCategory, cleanJobDescription, isJobActive } from '../../../lib/utils/jobCategoryUtils';

interface JobCardProps {
  job: Job;
  onClick: (job: Job) => void;
  delay?: number;
  compact?: boolean;
  matchScore?: number;
  hasApplied?: boolean;
  onQuickApply?: (job: Job) => void;
  onDismissJob?: (jobId: string) => void;
  onEditJob?: (job: Job) => void;
  onDeleteJob?: (jobId: string) => void | boolean | Promise<void | boolean>;
  onPublisherClick?: (employer: any) => void;
}

const MatchRing: React.FC<{ score: number }> = ({ score }) => {
  const radius = 14;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, score));
  const filled = (clamped / 100) * circumference;
  const color = clamped >= 70 ? '#10b981' : clamped >= 45 ? '#0a66c2' : '#f59e0b';

  return (
    <div className="inline-flex items-center gap-1.5 shrink-0" title={`نسبة التطابق ${clamped}%`}>
      <div className="relative w-9 h-9 shrink-0">
        <svg width="36" height="36" className="-rotate-90">
          <circle cx="18" cy="18" r={radius} fill="none" stroke="currentColor" strokeWidth="3" className="text-slate-200 dark:text-slate-700" />
          <circle
            cx="18" cy="18" r={radius}
            fill="none" stroke={color} strokeWidth="3"
            strokeDasharray={`${filled} ${circumference}`}
            strokeLinecap="round"
          />
        </svg>
        <span className="absolute inset-0 flex items-center justify-center text-[9px] font-black text-slate-800 dark:text-white">
          {clamped}%
        </span>
      </div>
      <span className="text-[10px] font-black" style={{ color }}>مطابق</span>
    </div>
  );
};

export const JobCard = React.memo(({ job, onClick, delay = 0, compact = false, matchScore = 0, hasApplied = false, onQuickApply, onDismissJob, onEditJob, onDeleteJob, onPublisherClick }: JobCardProps) => {
  const { allUsers, appUser, addToast, refreshData } = useAppContext();
  
  const employer = React.useMemo(() => allUsers.find(u => u.id === job.employer_id), [allUsers, job.employer_id]);
  const avatarUrl = (job as any).employer_avatar || (job as any).employerAvatar || employer?.avatar || (employer as any)?.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(job.company)}&background=0a66c2&color=fff`;
  
  // Ensure cover and avatar are NEVER the same image (prevent duplicate avatar on cover)
  let rawCover = (job as any).employer_cover || (job as any).employerCover || job.image_url || employer?.coverUrl || (employer as any)?.cover_url;
  if (rawCover && (rawCover === avatarUrl || rawCover === employer?.avatar)) {
    rawCover = (job as any).employer_cover || (job as any).employerCover || employer?.coverUrl || (employer as any)?.cover_url || null;
  }
  const coverUrl = rawCover || 'https://images.unsplash.com/photo-1557683316-973673baf926?w=800&q=80';
  const isActive = isJobActive(job);
  const postedDate = parseDateSafe(job.postedAt || (job as any).created_at);
  const isRecentJob = Boolean(postedDate && Date.now() - postedDate.getTime() <= 48 * 3600 * 1000);

  // ── Bookmark state (localStorage + cross-view sync) ──────────────
  const getSaved = () => {
    try { return JSON.parse(localStorage.getItem('prolink_saved_jobs') || '[]') as string[]; } catch { return []; }
  };
  const [isBookmarked, setIsBookmarked] = useState(() => getSaved().includes(job.id));

  useEffect(() => {
    const syncBookmark = () => setIsBookmarked(getSaved().includes(job.id));
    window.addEventListener('prolink_saved_jobs_updated', syncBookmark);
    return () => window.removeEventListener('prolink_saved_jobs_updated', syncBookmark);
  }, [job.id]);

  const toggleBookmark = (e: React.MouseEvent) => {
    e.stopPropagation();
    const saved = getSaved();
    const next = isBookmarked ? saved.filter((id: string) => id !== job.id) : [...saved, job.id];
    try {
      localStorage.setItem('prolink_saved_jobs', JSON.stringify(next));
      window.dispatchEvent(new CustomEvent('prolink_saved_jobs_updated', { detail: next }));
    } catch {}
    setIsBookmarked(!isBookmarked);
    if (addToast) addToast(!isBookmarked ? 'تم حفظ الوظيفة في قائمة المفضلة 🔖' : 'تمت إزالة الوظيفة من المحفوظات', 'info');
  };

  // Check if current user is the publisher of this job or admin
  const isPublisher = !!(
    appUser?.id && (
      (job.employer_id && appUser.id === job.employer_id) ||
      ((job as any).employerId && appUser.id === (job as any).employerId) ||
      ((job as any).authorId && appUser.id === (job as any).authorId) ||
      ((job as any).author_id && appUser.id === (job as any).author_id) ||
      (job.employer_id && appUser.id.toLowerCase() === job.employer_id.toLowerCase()) ||
      ((job as any).employerId && appUser.id.toLowerCase() === (job as any).employerId.toLowerCase()) ||
      ((job as any).authorId && appUser.id.toLowerCase() === (job as any).authorId.toLowerCase()) ||
      ((job as any).author_id && appUser.id.toLowerCase() === (job as any).author_id.toLowerCase())
    )
  );
  const isAdmin = !!((appUser as any)?.isAdmin || (appUser as any)?.role === 'admin');
  const isPublisherOrAdmin = isPublisher || isAdmin;

  // ── Inline Edit State ──────────────────────────────────────────
  const [isEditingInline, setIsEditingInline] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeletingCard, setIsDeletingCard] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const [editTitle, setEditTitle] = useState(job.title);
  const [editCompany, setEditCompany] = useState(job.company);
  const [editLocation, setEditLocation] = useState(job.location || '');
  const [editSalary, setEditSalary] = useState(job.salary || '');
  const [editDescription, setEditDescription] = useState(job.description || '');
  const [isSavingInline, setIsSavingInline] = useState(false);

  const handleInlineEditOpen = (e: React.MouseEvent) => {
    e.stopPropagation();
    setEditTitle(job.title);
    setEditCompany(job.company);
    setEditLocation(job.location || '');
    setEditSalary(job.salary || '');
    setEditDescription(job.description || '');
    setIsEditingInline(true);
  };

  const handleInlineEditSave = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!editTitle.trim()) return;
    setIsSavingInline(true);
    try {
      const updates: any = {
        title: editTitle.trim(),
        company: editCompany.trim(),
        location: editLocation.trim(),
        salary: editSalary.trim(),
        description: editDescription.trim(),
      };
      const { error } = await jobService.updateJob(job.id, appUser?.id || '', updates, !!appUser?.isAdmin);
      if (error) throw error;
      // Optimistic update
      (job as any).title = updates.title;
      (job as any).company = updates.company;
      (job as any).location = updates.location;
      (job as any).salary = updates.salary;
      (job as any).description = updates.description;
      if (addToast) addToast('تم تحديث الوظيفة بنجاح ✅');
      setIsEditingInline(false);
    } catch (err: any) {
      if (addToast) addToast('فشل التحديث: ' + err.message, 'error');
    } finally {
      setIsSavingInline(false);
    }
  };

  const handleDeleteJobCard = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!appUser) return;
    setShowDeleteConfirm(true);
  };

  const confirmDeleteJobCard = async () => {
    setIsDeletingCard(true);
    try {
      if (onDeleteJob) {
        const result = await onDeleteJob(job.id);
        // ✅ لا تُخفَ البطاقة إذا فشل الحذف فعلياً (حتى لا تبقى الوظيفة في صفحة الوظائف)
        if (result === false) {
          setShowDeleteConfirm(false);
          return;
        }
        setDeleted(true);
        setShowDeleteConfirm(false);
      } else {
        const { error } = await (supabase as any).from('jobs').delete().eq('id', job.id);
        if (error) throw error;
        setDeleted(true);
        setShowDeleteConfirm(false);
        if (addToast) addToast('🗑️ تم حذف الوظيفة نهائياً بنجاح', 'success');
      }
    } catch (err: any) {
      if (addToast) addToast('فشل حذف الوظيفة: ' + (err as any).message, 'error');
    } finally {
      setIsDeletingCard(false);
    }
  };

  // Animate out if deleted (same as PostNewsCard)
  if (deleted) {
    return (
      <motion.div
        initial={{ opacity: 1, scale: 1, height: 'auto' }}
        animate={{ opacity: 0, scale: 0.95, height: 0, marginBottom: 0 }}
        transition={{ duration: 0.35, ease: 'easeInOut' }}
        className="overflow-hidden"
      />
    );
  }

  if (compact) {
    const snippet = cleanJobDescription(job.description);
    return (
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: Math.min(delay, 0.25), duration: 0.25 }}
        onClick={() => onClick(job)}
        className={`group relative bg-white dark:bg-slate-800/95 border rounded-[1.5rem] overflow-hidden cursor-pointer transition-all duration-300 active:scale-[0.99] p-3.5 sm:p-4 border-slate-200/80 dark:border-slate-700/80 hover:shadow-md hover:border-blue-200 dark:hover:border-blue-800 diwani-neon-card diwani-neon-card--compact ${!isActive ? 'opacity-75' : ''}`}
      >
        {/* Top Row: Company Logo + Title + Bookmark/Dismiss */}
        <div className="relative z-10 flex items-start gap-3">
          <div
            onClick={(e) => {
              if (!employer || !onPublisherClick) return;
              e.stopPropagation();
              onPublisherClick(employer);
            }}
            className={`w-12 h-12 rounded-2xl border border-slate-200/80 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-slate-900 shrink-0 shadow-xs ${employer && onPublisherClick ? 'cursor-pointer hover:ring-2 hover:ring-blue-500' : ''}`}
          >
            <img src={avatarUrl} alt={job.company} className="w-full h-full object-cover" />
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h4 className="font-black text-slate-900 dark:text-white text-sm sm:text-base truncate group-hover:text-[#0a66c2] dark:group-hover:text-blue-400 transition-colors">
                {job.title}
              </h4>
              {isRecentJob && isActive && (
                <span className="px-2 py-0.5 rounded-full bg-[#0a66c2] text-white text-[9px] font-black shrink-0">
                  جديد
                </span>
              )}
              {!isActive && (
                <span className="px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-300 text-[9px] font-black shrink-0">
                  مغلق
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 mt-0.5 text-[11px] font-bold text-slate-500 dark:text-slate-400 flex-wrap">
              <span className="truncate text-slate-700 dark:text-slate-300 font-extrabold">{job.company}</span>
              {employer?.isPro && <CheckCircle size={12} className="text-[#0a66c2] shrink-0" />}
              <span className="text-slate-300 dark:text-slate-600">•</span>
              <span className="text-[10px] font-black text-blue-600 dark:text-blue-400">{getJobCategory(job)}</span>
            </div>

            {/* Meta Info Row: Location · Type · Salary */}
            <div className="flex items-center flex-wrap gap-x-2.5 gap-y-1 mt-1.5 text-[10.5px] font-bold text-slate-500 dark:text-slate-400">
              {job.location && (
                <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300">
                  <MapPin size={11} className="text-blue-500 shrink-0" />
                  <span className="truncate max-w-[140px]">{job.location}</span>
                </span>
              )}
              <span className="inline-flex items-center gap-1">
                <Briefcase size={11} className="text-indigo-500 shrink-0" />
                <span>{job.jobType || (job as any).job_type || 'دوام كامل'}</span>
              </span>
              {job.salary && (
                <span className="inline-flex items-center gap-1 font-black text-emerald-600 dark:text-emerald-400">
                  <DollarSign size={11} className="shrink-0" />
                  <span>{job.salary}</span>
                </span>
              )}
            </div>

            {snippet && (
              <p className="text-[10.5px] text-slate-400 dark:text-slate-500 font-medium mt-1.5 line-clamp-1">
                {snippet}
              </p>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={toggleBookmark}
              title={isBookmarked ? 'إزالة من المحفوظات' : 'حفظ الوظيفة'}
              className={`p-2 rounded-xl border transition-all active:scale-90 cursor-pointer ${
                isBookmarked
                  ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-200 dark:border-blue-800 text-[#0a66c2] dark:text-sky-400'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200/70 dark:border-slate-700 text-slate-400 hover:text-blue-600'
              }`}
            >
              <Bookmark size={14} className={isBookmarked ? 'fill-current' : ''} />
            </button>
            {onDismissJob && !isPublisher && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDismissJob(job.id);
                }}
                title="إخفاء من القائمة"
                className="p-2 rounded-xl border border-slate-200/70 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-all active:scale-90 cursor-pointer"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        {/* Bottom Action Bar: Quick Apply + Time + MatchRing */}
        <div className="relative z-10 flex items-center justify-between gap-2 mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-700/60">
          <div className="flex items-center gap-2 min-w-0">
            {hasApplied ? (
              <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[11px] font-black shrink-0">
                <Check size={13} />
                تم التقديم
              </span>
            ) : onQuickApply && isActive && !isPublisher && (appUser?.role !== 'employer' || isAdmin) ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onQuickApply(job);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#0a66c2] hover:bg-[#004182] text-white text-[11px] font-black shadow-sm shadow-blue-600/20 active:scale-95 transition-all cursor-pointer shrink-0"
              >
                <Send size={12} />
                <span>تقديم سريع</span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-black shrink-0">
                التفاصيل
              </span>
            )}

            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-400 truncate">
              <Clock size={11} className="shrink-0" />
              <span className="truncate">{safeTimeAgo(job.postedAt || (job as any).created_at)}</span>
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {matchScore > 0 && <MatchRing score={matchScore} />}
          </div>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(delay, 0.4), duration: 0.4 }}
      onClick={() => onClick(job)}
      className={`group rounded-[2.5rem] overflow-hidden cursor-pointer transition-all duration-700 active:scale-[0.98] flex flex-col h-full bg-white dark:bg-[#0f172a] border border-slate-100 dark:border-slate-800 diwani-neon-card diwani-neon-card--job
        ${isActive 
          ? 'shadow-[0_15px_40px_rgba(0,0,0,0.03)] dark:shadow-[0_20px_50px_rgba(0,0,0,0.3)] hover:shadow-[0_40px_80px_rgba(10,102,194,0.15)] hover:-translate-y-2' 
          : 'opacity-75 hover:opacity-100 shadow-sm'
        }`}
    >
      {/* Top Section: Cover */}
      <div className="relative h-32 shrink-0 overflow-hidden">
        <img 
          src={coverUrl} 
          alt="Cover" 
          className={`w-full h-full object-cover transition-transform duration-1000 group-hover:scale-110 ${!isActive ? 'grayscale-[60%]' : ''}`}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0f172a] via-black/20 to-transparent opacity-80" />
        
        {/* Status Badge — prominently placed */}
        <div className={`absolute top-4 right-4 flex items-center gap-2 px-4 py-2 rounded-full text-[10px] font-black uppercase tracking-widest backdrop-blur-md border shadow-2xl transition-all duration-500 hover:scale-110 ${
          isActive 
            ? 'bg-emerald-500 text-white border-emerald-400/50 shadow-emerald-500/40' 
            : 'bg-slate-800/90 border-slate-700/50 text-slate-300 shadow-black/40'
        }`}>
          <div className={`w-2 h-2 rounded-full ${isActive ? 'bg-white animate-pulse' : 'bg-slate-500'}`} />
          {isActive ? 'مفتوح للتقديم' : 'مغلق حالياً'}
        </div>

        {/* Job Type Tag */}
        <div className="absolute top-4 left-4 flex items-center gap-2">
          <span className="px-4 py-2 bg-white/10 backdrop-blur-xl border border-white/20 rounded-full text-[10px] font-black text-white uppercase tracking-widest shadow-xl transition-all duration-500 hover:bg-white/20 hover:scale-110">
            {job.jobType || 'دوام كامل'}
          </span>
        </div>

        {/* AI Match Badge - Premium Floating */}
        {matchScore > 0 && (
          <div className="absolute bottom-4 left-4 z-20">
            <motion.div 
              initial={{ scale: 0.5, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="bg-gradient-to-br from-blue-600 via-indigo-600 to-indigo-700 text-white px-5 py-2.5 rounded-2xl shadow-2xl shadow-blue-500/30 flex items-center gap-2.5 border border-white/20 backdrop-blur-md"
            >
              <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center">
                <Sparkles size={16} className="text-white animate-pulse" />
              </div>
              <div className="flex flex-col -gap-0.5">
                <span className="text-[10px] font-black uppercase tracking-widest opacity-80 leading-none">AI Match</span>
                <span className="text-sm font-black leading-tight">طابق {matchScore}%</span>
              </div>
            </motion.div>
          </div>
        )}
      </div>

      {/* Content */}
      <div className="px-7 relative flex-1 pb-7">
        {/* Avatar — clickable to open publisher profile */}
        <div className="relative -mt-12 mb-5 z-10">
          <div
            className={`w-20 h-20 rounded-[2rem] border-4 border-white dark:border-[#0f172a] bg-white dark:bg-slate-800 shadow-[0_15px_30px_rgba(0,0,0,0.15)] dark:shadow-[0_15px_30px_rgba(0,0,0,0.6)] overflow-hidden group-hover:rotate-[6deg] group-hover:scale-110 group-hover:shadow-[0_20px_40px_rgba(10,102,194,0.4)] transition-all duration-700 ${employer ? 'cursor-pointer' : ''}`}
            onClick={(e) => {
              if (!employer || !onPublisherClick) return;
              e.stopPropagation();
              onPublisherClick(employer);
            }}
            title={employer?.name ? `عرض ملف ${employer.name}` : undefined}
          >
            <img src={avatarUrl} alt={job.company} className="w-full h-full object-cover" />
          </div>
        </div>

        {/* Info & Title with Edit/Delete Buttons */}
        <div className="relative mb-6">
          <div className="absolute -inset-x-7 -inset-y-3 bg-blue-50/50 dark:bg-blue-900/10 border-y border-blue-100/50 dark:border-blue-900/20 -z-0" />
          <div className="relative z-10 flex items-center justify-between gap-3">
            <div className="space-y-1.5 min-w-0 flex-1">
              <h4 className="font-black text-slate-800 dark:text-white text-xl leading-tight group-hover:text-[#0a66c2] dark:group-hover:text-blue-400 transition-colors tracking-tight line-clamp-1">
                {job.title}
              </h4>
              <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 font-black text-xs uppercase tracking-wide flex-wrap">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Building2 size={14} className="text-[#0a66c2] dark:text-blue-500 shrink-0" />
                  <span className="truncate">{job.company}</span>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 text-[10px] font-black border border-blue-200/50 dark:border-blue-800/50 shrink-0 shadow-xs">
                  {getJobCategory(job)}
                </span>
              </div>
            </div>

            {/* Edit & Delete Buttons — Next to Job Title */}
            {isPublisherOrAdmin && (
              <div
                className="flex items-center gap-1 shrink-0 bg-white/90 dark:bg-slate-800/90 p-1 rounded-xl border border-slate-200/80 dark:border-slate-700 shadow-xs"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onEditJob) {
                      onEditJob(job);
                    } else {
                      handleInlineEditOpen(e);
                    }
                  }}
                  className="p-1.5 bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 hover:bg-blue-600 hover:text-white rounded-lg transition-all shadow-xs active:scale-95 border border-blue-100 dark:border-blue-800/40 cursor-pointer"
                  title="تعديل الوظيفة"
                >
                  <Edit2 size={13} />
                </button>
                <button
                  onClick={handleDeleteJobCard}
                  className="p-1.5 bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400 hover:bg-red-600 hover:text-white rounded-lg transition-all shadow-xs active:scale-95 border border-red-100 dark:border-red-800/40 cursor-pointer"
                  title="حذف الوظيفة"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            )}          </div>
        </div>

        {/* ── Inline Edit Overlay ── */}
        <AnimatePresence>
          {isEditingInline && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              transition={{ duration: 0.2 }}
              className="absolute inset-0 z-40 flex flex-col bg-white dark:bg-[#0f172a] rounded-[2.5rem] overflow-y-auto p-6 border border-blue-200 dark:border-blue-800 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-center justify-between mb-5">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-blue-600 flex items-center justify-center">
                    <Edit2 size={15} className="text-white" />
                  </div>
                  <span className="font-black text-sm text-slate-800 dark:text-white">تعديل الوظيفة</span>
                </div>
                <button
                  onClick={(e) => { e.stopPropagation(); setIsEditingInline(false); }}
                  className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700 transition-all cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Fields */}
              <div className="flex flex-col gap-3">
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1 block">عنوان الوظيفة *</label>
                  <input
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full text-sm font-bold bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-800 dark:text-white transition-all"
                    placeholder="عنوان الوظيفة"
                    dir="auto"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1 block">اسم الشركة</label>
                  <input
                    value={editCompany}
                    onChange={(e) => setEditCompany(e.target.value)}
                    className="w-full text-sm font-bold bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-800 dark:text-white transition-all"
                    placeholder="اسم الشركة"
                    dir="auto"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1 block">الموقع</label>
                    <input
                      value={editLocation}
                      onChange={(e) => setEditLocation(e.target.value)}
                      className="w-full text-xs font-bold bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-800 dark:text-white transition-all"
                      placeholder="الموقع / عن بُعد"
                      dir="auto"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1 block">الراتب</label>
                    <input
                      value={editSalary}
                      onChange={(e) => setEditSalary(e.target.value)}
                      className="w-full text-xs font-bold bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-800 dark:text-white transition-all"
                      placeholder="الراتب المتوقع"
                      dir="auto"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1 block">الوصف</label>
                  <textarea
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    rows={3}
                    className="w-full text-xs font-bold bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-800 dark:text-white resize-none transition-all"
                    placeholder="وصف الوظيفة..."
                    dir="auto"
                  />
                </div>
              </div>

              {/* Save/Cancel Buttons */}
              <div className="flex items-center gap-2 mt-4">
                <button
                  onClick={(e) => { e.stopPropagation(); setIsEditingInline(false); }}
                  disabled={isSavingInline}
                  className="flex-1 py-2.5 rounded-2xl text-xs font-black bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 transition-all active:scale-95 disabled:opacity-50 cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <X size={13} /> إلغاء
                </button>
                <button
                  onClick={handleInlineEditSave}
                  disabled={isSavingInline || !editTitle.trim()}
                  className="flex-1 py-2.5 rounded-2xl text-xs font-black bg-blue-600 hover:bg-blue-700 text-white shadow-lg shadow-blue-500/25 transition-all active:scale-95 disabled:opacity-60 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {isSavingInline
                    ? <><Loader2 size={13} className="animate-spin" /> جاري الحفظ...</>
                    : <><Check size={13} /> حفظ التعديلات</>
                  }
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Meta Grid - Upgraded Professional Organised Layout */}
        <div className="grid grid-cols-2 gap-2.5 mt-6">
          <div className="flex items-center gap-2.5 px-3.5 py-3 bg-slate-50/50 dark:bg-slate-900/50 rounded-2xl border border-slate-100 dark:border-slate-800 transition-all duration-300">
            <div className="p-1.5 bg-blue-100 dark:bg-blue-900/30 rounded-lg text-blue-600 dark:text-blue-400">
              <MapPin size={13} />
            </div>
            <div className="flex flex-col min-w-0">
               <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest">المكان</span>
               <span className="text-[10px] font-black text-slate-600 dark:text-slate-200 truncate">{job.location || 'عن بُعد'}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 px-3.5 py-3 bg-emerald-50/50 dark:bg-emerald-900/10 rounded-2xl border border-emerald-100/30 dark:border-emerald-900/20">
            <div className="p-1.5 bg-emerald-100 dark:bg-emerald-900/30 rounded-lg text-emerald-600 dark:text-emerald-400">
              <DollarSign size={13} />
            </div>
            <div className="flex flex-col min-w-0">
               <span className="text-[8px] font-black text-emerald-500 uppercase tracking-widest">الراتب</span>
               <span className="text-[10px] font-black text-emerald-700 dark:text-emerald-300 truncate">{job.salary || 'يحدد لاحقاً'}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 px-3.5 py-3 bg-indigo-50/50 dark:bg-indigo-900/10 rounded-2xl border border-indigo-100/30 dark:border-indigo-900/20">
            <div className="p-1.5 bg-indigo-100 dark:bg-indigo-900/30 rounded-lg text-indigo-600 dark:text-indigo-400">
              <Clock size={13} />
            </div>
            <div className="flex flex-col min-w-0">
               <span className="text-[8px] font-black text-indigo-500 uppercase tracking-widest">الساعات</span>
               <span className="text-[10px] font-black text-indigo-700 dark:text-indigo-300 truncate">{job.working_hours || 'مرن'}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 px-3.5 py-3 bg-amber-50/50 dark:bg-amber-900/10 rounded-2xl border border-amber-100/30 dark:border-amber-900/20">
            <div className="p-1.5 bg-amber-100 dark:bg-amber-900/30 rounded-lg text-amber-600 dark:text-amber-400">
              <Briefcase size={13} />
            </div>
            <div className="flex flex-col min-w-0">
               <span className="text-[8px] font-black text-amber-500 uppercase tracking-widest">النوع</span>
               <span className="text-[10px] font-black text-amber-700 dark:text-amber-300 truncate">{job.jobType || 'دوام كامل'}</span>
            </div>
          </div>
        </div>

        <p className="text-[10px] text-slate-400 dark:text-slate-500 font-bold leading-relaxed mt-5 line-clamp-2" dir="auto">
          {cleanJobDescription(job.description)}
        </p>

        {/* Footer */}
        <div className="flex items-center justify-between mt-6 pt-5 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2 text-[10px] font-black text-slate-400 uppercase tracking-widest">
            {isPublisher ? (
              <span className="flex items-center gap-1 text-amber-600 dark:text-amber-400 font-black">
                <Building2 size={12} />
                أنت ناشر هذه الوظيفة 🏢
              </span>
            ) : (
              <>
                <Clock size={12} className="text-blue-500" />
                <span>{safeTimeAgo(job.postedAt || (job as any).created_at)}</span>
              </>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleBookmark}
              title={isBookmarked ? 'إزالة من المحفوظات' : 'حفظ الوظيفة'}
              className={`p-2 rounded-xl border transition-all active:scale-90 cursor-pointer ${
                isBookmarked
                  ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-200 dark:border-blue-800 text-[#0a66c2] dark:text-sky-400'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200/70 dark:border-slate-700 text-slate-400 hover:text-blue-600'
              }`}
            >
              <Bookmark size={14} className={isBookmarked ? 'fill-current' : ''} />
            </button>
            {hasApplied ? (
              <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[11px] font-black">
                <Check size={13} />
                تم التقديم
              </span>
            ) : (
              <span className={`px-3 py-1.5 rounded-xl text-[11px] font-black transition-all duration-300 ${
                isActive 
                  ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 group-hover:bg-blue-600 group-hover:text-white shadow-xs' 
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
              }`}>
                {isActive ? 'تفاصيل العرض' : 'عرض البيانات'}
              </span>
            )}
          </div>
        </div>

      </div>

        {/* ── Delete Confirmation Modal (Portal - same pattern as PostNewsCard) ── */}
        {typeof document !== 'undefined' && createPortal(
          <AnimatePresence>
            {showDeleteConfirm && (
              <div
                className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md"
                dir="rtl"
                onClick={(e) => { e.stopPropagation(); setShowDeleteConfirm(false); }}
              >
                <motion.div
                  initial={{ opacity: 0, scale: 0.92, y: 15 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.92, y: 15 }}
                  transition={{ type: 'spring', damping: 25, stiffness: 350 }}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-md bg-white dark:bg-slate-900 border border-red-500/30 rounded-3xl p-6 sm:p-7 shadow-2xl space-y-5 text-center relative overflow-hidden"
                >
                  {/* خط أحمر علوي */}
                  <div className="absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r from-red-600 via-rose-500 to-amber-500" />

                  {/* أيقونة التحذير */}
                  <div className="w-16 h-16 mx-auto rounded-3xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800/60 flex items-center justify-center text-red-600 dark:text-red-400 shadow-xl shadow-red-500/10">
                    <Trash2 size={28} />
                  </div>

                  {/* العنوان والوصف */}
                  <div>
                    <h3 className="text-lg font-black text-slate-900 dark:text-white mb-1.5">
                      تأكيد حذف الوظيفة نهائياً
                    </h3>
                    <p className="text-xs font-bold text-slate-500 dark:text-slate-400 leading-relaxed px-2">
                      سيتم حذف هذه الوظيفة بالكامل من قاعدة البيانات فوراً ولن تتمكن من استرجاعها لاحقاً. هل أنت متأكد من الحذف؟
                    </p>
                  </div>

                  {/* معاينة اسم الوظيفة */}
                  <div className="bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-2xl border border-slate-100 dark:border-slate-700/60 text-right">
                    <p className="text-xs font-black text-slate-700 dark:text-slate-200 line-clamp-2 leading-relaxed">
                      "{job.title}" — {job.company}
                    </p>
                  </div>

                  {/* أزرار الإجراء */}
                  <div className="flex items-center gap-3 pt-2">
                    <button
                      type="button"
                      disabled={isDeletingCard}
                      onClick={() => setShowDeleteConfirm(false)}
                      className="flex-1 py-3 rounded-2xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs font-black hover:bg-slate-100 dark:hover:bg-slate-800 transition-all active:scale-95 cursor-pointer disabled:opacity-50"
                    >
                      إلغاء الأمر
                    </button>
                    <button
                      type="button"
                      disabled={isDeletingCard}
                      onClick={confirmDeleteJobCard}
                      className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-700 hover:to-rose-700 text-white text-xs font-black shadow-lg shadow-red-500/30 transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      {isDeletingCard ? (
                        <>
                          <Loader2 size={14} className="animate-spin" />
                          <span>جاري الحذف...</span>
                        </>
                      ) : (
                        <>
                          <Trash2 size={14} />
                          <span>نعم، حذف نهائي</span>
                        </>
                      )}
                    </button>
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </motion.div>
  );
});
