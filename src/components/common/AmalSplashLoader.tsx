import React from 'react';
import { motion } from 'motion/react';
import { IcyBackground } from '../layout/IcyBackground';
import { useAppContext } from '../../contexts/AppContext';

/**
 * شاشة التحميل الأولية لمنصة «عمل»
 * تعتمد على صورة «عمل» ثلاثية الأبعاد (1.jpeg بعد عزل الخلفية مع الظل):
 * تقطع الكلمة إلى أحرفها الثلاثة (ع ← م ← ل) التي تنطلق منفصلةً ثم تلتحم بدقة
 * مع بروز الظل ثلاثي الأبعاد دون أي تداخل في الخلفيات.
 */
export const AmalSplashLoader: React.FC = () => {
  const { theme } = useAppContext();
  const baseUrl = import.meta.env.BASE_URL || './';
  const cycleDuration = 2.4;

  // ثلاثة أجزاء متطابقة الإحداثيات (745x607) تنطلق منفصلة وتلتحم عند (0, 0)
  const slices = [
    {
      id: 'ain',
      label: 'ع',
      src: `${baseUrl}amal-slice-ain.png`,
      times: [0, 0.14, 0.26, 0.78, 0.92, 1],
      opacity: [0, 1, 1, 1, 0, 0],
      x: [56, 8, 0, 0, 32, 56],
      y: [-40, -6, 0, 0, -24, -40],
      rotateZ: [14, 2, 0, 0, 8, 14],
      rotateY: [-24, -4, 0, 0, -14, -24],
      scale: [0.82, 1.03, 1, 1, 0.9, 0.82],
      dotTimes: [0, 0.12, 0.78, 0.94, 1],
      dotOpacity: [0.3, 1, 1, 0.3, 0.3],
    },
    {
      id: 'meem',
      label: 'م',
      src: `${baseUrl}amal-slice-meem.png`,
      times: [0, 0.10, 0.26, 0.38, 0.78, 0.92, 1],
      opacity: [0, 0, 1, 1, 1, 0, 0],
      x: [8, 8, 2, 0, 0, 4, 8],
      y: [58, 58, 6, 0, 0, 36, 58],
      rotateZ: [-8, -8, -1, 0, 0, -5, -8],
      rotateY: [18, 18, 2, 0, 0, 10, 18],
      scale: [0.82, 0.82, 1.03, 1, 1, 0.9, 0.82],
      dotTimes: [0, 0.14, 0.28, 0.78, 0.94, 1],
      dotOpacity: [0.3, 0.3, 1, 1, 0.3, 0.3],
    },
    {
      id: 'lam',
      label: 'ل',
      src: `${baseUrl}amal-slice-lam.png`,
      times: [0, 0.22, 0.36, 0.48, 0.78, 0.92, 1],
      opacity: [0, 0, 1, 1, 1, 0, 0],
      x: [-58, -58, -6, 0, 0, -34, -58],
      y: [-26, -26, -3, 0, 0, -16, -26],
      rotateZ: [-15, -15, -2, 0, 0, -9, -15],
      rotateY: [24, 24, 3, 0, 0, 14, 24],
      scale: [0.82, 0.82, 1.03, 1, 1, 0.9, 0.82],
      dotTimes: [0, 0.24, 0.40, 0.78, 0.94, 1],
      dotOpacity: [0.3, 0.3, 1, 1, 0.3, 0.3],
    },
  ];

  const isDark = theme === 'dark';

  return (
    <div
      className="min-h-[100dvh] bg-[#f0f4f8] dark:bg-[#090d16] flex flex-col items-center justify-center relative overflow-hidden px-6 select-none"
      dir="rtl"
    >
      <IcyBackground />

      <div className="z-10 flex flex-col items-center justify-center text-center">
        <div
          className="relative flex flex-col items-center"
          style={{ perspective: '900px' }}
        >
          {/* هالة إضاءة خلفية تتجاوب مع اكتمال الكلمة */}
          <motion.div
            animate={{
              opacity: [0.25, 0.7, 0.35],
              scale: [0.88, 1.08, 0.88],
            }}
            transition={{ duration: cycleDuration, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute -inset-x-10 -inset-y-4 rounded-full bg-gradient-to-r from-blue-600/20 via-indigo-500/20 to-sky-400/20 blur-3xl pointer-events-none"
          />

          {/* مسرح تقطيع وتجميع صورة «عمل» ثلاثية الأبعاد */}
          <div
            className="relative w-[248px] sm:w-[304px] aspect-[745/607] select-none"
            style={{ transformStyle: 'preserve-3d' }}
            aria-label="عمل"
          >
            {slices.map((slice) => (
              <motion.img
                key={slice.id}
                src={slice.src}
                alt={slice.label}
                draggable={false}
                loading="eager"
                decoding="async"
                animate={{
                  opacity: slice.opacity,
                  x: slice.x,
                  y: slice.y,
                  rotateZ: slice.rotateZ,
                  rotateY: slice.rotateY,
                  scale: slice.scale,
                }}
                transition={{
                  duration: cycleDuration,
                  times: slice.times,
                  repeat: Infinity,
                  ease: [0.22, 1, 0.36, 1],
                }}
                style={{
                  filter: isDark
                    ? 'brightness(1.14) drop-shadow(0 16px 24px rgba(0, 0, 0, 0.85)) drop-shadow(0 0 14px rgba(59, 130, 246, 0.32))'
                    : 'drop-shadow(0 12px 20px rgba(15, 23, 42, 0.22))',
                }}
                className="absolute inset-0 w-full h-full object-contain pointer-events-none will-change-transform"
              />
            ))}

            {/* طبقة الالتحام الموحد وإبراز الظل الكامل بعد اجتماع الحروف الثلاثة */}
            <motion.img
              src={`${baseUrl}amal-wordmark-3d.png`}
              alt="شعار عمل ثلاثي الأبعاد"
              draggable={false}
              loading="eager"
              decoding="async"
              animate={{
                opacity: [0, 0, 1, 1, 0, 0],
                scale: [0.98, 0.98, 1.02, 1, 0.97, 0.98],
              }}
              transition={{
                duration: cycleDuration,
                times: [0, 0.38, 0.48, 0.76, 0.88, 1],
                repeat: Infinity,
                ease: [0.22, 1, 0.36, 1],
              }}
              style={{
                filter: isDark
                  ? 'brightness(1.18) drop-shadow(0 18px 28px rgba(0, 0, 0, 0.92)) drop-shadow(0 0 18px rgba(59, 130, 246, 0.38))'
                  : 'drop-shadow(0 16px 24px rgba(15, 23, 42, 0.28)) drop-shadow(0 4px 10px rgba(37, 99, 235, 0.16))',
              }}
              className="absolute inset-0 w-full h-full object-contain pointer-events-none will-change-transform"
            />
          </div>

          {/* شريط خط الأساس التفاعلي الذي يمتد مع اكتمال التجميع */}
          <div className="w-44 sm:w-52 h-1.5 bg-slate-200/80 dark:bg-slate-800/80 rounded-full overflow-hidden shadow-inner mt-2 p-[1px]">
            <motion.div
              animate={{
                scaleX: [0, 0.34, 0.68, 1, 1, 0],
                opacity: [0.6, 1, 1, 1, 0.4, 0],
              }}
              transition={{
                duration: cycleDuration,
                times: [0, 0.16, 0.32, 0.48, 0.82, 1],
                repeat: Infinity,
                ease: 'easeInOut',
              }}
              style={{ transformOrigin: 'right center' }}
              className="w-full h-full rounded-full bg-gradient-to-l from-[#0a66c2] via-blue-500 to-sky-400"
            />
          </div>

          {/* مؤشرات تتبع الحروف الثلاثة */}
          <div className="flex items-center gap-2.5 mt-4" dir="rtl">
            {slices.map((item) => (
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
                className="w-6 h-6 rounded-lg bg-white/85 dark:bg-slate-800/90 border border-blue-200/70 dark:border-blue-800/60 shadow-xs flex items-center justify-center text-[11px] font-black text-[#0a66c2] dark:text-blue-300"
              >
                {item.label}
              </motion.div>
            ))}
          </div>
        </div>

        {/* العنوان والنص الفرعي */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.1 }}
          className="mt-5 space-y-1.5"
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
