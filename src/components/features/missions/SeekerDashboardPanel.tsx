import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Briefcase, Bookmark, Bell, Calendar, FileText, Eye, TrendingUp, Flame,
  ArrowLeft, CheckCircle2, Clock, MapPin, Phone, Mail, Pencil, User, Sparkles
} from 'lucide-react';
import { AppUser, Job } from '../../../types';
import { safeTimeAgo } from '../../../lib/utils/formatDate';
import { getRealContactEmail } from '../../../lib/utils/contact';

interface SeekerDashboardPanelProps {
  appUser: AppUser | null;
  sentApplications: any[];
  savedJobIds: string[];
  matchingJobsCount: number;
  connectionsCount: number;
  onOpenApplications: () => void;
  onOpenSavedJobs: () => void;
  onOpenMatchingJobs: () => void;
  onOpenCVBuilder: () => void;
  onEditProfile: () => void;
  onOpenJob?: (job: Job) => void;
  jobs: Job[];
}

interface FlipMetricCardProps {
  title: string;
  value: string;
  icon: React.ReactNode;
  accentClass: string;
  backTitle: string;
  backBody: string;
}

const FlipMetricCard: React.FC<FlipMetricCardProps> = ({
  title,
  value,
  icon,
  accentClass,
  backTitle,
  backBody,
}) => {
  const [flipped, setFlipped] = useState(false);

  return (
    <button
      type="button"
      onClick={() => setFlipped(v => !v)}
      className="relative w-full text-right rounded-2xl bg-white dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80 p-3.5 shadow-xs hover:shadow-md transition-all cursor-pointer active:scale-[0.98] min-h-[122px] flex flex-col justify-between"
    >
      {!flipped ? (
        <>
          <div className="flex items-center justify-between gap-2">
            <span className={`w-9 h-9 rounded-xl flex items-center justify-center ${accentClass}`}>
              {icon}
            </span>
            <span className="text-[9px] font-black text-slate-400">اضغط للقلب ↻</span>
          </div>
          <div className="mt-2">
            <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 leading-tight">
              {title}
            </p>
            <p className="text-xl font-black text-slate-900 dark:text-white mt-0.5">{value}</p>
          </div>
        </>
      ) : (
        <motion.div
          initial={{ opacity: 0, rotateY: 90 }}
          animate={{ opacity: 1, rotateY: 0 }}
          transition={{ duration: 0.22 }}
          className="flex flex-col justify-between h-full space-y-1.5"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] font-black text-[#0a66c2] dark:text-sky-400">{backTitle}</span>
            <span className="text-[9px] font-bold text-slate-400">عودة ↺</span>
          </div>
          <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300 leading-relaxed">
            {backBody}
          </p>
        </motion.div>
      )}
    </button>
  );
};

export const SeekerDashboardPanel: React.FC<SeekerDashboardPanelProps> = ({
  appUser,
  sentApplications,
  savedJobIds,
  matchingJobsCount,
  connectionsCount,
  onOpenApplications,
  onOpenSavedJobs,
  onOpenMatchingJobs,
  onOpenCVBuilder,
  onEditProfile,
  onOpenJob,
  jobs,
}) => {
  const stats = useMemo(() => {
    const total = sentApplications.length;
    const approvedApps = sentApplications.filter(a => a.status === 'approved');
    const reviewedApps = sentApplications.filter(a => a.status === 'approved' || a.status === 'rejected');
    const responseRate = total > 0 ? Math.round((reviewedApps.length / total) * 100) : 0;
    const interviewRate = total > 0 ? Math.round((approvedApps.length / total) * 100) : 0;

    // Profile completeness %
    const checks = [
      Boolean(appUser?.name?.trim()),
      Boolean((appUser?.title || appUser?.displayTitle || '').trim()),
      Boolean(appUser?.location?.trim()),
      Boolean(appUser?.phone?.trim() || getRealContactEmail(appUser?.email)),
      Boolean(appUser?.bio?.trim()),
      Boolean(Array.isArray(appUser?.skills) && appUser!.skills!.length > 0),
      Boolean(appUser?.cvUrl || (appUser as any)?.cv_url || (appUser as any)?.cv_data),
    ];
    const completionPct = Math.round((checks.filter(Boolean).length / checks.length) * 100);
    const activityPoints = total * 4 + savedJobIds.length * 2 + Math.round(completionPct / 10);

    return {
      total,
      approvedApps,
      reviewedCount: reviewedApps.length,
      responseRate,
      interviewRate,
      completionPct,
      activityPoints,
    };
  }, [sentApplications, appUser, savedJobIds.length]);

  const realEmail = getRealContactEmail(appUser?.email);

  return (
    <div className="space-y-4" dir="rtl">
      {/* ── 2x2 Quick KPIs Grid (Matching Screenshot 5) ── */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={onOpenApplications}
          className="rounded-2xl bg-white dark:bg-slate-800/95 border border-slate-200/80 dark:border-slate-700/80 p-4 text-right shadow-xs hover:shadow-md hover:border-blue-200 dark:hover:border-blue-800 transition-all cursor-pointer active:scale-[0.98]"
        >
          <div className="flex items-center justify-between">
            <Briefcase size={18} className="text-[#0a66c2] dark:text-sky-400" />
            <span className="text-2xl font-black text-slate-900 dark:text-white">{stats.total}</span>
          </div>
          <p className="text-xs font-black text-slate-600 dark:text-slate-300 mt-2">طلباتي</p>
        </button>

        <button
          type="button"
          onClick={onOpenSavedJobs}
          className="rounded-2xl bg-white dark:bg-slate-800/95 border border-slate-200/80 dark:border-slate-700/80 p-4 text-right shadow-xs hover:shadow-md hover:border-blue-200 dark:hover:border-blue-800 transition-all cursor-pointer active:scale-[0.98]"
        >
          <div className="flex items-center justify-between">
            <Bookmark size={18} className="text-emerald-600 dark:text-emerald-400" />
            <span className="text-2xl font-black text-slate-900 dark:text-white">{savedJobIds.length}</span>
          </div>
          <p className="text-xs font-black text-slate-600 dark:text-slate-300 mt-2">الوظائف المحفوظة</p>
        </button>

        <button
          type="button"
          onClick={onOpenMatchingJobs}
          className="rounded-2xl bg-white dark:bg-slate-800/95 border border-slate-200/80 dark:border-slate-700/80 p-4 text-right shadow-xs hover:shadow-md hover:border-blue-200 dark:hover:border-blue-800 transition-all cursor-pointer active:scale-[0.98]"
        >
          <div className="flex items-center justify-between">
            <Bell size={18} className="text-amber-500" />
            <span className="text-2xl font-black text-slate-900 dark:text-white">{matchingJobsCount}</span>
          </div>
          <p className="text-xs font-black text-slate-600 dark:text-slate-300 mt-2">فرص مناسبة لك</p>
        </button>

        <button
          type="button"
          onClick={onOpenApplications}
          className="rounded-2xl bg-white dark:bg-slate-800/95 border border-slate-200/80 dark:border-slate-700/80 p-4 text-right shadow-xs hover:shadow-md hover:border-blue-200 dark:hover:border-blue-800 transition-all cursor-pointer active:scale-[0.98]"
        >
          <div className="flex items-center justify-between">
            <Calendar size={18} className="text-indigo-500 dark:text-indigo-400" />
            <span className="text-2xl font-black text-slate-900 dark:text-white">{stats.approvedApps.length}</span>
          </div>
          <p className="text-xs font-black text-slate-600 dark:text-slate-300 mt-2">طلبات مقبولة / مقابلات</p>
        </button>
      </div>

      {/* ── Profile Data & Stats Summary Card with Direct Existing Edit Trigger ── */}
      {appUser && (
        <div className="rounded-3xl bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-sm space-y-3.5">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3 min-w-0">
              {appUser.avatar ? (
                <img
                  src={appUser.avatar}
                  alt={appUser.name}
                  className="w-12 h-12 rounded-2xl object-cover border-2 border-blue-200 dark:border-blue-800 shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-2xl bg-[#0a66c2] text-white flex items-center justify-center font-black text-lg shrink-0">
                  {appUser.name?.charAt(0) || <User size={20} />}
                </div>
              )}
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
                  {appUser.name}
                </h3>
                <p className="text-[11px] font-bold text-[#0a66c2] dark:text-sky-400 truncate">
                  {appUser.title || appUser.displayTitle || 'أضف مسماك الوظيفي من تعديل الملف'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onEditProfile}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0a66c2] hover:bg-[#004182] text-white text-xs font-black shadow-sm shadow-blue-600/20 active:scale-95 transition-all cursor-pointer shrink-0"
            >
              <Pencil size={13} />
              <span>تعديل الملف الشخصي</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] font-bold text-slate-600 dark:text-slate-300">
            <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800/70 rounded-xl px-3 py-2 border border-slate-100 dark:border-slate-700/60 truncate">
              <MapPin size={13} className="text-rose-500 shrink-0" />
              <span className="truncate">{appUser.location || 'الموقع غير محدد'}</span>
            </div>
            <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800/70 rounded-xl px-3 py-2 border border-slate-100 dark:border-slate-700/60 truncate">
              <Phone size={13} className="text-emerald-600 shrink-0" />
              <span className="truncate" dir="ltr">{appUser.phone || 'لم يُضف هاتف'}</span>
            </div>
            <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800/70 rounded-xl px-3 py-2 border border-slate-100 dark:border-slate-700/60 truncate">
              <Mail size={13} className="text-indigo-500 shrink-0" />
              <span className="truncate" dir="ltr">{realEmail || 'لم يُضف بريد'}</span>
            </div>
          </div>

          {/* Profile Completion + Connections Stat Bar */}
          <div className="pt-1 flex items-center justify-between gap-3 text-[11px] font-black">
            <div className="flex-1 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">اكتمال الملف الشخصي</span>
                <span className="text-[#0a66c2] dark:text-sky-400">{stats.completionPct}%</span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-l from-[#0a66c2] to-sky-400 transition-all duration-500"
                  style={{ width: `${stats.completionPct}%` }}
                />
              </div>
            </div>
            <div className="px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-800/50 text-[#0a66c2] dark:text-sky-300 shrink-0">
              الشبكة: {connectionsCount}
            </div>
          </div>
        </div>
      )}

      {/* ── Build / Update ATS CV Banner ── */}
      <button
        type="button"
        onClick={onOpenCVBuilder}
        className="w-full rounded-2xl bg-gradient-to-l from-blue-50 via-white to-sky-50 dark:from-blue-950/40 dark:via-slate-800/90 dark:to-slate-900 border border-blue-200/80 dark:border-blue-800/60 p-4 flex items-center justify-between gap-3 shadow-xs hover:shadow-md transition-all cursor-pointer active:scale-[0.99] text-right"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-[#0a66c2] text-white flex items-center justify-center shadow-md shadow-blue-600/20 shrink-0">
            <FileText size={20} />
          </div>
          <div className="min-w-0">
            <h4 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-1.5">
              <span>إنشاء وتحديث السيرة الذاتية</span>
              <Sparkles size={13} className="text-[#0a66c2] dark:text-sky-400" />
            </h4>
            <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate mt-0.5">
              ابنِ سيرة احترافية (ATS) ترفع فرص قبولك لدى أصحاب العمل
            </p>
          </div>
        </div>
        <ArrowLeft size={16} className="text-[#0a66c2] dark:text-sky-400 shrink-0" />
      </button>

      {/* ── Interactive Flip Metrics (مؤشرات البحث عن عمل) ── */}
      <div className="space-y-2.5">
        <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2 px-1">
          <span className="w-1 h-4 rounded-full bg-[#0a66c2]" />
          <span>مؤشرات البحث عن عمل</span>
        </h3>

        <div className="grid grid-cols-3 gap-2.5">
          <FlipMetricCard
            title="استجابة الشركات"
            value={`${stats.responseRate}%`}
            icon={<Eye size={17} />}
            accentClass="bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400"
            backTitle="تفصيل الاستجابة"
            backBody={`تمت مراجعة ${stats.reviewedCount} من أصل ${stats.total} طلبات أرسلتها.`}
          />
          <FlipMetricCard
            title="نسبة المقابلات"
            value={`${stats.interviewRate}%`}
            icon={<TrendingUp size={17} />}
            accentClass="bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400"
            backTitle="فرص القبول"
            backBody={stats.approvedApps.length > 0 ? `لديك ${stats.approvedApps.length} موافقة مبدئية أو مقابلة!` : 'حدث سيرتك ومهاراتك لرفع نسبة قبولك.'}
          />
          <FlipMetricCard
            title="نقاط النشاط"
            value={`${stats.activityPoints}`}
            icon={<Flame size={17} />}
            accentClass="bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400"
            backTitle="رصيد التفاعل"
            backBody={`تحتسب من طلباتك (${stats.total}) ومحفوظاتك (${savedJobIds.length}) واكتمال ملفك (${stats.completionPct}%).`}
          />
        </div>
      </div>

      {/* ── Upcoming Interviews / Approved Requests ── */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-sm font-black text-slate-900 dark:text-white">المقابلات والطلبات المقبولة</h3>
          <button
            type="button"
            onClick={onOpenApplications}
            className="text-xs font-black text-[#0a66c2] dark:text-sky-400 hover:underline cursor-pointer"
          >
            عرض الكل
          </button>
        </div>

        {stats.approvedApps.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70 p-4 flex items-center gap-3 text-slate-500 dark:text-slate-400">
            <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-[#0a66c2] dark:text-sky-400 flex items-center justify-center shrink-0">
              <Calendar size={18} />
            </div>
            <p className="text-xs font-bold">لا توجد مقابلات مؤكدة حالياً — تابع التقديم على الفرص المناسبة لك.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {stats.approvedApps.slice(0, 3).map((app: any) => {
              const matchedJob = jobs.find(j => j.id === app.job_id);
              return (
                <div
                  key={app.id}
                  onClick={() => matchedJob && onOpenJob?.(matchedJob)}
                  className={`rounded-2xl bg-white dark:bg-slate-800/90 border border-emerald-200/80 dark:border-emerald-800/60 p-3.5 flex items-center justify-between gap-3 ${matchedJob && onOpenJob ? 'cursor-pointer hover:shadow-md' : ''}`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-black text-slate-900 dark:text-white truncate">{app.jobTitle}</p>
                      <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 truncate">{app.company}</p>
                    </div>
                  </div>
                  <span className="text-[10px] font-black text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 px-2.5 py-1 rounded-xl shrink-0">
                    مقبول
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ── Latest Applications ── */}
      {sentApplications.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-sm font-black text-slate-900 dark:text-white">آخر الطلبات</h3>
            <button
              type="button"
              onClick={onOpenApplications}
              className="text-xs font-black text-[#0a66c2] dark:text-sky-400 hover:underline cursor-pointer"
            >
              عرض الكل
            </button>
          </div>
          <div className="space-y-2">
            {sentApplications.slice(0, 3).map((app: any) => (
              <div
                key={app.id}
                onClick={onOpenApplications}
                className="rounded-2xl bg-white dark:bg-slate-800/90 border border-slate-200/70 dark:border-slate-700/70 p-3 flex items-center justify-between gap-2 cursor-pointer hover:border-blue-200 dark:hover:border-blue-800 transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-xs font-black text-slate-900 dark:text-white truncate">{app.jobTitle}</p>
                  <p className="text-[10px] font-bold text-slate-400 flex items-center gap-1 mt-0.5">
                    <span>{app.company}</span>
                    <span>•</span>
                    <Clock size={10} />
                    <span>{safeTimeAgo(app.created_at)}</span>
                  </p>
                </div>
                <span className={`text-[10px] font-black px-2.5 py-1 rounded-xl shrink-0 ${
                  app.status === 'approved'
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : app.status === 'rejected'
                      ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                      : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                }`}>
                  {app.status === 'approved' ? 'مقبول' : app.status === 'rejected' ? 'معتذر' : 'قيد المراجعة'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
