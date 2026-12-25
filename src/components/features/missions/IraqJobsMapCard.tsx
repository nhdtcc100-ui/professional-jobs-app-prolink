import React, { useMemo, useState } from 'react';
import { MapPin, Briefcase, Building2, ChevronDown, ChevronUp, ArrowLeft, Globe } from 'lucide-react';
import { Job } from '../../../types';
import { isJobActive } from '../../../lib/utils/jobCategoryUtils';

interface CityNode {
  id: string;
  label: string;
  aliases: string[];
  x: number; // % on map canvas (left)
  y: number; // % on map canvas (top)
}

const IRAQ_CITIES: CityNode[] = [
  { id: 'duhok', label: 'دهوك', aliases: ['دهوك', 'duhok'], x: 29, y: 12 },
  { id: 'mosul', label: 'نينوى', aliases: ['نينوى', 'الموصل', 'موصل', 'mosul', 'nineveh'], x: 26, y: 24 },
  { id: 'erbil', label: 'أربيل', aliases: ['أربيل', 'اربيل', 'erbil'], x: 43, y: 20 },
  { id: 'sulaymaniyah', label: 'السليمانية', aliases: ['السليمانية', 'سليمانية', 'sulaymaniyah'], x: 57, y: 26 },
  { id: 'kirkuk', label: 'كركوك', aliases: ['كركوك', 'kirkuk'], x: 46, y: 31 },
  { id: 'salahaddin', label: 'صلاح الدين', aliases: ['صلاح الدين', 'تكريت', 'سامراء', 'salah', 'tikrit'], x: 37, y: 39 },
  { id: 'anbar', label: 'الأنبار', aliases: ['الأنبار', 'الانبار', 'الرمادي', 'الفلوجة', 'anbar', 'ramadi'], x: 22, y: 50 },
  { id: 'diyala', label: 'ديالى', aliases: ['ديالى', 'بعقوبة', 'diyala', 'baqubah'], x: 57, y: 45 },
  { id: 'baghdad', label: 'بغداد', aliases: ['بغداد', 'baghdad', 'الكرادة', 'المنصور', 'الدورة'], x: 46, y: 52 },
  { id: 'babil', label: 'بابل', aliases: ['بابل', 'الحلة', 'hilla', 'babylon', 'babil'], x: 45, y: 61 },
  { id: 'karbala', label: 'كربلاء', aliases: ['كربلاء', 'karbala'], x: 37, y: 62 },
  { id: 'wasit', label: 'واسط', aliases: ['واسط', 'الكوت', 'kut', 'wasit'], x: 60, y: 60 },
  { id: 'najaf', label: 'النجف', aliases: ['النجف', 'نجف', 'najaf'], x: 40, y: 71 },
  { id: 'maysan', label: 'ميسان', aliases: ['ميسان', 'العمارة', 'amarah', 'maysan'], x: 70, y: 69 },
  { id: 'dhiqar', label: 'ذي قار', aliases: ['ذي قار', 'الناصرية', 'nasiriyah', 'dhi qar'], x: 60, y: 76 },
  { id: 'basra', label: 'البصرة', aliases: ['البصرة', 'بصرة', 'basra'], x: 77, y: 85 },
];

function matchCityForJob(location?: string): string | null {
  const loc = (location || '').toLowerCase();
  if (!loc) return null;
  for (const city of IRAQ_CITIES) {
    if (city.aliases.some(alias => loc.includes(alias))) return city.id;
  }
  return null;
}

interface IraqJobsMapCardProps {
  jobs: Job[];
  selectedLocation: string;
  onSelectCity: (cityName: string) => void;
  onOpenJob: (job: Job) => void;
}

export const IraqJobsMapCard: React.FC<IraqJobsMapCardProps> = ({
  jobs,
  selectedLocation,
  onSelectCity,
  onOpenJob,
}) => {
  const [expanded, setExpanded] = useState(true);
  const [activeCityId, setActiveCityId] = useState<string>('baghdad');

  const { cityStats, activeJobsCount, activeCompaniesCount, remoteJobsCount } = useMemo(() => {
    const map: Record<string, { city: CityNode; jobs: Job[] }> = {};
    IRAQ_CITIES.forEach(c => {
      map[c.id] = { city: c, jobs: [] };
    });

    const activeJobs = jobs.filter(j => isJobActive(j));
    const companies = new Set<string>();
    let remote = 0;

    activeJobs.forEach(j => {
      if (j.company) companies.add(j.company.trim().toLowerCase());
      const locLower = (j.location || '').toLowerCase();
      if (locLower.includes('عن بعد') || locLower.includes('عن بُعد') || locLower.includes('remote')) {
        remote++;
      }
      const matched = matchCityForJob(j.location);
      if (matched && map[matched]) {
        map[matched].jobs.push(j);
      }
    });

    return {
      cityStats: Object.values(map),
      activeJobsCount: activeJobs.length,
      activeCompaniesCount: companies.size,
      remoteJobsCount: remote,
    };
  }, [jobs]);

  const activeNode = useMemo(() => {
    const bySelected = cityStats.find(c => c.city.id === activeCityId);
    if (bySelected && bySelected.jobs.length > 0) return bySelected;
    return cityStats.find(c => c.jobs.length > 0) || cityStats.find(c => c.city.id === 'baghdad') || cityStats[0];
  }, [cityStats, activeCityId]);

  const previewJob = activeNode?.jobs[0] || null;

  return (
    <div className="bg-white dark:bg-slate-900/90 rounded-[2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden transition-colors" dir="rtl">
      {/* Header Bar */}
      <div className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800/80">
        <div className="flex items-center gap-2.5 min-w-0">
          <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
            استكشف على الخريطة
          </h3>
          <span className="px-2.5 py-0.5 rounded-full bg-[#0a66c2] text-white text-[10px] font-black shrink-0">
            الوظائف {activeJobsCount}
          </span>
          <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-bold shrink-0">
            <Building2 size={11} />
            الشركات {activeCompaniesCount}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setExpanded(v => !v)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-black text-slate-600 dark:text-slate-300 cursor-pointer shrink-0 transition-colors"
        >
          <span>{expanded ? 'إخفاء' : 'عرض الخريطة'}</span>
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
      </div>

      {expanded && (
        <div className="p-3 sm:p-4 space-y-3">
          {/* Interactive Iraq Map Canvas */}
          <div className="relative w-full h-56 sm:h-64 rounded-2xl overflow-hidden border border-slate-200/80 dark:border-slate-700/80 bg-gradient-to-br from-sky-50 via-blue-50/70 to-slate-100 dark:from-[#0b1324] dark:via-[#0e1b33] dark:to-[#070b14]">
            {/* Grid lines & Subtle Iraq Map Silhouette */}
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none">
              <defs>
                <pattern id="mapGrid" width="10" height="10" patternUnits="userSpaceOnUse">
                  <path d="M 10 0 L 0 0 0 10" fill="none" stroke="currentColor" strokeWidth="0.25" className="text-blue-200/70 dark:text-slate-700/50" />
                </pattern>
              </defs>
              <rect width="100" height="100" fill="url(#mapGrid)" />
              {/* Stylized Iraq Border Silhouette */}
              <path
                d="M 24 10 L 39 9 L 54 17 L 64 25 L 62 42 L 68 58 L 79 75 L 82 88 L 72 90 L 58 84 L 38 78 L 22 62 L 15 48 L 19 30 Z"
                fill="currentColor"
                className="text-white/75 dark:text-slate-800/70"
                stroke="#0a66c2"
                strokeOpacity="0.35"
                strokeWidth="0.8"
              />
              {/* Tigris & Euphrates subtle curves */}
              <path d="M 33 12 Q 44 35 46 52 T 75 84" fill="none" stroke="#38bdf8" strokeOpacity="0.35" strokeWidth="0.7" strokeDasharray="2 1.5" />
              <path d="M 20 34 Q 34 52 44 65 T 73 84" fill="none" stroke="#0a66c2" strokeOpacity="0.25" strokeWidth="0.6" strokeDasharray="2 1.5" />
            </svg>

            {/* City Pins */}
            {cityStats.map(({ city, jobs: cityJobs }) => {
              const count = cityJobs.length;
              const isSelected = activeNode?.city.id === city.id;
              const isFilterMatched = Boolean(selectedLocation && city.aliases.some(a => selectedLocation.toLowerCase().includes(a)));
              const hasJobs = count > 0;

              return (
                <button
                  key={city.id}
                  type="button"
                  onClick={() => setActiveCityId(city.id)}
                  style={{ left: `${city.x}%`, top: `${city.y}%` }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 transition-all cursor-pointer group ${isSelected ? 'z-20 scale-110' : hasJobs ? 'z-10 hover:scale-110' : 'z-0 opacity-65 hover:opacity-100'}`}
                  title={`${city.label}: ${count} وظيفة`}
                >
                  <div
                    className={`flex items-center gap-1 rounded-full border shadow-md transition-all ${
                      isSelected || isFilterMatched
                        ? 'bg-[#0a66c2] text-white border-white dark:border-slate-900 px-2 py-1 ring-4 ring-blue-500/25'
                        : hasJobs
                          ? 'bg-emerald-600 text-white border-white dark:border-slate-900 px-1.5 py-0.5'
                          : 'bg-white/90 dark:bg-slate-800/90 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-600 px-1.5 py-0.5'
                    }`}
                  >
                    <Briefcase size={hasJobs ? 10 : 8} />
                    <span className="text-[9px] font-black whitespace-nowrap">
                      {city.label}{count > 0 ? ` (${count})` : ''}
                    </span>
                  </div>
                </button>
              );
            })}

            {/* Remote Jobs Shortcut Pill */}
            <button
              type="button"
              onClick={() => onSelectCity('عن بُعد')}
              className="absolute top-2.5 right-2.5 z-20 inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 text-[10px] font-black text-indigo-600 dark:text-indigo-400 shadow-sm hover:bg-indigo-50 cursor-pointer"
            >
              <Globe size={11} />
              <span>عن بُعد ({remoteJobsCount})</span>
            </button>

            {/* Floating City Preview Card */}
            {activeNode && (
              <div className="absolute bottom-2.5 left-2.5 right-2.5 z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-2xl border border-slate-200/80 dark:border-slate-700/80 p-2.5 sm:p-3 shadow-lg flex items-center justify-between gap-2">
                <div
                  className={`min-w-0 flex-1 ${previewJob ? 'cursor-pointer' : ''}`}
                  onClick={() => previewJob && onOpenJob(previewJob)}
                >
                  <div className="flex items-center gap-1.5">
                    <MapPin size={12} className="text-[#0a66c2] shrink-0" />
                    <span className="text-xs font-black text-slate-900 dark:text-white truncate">
                      {previewJob ? previewJob.title : `${activeNode.city.label} — استكشاف الفرص`}
                    </span>
                  </div>
                  <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {previewJob
                      ? `${previewJob.company} • ${previewJob.location || activeNode.city.label}${previewJob.salary ? ` • ${previewJob.salary}` : ''}`
                      : `لا توجد وظائف مفتوحة مسجلة حالياً في ${activeNode.city.label}`}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {selectedLocation ? (
                    <button
                      type="button"
                      onClick={() => onSelectCity('')}
                      className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[10px] font-black cursor-pointer hover:bg-slate-200"
                    >
                      عرض الكل
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => onSelectCity(activeNode.city.label)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#0a66c2] hover:bg-[#004182] text-white text-[10px] font-black shadow-sm cursor-pointer active:scale-95"
                  >
                    <span>وظائف {activeNode.city.label}</span>
                    <ArrowLeft size={11} />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
