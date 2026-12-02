import React, { useState } from 'react';
import { motion } from 'motion/react';
import { IcyBackground } from '../layout/IcyBackground';
import { useAppContext } from '../../contexts/AppContext';

/**
 * شاشة الانتظار والتحميل الأولية لمنصة «عمل»
 * تعرض شعار المنصة ثلاثي الأبعاد (logo.png — الحقيبة وشعار عمل من 2.jpeg)
 * بحركة دوران وإمالة وطفو ثلاثية الأبعاد سلسة مع ظل أرضي ديناميكي دون أي تداخل في الخلفيات.
 */
export const AmalSplashLoader: React.FC = () => {
  const { theme } = useAppContext();
  const baseUrl = import.meta.env.BASE_URL || './';
  const [imgFailed, setImgFailed] = useState(false);
  const cycleDuration = 2.4;
  const isDark = theme === 'dark';

  return (
    <div
      className="min-h-[100dvh] bg-[#f0f4f8] dark:bg-[#090d16] flex flex-col items-center justify-center relative overflow-hidden px-6 select-none"
      dir="rtl"
    >
      <IcyBackground />

      <div className="z-10 flex flex-col items-center justify-center text-center">
        {/* مسرح الشعار ثلاثي الأبعاد */}
        <div
          className="relative flex flex-col items-center justify-center py-4"
          style={{ perspective: '1100px' }}
        >
          {/* هالة إضاءة محيطة متناغمة مع الشعار */}
          <motion.div
            animate={{
              opacity: [0.3, 0.72, 0.3],
              scale: [0.88, 1.12, 0.88],
            }}
            transition={{ duration: cycleDuration, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute w-44 h-44 sm:w-52 sm:h-52 rounded-full bg-gradient-to-tr from-blue-600/25 via-indigo-500/20 to-cyan-400/25 blur-3xl pointer-events-none"
          />

          {/* حلقة مدارية ثلاثية الأبعاد مائلة تدور بهدوء حول المجسم */}
          <motion.div
            animate={{ rotateZ: [0, 360] }}
            transition={{ duration: 6.5, repeat: Infinity, ease: 'linear' }}
            style={{ transform: 'rotateX(72deg)' }}
            className="absolute w-44 h-44 sm:w-52 sm:h-52 rounded-full border border-dashed border-blue-500/30 dark:border-cyan-400/35 pointer-events-none"
          />

          {/* مجسم الشعار (2.jpeg) يتحرك بصورة ثلاثية الأبعاد حقيقية */}
          <motion.div
            animate={{
              y: [0, -11, 0],
              rotateY: [-22, 22, -22],
              rotateX: [7, -7, 7],
              rotateZ: [-2.5, 2.5, -2.5],
              scale: [0.97, 1.04, 0.97],
            }}
            transition={{
              duration: cycleDuration,
              repeat: Infinity,
              ease: 'easeInOut',
            }}
            style={{ transformStyle: 'preserve-3d' }}
            className="relative w-32 h-32 sm:w-40 sm:h-40 flex items-center justify-center will-change-transform bg-transparent"
          >
            {!imgFailed ? (
              <img
                src={`${baseUrl}logo.png`}
                alt="شعار منصة عمل"
                draggable={false}
                loading="eager"
                decoding="async"
                onError={() => setImgFailed(true)}
                style={{
                  filter: isDark
                    ? 'drop-shadow(0 18px 28px rgba(0, 0, 0, 0.88)) drop-shadow(0 0 18px rgba(56, 189, 248, 0.35))'
                    : 'drop-shadow(0 16px 24px rgba(15, 23, 42, 0.24)) drop-shadow(0 4px 10px rgba(37, 99, 235, 0.14))',
                }}
                className="w-full h-full object-contain pointer-events-none select-none bg-transparent"
              />
            ) : (
              <div className="w-24 h-24 rounded-3xl bg-gradient-to-br from-[#1e4fd9] to-[#0a2463] flex items-center justify-center shadow-2xl">
                <span className="text-white font-black text-3xl leading-none">ع</span>
              </div>
            )}
          </motion.div>

          {/* ظل أرضي ديناميكي يتقلص عند ارتفاع الشعار ويتسع عند هبوطه */}
          <motion.div
            animate={{
              scaleX: [1, 0.74, 1],
              opacity: [0.34, 0.16, 0.34],
            }}
            transition={{
              duration: cycleDuration,
              repeat: Infinity,
              ease: 'easeInOut',
            }}
            className="w-24 sm:w-28 h-3 mt-1 rounded-full bg-slate-900/50 dark:bg-black/75 blur-md pointer-events-none"
          />
        </div>

        {/* شريط التقدم الانسيابي */}
        <div className="w-44 sm:w-52 h-1.5 bg-slate-200/80 dark:bg-slate-800/80 rounded-full overflow-hidden shadow-inner mt-3 p-[1px]">
          <motion.div
            animate={{
              x: ['65%', '-65%', '65%'],
              scaleX: [0.45, 0.85, 0.45],
            }}
            transition={{
              duration: 1.6,
              repeat: Infinity,
              ease: 'easeInOut',
            }}
            className="w-full h-full rounded-full bg-gradient-to-l from-[#0a66c2] via-blue-500 to-cyan-400"
          />
        </div>

        {/* العنوان والنص الفرعي */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.08 }}
          className="mt-5 space-y-1.5"
        >
          <h2 className="text-lg sm:text-xl font-black text-slate-800 dark:text-white tracking-tight">
            منصة <span className="text-[#0a66c2] dark:text-sky-400">عمل</span> أولاً
          </h2>
          <p className="text-[11px] font-bold text-slate-400 dark:text-slate-500 tracking-wide">
            جاري تجهيز مساحتك المهنية...
          </p>
        </motion.div>
      </div>
    </div>
  );
};
