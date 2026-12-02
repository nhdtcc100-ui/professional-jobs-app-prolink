import React, { useState, useRef } from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'motion/react';
import { useAppContext } from '../../contexts/AppContext';

export type BrandLogoSize = 'xs' | 'sm' | 'md' | 'lg' | 'hero' | 'xl';

interface BrandLogo3DProps {
  size?: BrandLogoSize;
  /** استدعاء عند انتهاء حركة الضغط (مثلاً للانتقال إلى صفحة عن المنصة) */
  onActivate?: () => void;
  /** تحميل مسبق للصفحة عند لمس/تمرير المؤشر */
  onPreload?: () => void;
  /** تفعيل الطفو ثلاثي الأبعاد الهادئ (مناسب لصفحة عن المنصة وشاشة الدخول) */
  floating?: boolean;
  /** التباين فوق خلفية داكنة/متدرجة مثل ترويسة صفحة عن المنصة */
  onGradientHero?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<BrandLogoSize, string> = {
  xs: 'w-5 h-5',
  sm: 'w-11 h-11',
  md: 'w-14 h-14',
  lg: 'w-20 h-20',
  hero: 'w-24 h-24 sm:w-28 sm:h-28',
  xl: 'w-28 h-28 sm:w-32 sm:h-32',
};

/**
 * شعار المنصة ثلاثي الأبعاد (حقيبة عمل من 2.jpeg بشفافية كاملة)
 * - خالٍ من أي خلفية مستطيلة أو لونية متداخلة مع ثيمات التطبيق (Light / Dark / Khaki).
 * - يدعم العمق الثلاثي الأبعاد التفاعلي مع المؤشر وحركة دوران وانطلاق سلسة عند النقر.
 */
export const BrandLogo3D: React.FC<BrandLogo3DProps> = ({
  size = 'md',
  onActivate,
  onPreload,
  floating = false,
  onGradientHero = false,
  className = '',
}) => {
  const { theme } = useAppContext();
  const baseUrl = import.meta.env.BASE_URL || './';
  const [imgFailed, setImgFailed] = useState(false);
  const [isLaunching, setIsLaunching] = useState(false);
  const timerRef = useRef<number | null>(null);

  // إمالة ثلاثية الأبعاد تستجيب لحركة المؤشر بدون أي تأثير على الخلفية
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const smoothRotateY = useSpring(useTransform(pointerX, [-0.5, 0.5], [-16, 16]), {
    stiffness: 260,
    damping: 20,
  });
  const smoothRotateX = useSpring(useTransform(pointerY, [-0.5, 0.5], [14, -14]), {
    stiffness: 260,
    damping: 20,
  });

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    pointerX.set(nx);
    pointerY.set(ny);
  };

  const handlePointerLeave = () => {
    pointerX.set(0);
    pointerY.set(0);
  };

  const handleTrigger = (e: React.MouseEvent | React.KeyboardEvent) => {
    if (!onActivate) return;
    e.preventDefault();
    if (isLaunching) return;

    onPreload?.();
    setIsLaunching(true);

    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setIsLaunching(false);
      onActivate();
    }, 280);
  };

  const isDark = theme === 'dark';
  const dropShadowFilter = onGradientHero
    ? 'drop-shadow(0 14px 24px rgba(0, 0, 0, 0.44)) drop-shadow(0 0 14px rgba(255, 255, 255, 0.20))'
    : isDark
    ? 'drop-shadow(0 8px 14px rgba(0, 0, 0, 0.78)) drop-shadow(0 0 10px rgba(59, 130, 246, 0.28))'
    : 'drop-shadow(0 6px 10px rgba(15, 23, 42, 0.24))';

  return (
    <div
      role={onActivate ? 'button' : undefined}
      tabIndex={onActivate ? 0 : undefined}
      aria-label={onActivate ? 'معلومات عن عمل' : 'شعار عمل'}
      onMouseEnter={() => onPreload?.()}
      onPointerDown={() => onPreload?.()}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onClick={onActivate ? handleTrigger : undefined}
      onKeyDown={
        onActivate
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') handleTrigger(e);
            }
          : undefined
      }
      style={{ perspective: '760px' }}
      className={`relative inline-flex items-center justify-center shrink-0 select-none bg-transparent ${
        SIZE_CLASSES[size]
      } ${onActivate ? 'cursor-pointer focus:outline-none' : ''} ${className}`}
    >
      {/* موجة ضوئية دائرية محايدة عند النقر لدخول عن المنصة */}
      {isLaunching && (
        <motion.span
          initial={{ scale: 0.7, opacity: 0.75 }}
          animate={{ scale: 2.05, opacity: 0 }}
          transition={{ duration: 0.34, ease: 'easeOut' }}
          className="absolute inset-0 rounded-full border-2 border-blue-500/70 dark:border-sky-400/70 pointer-events-none"
        />
      )}

      {/* حاوية العمق ثلاثي الأبعاد بدون أي خلفية مربعة */}
      <motion.div
        style={{
          rotateX: isLaunching ? 10 : smoothRotateX,
          rotateY: isLaunching ? undefined : smoothRotateY,
          transformStyle: 'preserve-3d',
        }}
        animate={
          isLaunching
            ? {
                scale: [1, 0.86, 1.22, 1.05],
                rotateY: [0, -24, 360],
                rotateZ: [0, -8, 6, 0],
              }
            : floating
            ? {
                y: [0, -5, 0],
                rotateY: [-4, 4, -4],
              }
            : { scale: 1, rotateY: 0, rotateZ: 0 }
        }
        transition={
          isLaunching
            ? { duration: 0.32, ease: [0.22, 1, 0.36, 1] }
            : floating
            ? { duration: 4.2, repeat: Infinity, ease: 'easeInOut' }
            : { type: 'spring', stiffness: 320, damping: 22 }
        }
        whileHover={onActivate ? { scale: 1.1 } : undefined}
        whileTap={onActivate ? { scale: 0.9 } : undefined}
        className="relative w-full h-full flex items-center justify-center will-change-transform bg-transparent"
      >
        {!imgFailed ? (
          <img
            src={`${baseUrl}logo.png`}
            alt="شعار عمل"
            draggable={false}
            onError={() => setImgFailed(true)}
            style={{ filter: dropShadowFilter }}
            className="w-full h-full object-contain pointer-events-none select-none bg-transparent"
          />
        ) : (
          <div className="w-full h-full rounded-2xl bg-gradient-to-br from-[#1e4fd9] to-[#0a2463] flex items-center justify-center shadow-lg">
            <span className="text-white font-black text-xl leading-none">ع</span>
          </div>
        )}
      </motion.div>
    </div>
  );
};
