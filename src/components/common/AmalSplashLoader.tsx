import React from 'react';
import { motion } from 'motion/react';
import { IcyBackground } from '../layout/IcyBackground';

/**
 * شاشة التحميل الأولية لمنصة «عمل»
 * تظهر كلمة «عمل» مجزّأة إلى ثلاثة أحرف متتابعة (العين أولاً، ثم الميم، ثم اللام)
 * دون استخدام إطار دوّار تقليدي.
 */
export const AmalSplashLoader: React.FC = () => {
  const cycleDuration = 2.6;

  // إيقاع متسلسل سريع وواضح: العين (0 -> 0.22s)، الميم (0.22 -> 0.44s)، اللام (0.44 -> 0.68s)
  const letterConfigs = [
    {
      id: 'ain',
      glyph: 'ع\u200D',
      label: 'ع',
      opacityTimes: [0, 0.09, 0.86, 0.95, 1],
      opacityValues: [0, 1, 1, 0, 0],
      yValues: [20, 0, 0, -8, 20],
      scaleValues: [0.72, 1.04, 1, 0.94, 0.72],
      dotTimes: [0, 0.08, 0.86, 0.96, 1],
      dotOpacity: [0.28, 1, 1, 0.28, 0.28],
    },
    {
      id: 'meem',
      glyph: '\u200Dم\u200D',
      label: 'م',
      opacityTimes: [0, 0.08, 0.17, 0.86, 0.95, 1],
      opacityValues: [0, 0, 1, 1, 0, 0],
      yValues: [18, 18, 0, 0, -8, 18],
      scaleValues: [0.74, 0.74, 1.04, 1, 0.94, 0.74],
      dotTimes: [0, 0.08, 0.17, 0.86, 0.96, 1],
      dotOpacity: [0.28, 0.28, 1, 1, 0.28, 0.28],
    },
    {
      id: 'lam',
      glyph: '\u200Dل',
      label: 'ل',
      opacityTimes: [0, 0.17, 0.26, 0.86, 0.95, 1],
      opacityValues: [0, 0, 1, 1, 0, 0],
      yValues: [-16, -16, 0, 0, -8, -16],
      scaleValues: [0.74, 0.74, 1.04, 1, 0.94, 0.74],
      dotTimes: [0, 0.17, 0.26, 0.86, 0.96, 1],
      dotOpacity: [0.28, 0.28, 1, 1, 0.28, 0.28],
    },
  ];

  return (
    <div
      className="min-h-[100dvh] bg-[#f0f4f8] dark:bg-[#090d16] flex flex-col items-center justify-center relative overflow-hidden px-6 select-none"
      dir="rtl"
    >
      <IcyBackground />

      <div className="z-10 flex flex-col items-center justify-center text-center">
        {/* هالة إضاءة هادئة تتفاعل مع اكتمال الكلمة */}
        <motion.div
          animate={{
            opacity: [0.35, 0.75, 0.45],
            scale: [0.92, 1.08, 0.92],
          }}
          transition={{ duration: cycleDuration, repeat: Infinity, ease: 'easeInOut' }}
          className="relative flex flex-col items-center"
        >
          <div className="absolute -inset-x-10 -inset-y-4 rounded-full bg-gradient-to-r from-blue-600/20 via-indigo-500/20 to-sky-400/20 blur-3xl pointer-events-none" />

          {/* مسرح الكلمة — ع ثم م ثم ل */}
          <div
            className="relative inline-flex items-baseline justify-center py-4 px-3"
            dir="rtl"
            style={{
              fontFamily: "'Noto Kufi Arabic', 'Cairo', 'Segoe UI', sans-serif",
              fontFeatureSettings: '"liga" 1, "calt" 1',
            }}
            aria-label="عمل"
          >
            {letterConfigs.map((item, idx) => (
              <motion.span
                key={item.id}
                animate={{
                  opacity: item.opacityValues,
                  y: item.yValues,
                  scale: item.scaleValues,
                }}
                transition={{
                  duration: cycleDuration,
                  times: item.opacityTimes,
                  repeat: Infinity,
                  ease: [0.22, 1, 0.36, 1],
                }}
                className={`inline-block text-[4rem] sm:text-[4.75rem] font-black leading-[1.35] bg-gradient-to-b from-[#0a2463] via-[#0a66c2] to-[#2563eb] dark:from-white dark:via-sky-200 dark:to-blue-400 bg-clip-text text-transparent drop-shadow-[0_6px_18px_rgba(10,102,194,0.22)] ${
                  idx === 1 ? '-mx-[1.5px]' : ''
                }`}
              >
                {item.glyph}
              </motion.span>
            ))}
          </div>

          {/* شريط خط الأساس التفاعلي الذي يتمدد عبر المراحل الثلاث */}
          <div className="w-40 sm:w-48 h-1.5 bg-slate-200/80 dark:bg-slate-800/80 rounded-full overflow-hidden shadow-inner mt-1 p-[1px]">
            <motion.div
              animate={{
                scaleX: [0, 0.34, 0.68, 1, 1, 0],
                opacity: [0.6, 1, 1, 1, 0.4, 0],
              }}
              transition={{
                duration: cycleDuration,
                times: [0, 0.12, 0.22, 0.34, 0.86, 1],
                repeat: Infinity,
                ease: 'easeInOut',
              }}
              style={{ transformOrigin: 'right center' }}
              className="w-full h-full rounded-full bg-gradient-to-l from-[#0a66c2] via-blue-500 to-sky-400"
            />
          </div>

          {/* نقاط تتبع الأحرف الثلاثة */}
          <div className="flex items-center gap-2.5 mt-4" dir="rtl">
            {letterConfigs.map((item) => (
              <motion.div
                key={`dot-${item.id}`}
                animate={{
                  opacity: item.dotOpacity,
                  scale: item.dotOpacity.map((o) => (o > 0.5 ? 1.15 : 0.9)),
                }}
                transition={{
                  duration: cycleDuration,
                  times: item.dotTimes,
                  repeat: Infinity,
                  ease: 'easeOut',
                }}
                className="w-6 h-6 rounded-lg bg-white/80 dark:bg-slate-800/90 border border-blue-200/70 dark:border-blue-800/60 shadow-xs flex items-center justify-center text-[11px] font-black text-[#0a66c2] dark:text-blue-300"
              >
                {item.label}
              </motion.div>
            ))}
          </div>
        </motion.div>

        {/* العنوان والنص الفرعي */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.1 }}
          className="mt-6 space-y-1.5"
        >
          <h2 className="text-lg sm:text-xl font-black text-slate-800 dark:text-white tracking-tight">
            منصة <span className="text-[#0a66c2] dark:text-blue-400">عمل</span> أولاً
          </h2>
          <p className="text-[11px] font-bold text-slate-400 dark:text-slate-500 tracking-wide">
            جاري تجهيز مساحتك المهنية...
          </p>
        </motion.div>
      </div>
    </div>
  );
};
