import React, { useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Home, Users, Briefcase, Globe, MessageSquare, Bell, ChevronDown, Crown, User as UserIcon, Shield, LogOut, Moon, Sun, Phone, Building2, Wrench, LogIn, Settings, Palette } from 'lucide-react';
import { NavbarItem, NavDropdownItem } from './';
import { AppUser, AppNotification } from '../../types';
import { useAppContext } from '../../contexts/AppContext';
import { preloadTab } from '../../lib/lazyPreload';

interface NavbarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  showNotifications: boolean;
  setShowNotifications: (show: boolean) => void;
  notifications: AppNotification[];
  appUser: AppUser | null;
  setSelectedProfile: (user: AppUser | null) => void;
  setIsEditingProfile: (editing: boolean) => void;
  toggleProRank: () => void;
  setShowAdmin: (show: boolean) => void;
  setIsSelectingRole: (selecting: boolean) => void;
  logout: () => void;
  theme?: 'light' | 'dark' | 'khaki';
  toggleTheme?: (e?: any) => void;
  /** ref مرسل للخارج لمعرفة موضع زر الجرس */
  bellButtonRef?: React.MutableRefObject<HTMLElement | null>;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  setActiveTab,
  searchQuery,
  setSearchQuery,
  showNotifications,
  setShowNotifications,
  notifications,
  appUser,
  setSelectedProfile,
  setIsEditingProfile,
  toggleProRank,
  setShowAdmin,
  setIsSelectingRole,
  logout,
  theme,
  toggleTheme,
  bellButtonRef,
}) => {
  const { unreadMessagesCount, pendingRequestsCount, unreadNotificationsCount, isGuestMode, canUseMessaging, canUseNetwork, canUseKhakiTheme } = useAppContext();
  // مراجع زر الإشعارات للديسكتوب والموبايل لاختيار الزر المرئي فعلياً
  const desktopBellRef = useRef<HTMLDivElement>(null);
  const mobileBellRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!bellButtonRef) return;
    const syncVisibleBellRef = () => {
      const mRect = mobileBellRef.current?.getBoundingClientRect();
      const dRect = desktopBellRef.current?.getBoundingClientRect();
      if (mRect && mRect.width > 0) {
        bellButtonRef.current = mobileBellRef.current;
      } else if (dRect && dRect.width > 0) {
        bellButtonRef.current = desktopBellRef.current;
      }
    };
    syncVisibleBellRef();
    window.addEventListener('resize', syncVisibleBellRef);
    return () => window.removeEventListener('resize', syncVisibleBellRef);
  }, [bellButtonRef, showNotifications, appUser?.id]);

  return (
    <nav
      className="sticky top-0 z-[100] bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border-b border-slate-100 dark:border-slate-800 shadow-sm transition-all duration-300"
      style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
    >
      {/* ─── Desktop / Tablet: 3-column grid so nav icons are truly centred ─── */}
      <div className="hidden md:grid grid-cols-3 items-center max-w-6xl mx-auto px-4 h-16">

        {/* Col 1 — Logo (right in RTL) */}
        <div className="flex items-center">
          <div
            className="relative group cursor-pointer"
            onMouseEnter={() => preloadTab('about')}
            onPointerDown={() => { setActiveTab('about'); setSearchQuery(''); setShowNotifications(false); }}
            onClick={(e) => { e.preventDefault(); setActiveTab('about'); setSearchQuery(''); }}
          >
            <div className="absolute inset-0 bg-blue-500 blur-2xl opacity-0 group-hover:opacity-30 transition-opacity animate-pulse" />
            <div className="relative flex items-center gap-2 md:gap-3">
              <div className="relative w-10 h-10 md:w-12 md:h-12 rounded-2xl shadow-2xl shadow-blue-200/50 group-hover:scale-110 group-hover:rotate-[6deg] transition-all active:scale-90 overflow-hidden border border-white/20 bg-gradient-to-br from-[#0a2463] via-[#1e4fd9] to-[#002d5b]">
                <img
                  src={`${import.meta.env.BASE_URL}logo.png`}
                  className="w-full h-full object-cover"
                  alt="عمل"
                  onError={(e) => {
                    const el = e.target as HTMLImageElement;
                    el.style.display = 'none';
                    const fb = el.parentElement?.querySelector('.logo-fallback') as HTMLElement;
                    if (fb) fb.style.display = 'flex';
                  }}
                />
                <div className="logo-fallback absolute inset-0 hidden items-center justify-center">
                  <span className="text-white font-black text-lg leading-none" style={{ fontFamily: 'Arial, sans-serif' }}>ع</span>
                </div>
                <div className="absolute inset-0 bg-gradient-to-tr from-white/0 via-white/10 to-white/0 opacity-0 group-hover:opacity-100 transition-opacity" />
              </div>
              <div className="hidden lg:flex flex-col">
                <div className="flex items-baseline gap-1">
                  <span className="text-xl font-black text-slate-900 dark:text-white leading-none tracking-tighter" style={{ fontFamily: 'Arial, sans-serif' }}>عمل</span>
                  <span className="text-sm font-black text-blue-600 dark:text-blue-400 leading-none tracking-tight">أولاً</span>
                </div>
                <p className="text-[7px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-[0.25em] mt-0.5">منصة عمل أولاً</p>
              </div>
            </div>
          </div>
        </div>

        {/* Col 2 — Main Nav Icons (perfectly centred) */}
        <div className="flex items-center justify-center gap-0.5 h-full">
          <NavbarItem
            icon={<Home size={22} />}
            label="الرئيسية"
            active={activeTab === 'home'}
            onPointerDown={() => { setActiveTab('home'); setSearchQuery(''); setShowNotifications(false); }}
            onClick={(e) => { e?.preventDefault(); setActiveTab('home'); setSearchQuery(''); }}
          />
          
          {/* Network Tab with Red Unread Badge */}
          {canUseNetwork && (
          <div className="relative h-full flex items-center">
            <NavbarItem
              icon={<Users size={22} />}
              label="شبكتي"
              active={activeTab === 'network'}
              onPointerDown={() => { setActiveTab('network'); setShowNotifications(false); }}
              onMouseEnter={() => preloadTab('network')}
              onClick={(e) => { e?.preventDefault(); setActiveTab('network'); }}
            />
            {pendingRequestsCount > 0 && (
              <span className="absolute top-3.5 right-1 min-w-[16px] h-4 px-1 bg-red-600 text-white font-black text-[9px] rounded-full animate-bounce pointer-events-none flex items-center justify-center border border-white dark:border-slate-800 shadow-md">
                {pendingRequestsCount > 9 ? '9+' : pendingRequestsCount}
              </span>
            )}
          </div>
          )}

          <NavbarItem
            icon={<Briefcase size={22} />}
            label="الوظائف"
            active={activeTab === 'jobs'}
            onPointerDown={() => { setActiveTab('jobs'); setShowNotifications(false); }}
            onMouseEnter={() => preloadTab('jobs')}
            onClick={(e) => { e?.preventDefault(); setActiveTab('jobs'); }}
          />
          {appUser?.isAdmin && (
            <NavbarItem
              icon={<Building2 size={22} />}
              label="الموارد"
              active={activeTab === 'erp'}
              onPointerDown={() => { setActiveTab('erp'); setShowNotifications(false); }}
              onMouseEnter={() => preloadTab('erp')}
              onClick={(e) => { e?.preventDefault(); setActiveTab('erp'); }}
            />
          )}
          {appUser?.isAdmin && (
            <NavbarItem
              icon={<Phone size={22} />}
              label="المكالمات"
              active={activeTab === 'calls'}
              onPointerDown={() => { setActiveTab('calls'); setShowNotifications(false); }}
              onClick={(e) => { e?.preventDefault(); setActiveTab('calls'); }}
            />
          )}
          <NavbarItem
            icon={<Globe size={22} />}
            label="الأخبار"
            active={activeTab === 'news'}
            onPointerDown={() => { setActiveTab('news'); setShowNotifications(false); }}
            onMouseEnter={() => preloadTab('news')}
            onClick={(e) => { e?.preventDefault(); setActiveTab('news'); }}
          />
          
          {/* Messages Tab with Red Unread Badge - admin-only until messaging is opened */}
          {!isGuestMode && appUser && canUseMessaging && (
            <div className="relative h-full flex items-center overflow-visible z-20">
              <NavbarItem
                icon={<MessageSquare size={22} />}
                label="الرسائل"
                active={activeTab === 'messages'}
                onPointerDown={() => setActiveTab('messages')}
                onClick={(e) => { e?.preventDefault(); setActiveTab('messages'); }}
              />
              {unreadMessagesCount > 0 && (
                <span className="absolute top-2.5 right-0.5 z-30 min-w-[18px] h-[18px] px-1 bg-red-600 text-white font-black text-[9px] rounded-full animate-bounce pointer-events-none flex items-center justify-center border-2 border-white dark:border-slate-800 shadow-lg">
                  {unreadMessagesCount > 9 ? '9+' : unreadMessagesCount}
                </span>
              )}
            </div>
          )}

          {/* Notifications Tab - only for logged in members */}
          {!isGuestMode && appUser && (
            <div
              ref={desktopBellRef}
              className="relative h-full flex items-center overflow-visible z-20"
            >
              <NavbarItem
                icon={<Bell size={22} />}
                label="الإشعارات"
                active={showNotifications}
                onClick={(e) => {
                  e?.preventDefault();
                  if (bellButtonRef && desktopBellRef.current) {
                    bellButtonRef.current = desktopBellRef.current;
                  }
                  setShowNotifications(!showNotifications);
                }}
              />
              {unreadNotificationsCount > 0 && (
                <span className="absolute top-2.5 right-0.5 z-30 min-w-[18px] h-[18px] px-1 notif-badge-premium text-[9px] rounded-full animate-bounce pointer-events-none flex items-center justify-center border-2 border-white dark:border-slate-800 shadow-lg">
                  {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Col 3 — Profile Dropdown (left in RTL) */}
        {/* Col 3 — Profile Dropdown / Login Button */}
        <div className="flex items-center justify-end h-full">
          {appUser ? (
            <div className="relative group">
              <div
                className="flex items-center gap-2 p-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-xl transition-all cursor-pointer"
                onClick={() => { setSelectedProfile(null); setIsEditingProfile(false); setActiveTab('profile'); }}
              >
                <img
                  src={appUser?.avatar || `https://ui-avatars.com/api/?name=${appUser?.name || 'User'}&background=random`}
                  className="w-9 h-9 rounded-xl border-2 border-white dark:border-slate-700 shadow-sm object-cover"
                  alt="Profile"
                  referrerPolicy="no-referrer"
                />
                <div className="hidden lg:block text-right">
                  <p className="text-[10px] font-black text-slate-800 dark:text-white leading-none">{appUser?.name}</p>
                  <p className="text-[8px] text-blue-600 dark:text-blue-400 font-black uppercase mt-1">
                    {appUser?.role === 'employer' ? 'صاحب عمل' : appUser?.role === 'freelancer' ? 'عمل حر' : 'باحث'}
                  </p>
                </div>
                <ChevronDown size={14} className="text-slate-400 dark:text-slate-500" />
              </div>

              {/* Dropdown */}
              <div className="absolute top-full left-0 mt-2 hidden group-hover:block transition-all py-2 z-[60]">
                <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-2xl shadow-2xl p-3 w-60 backdrop-blur-xl ring-1 ring-black/5">
                  <div
                    className="p-2 mb-2 bg-slate-50 dark:bg-slate-700/50 rounded-xl cursor-pointer"
                    onMouseEnter={() => preloadTab('profile')}
                    onPointerDown={() => { setSelectedProfile(null); setActiveTab('profile'); }}
                    onClick={(e) => { e.preventDefault(); setSelectedProfile(null); setActiveTab('profile'); }}
                  >
                    <p className="font-black text-xs text-slate-800 dark:text-white">{appUser?.name}</p>
                    <p className="text-[9px] text-slate-400 font-bold truncate">{appUser?.email}</p>
                  </div>
                  <NavDropdownItem icon={<Crown size={14} className="text-amber-500" />} label={appUser?.isPro ? 'عضوية النخبة' : 'ترقية للحساب الذهبي'} onClick={toggleProRank} color="text-amber-600" />
                  <NavDropdownItem
                    icon={<UserIcon size={14} />}
                    label="الملف الشخصي"
                    onClick={() => { setSelectedProfile(null); setIsEditingProfile(false); setActiveTab('profile'); }}
                  />
                  <NavDropdownItem
                    icon={<Settings size={14} />}
                    label="الإعدادات"
                    onClick={() => { setActiveTab('settings'); }}
                  />
                  {toggleTheme && (
                    <NavDropdownItem
                      icon={theme === 'light' ? <Moon size={14} className="text-indigo-500" /> : theme === 'dark' ? (canUseKhakiTheme ? <Palette size={14} className="text-lime-600" /> : <Sun size={14} className="text-amber-500" />) : <Sun size={14} className="text-amber-500" />}
                      label={theme === 'light' ? 'الوضع الليلي 🌙' : theme === 'dark' ? (canUseKhakiTheme ? 'الثيم الكاكي 🎨' : 'الوضع الفاتح ☀️') : 'الوضع الفاتح ☀️'}
                      onClick={toggleTheme}
                    />
                  )}
                  {appUser?.isAdmin && (
                    <NavDropdownItem icon={<Shield size={14} className="text-blue-600" />} label="لوحة التحكم العليا" onClick={() => setShowAdmin(true)} color="text-blue-700" />
                  )}
                  <div className="border-t border-slate-50 dark:border-slate-700 my-1.5" />
                  <NavDropdownItem icon={<LogOut size={14} />} label="تسجيل الخروج" onClick={logout} color="text-red-500" />
                </div>
              </div>
            </div>
          ) : (
            <button
              onClick={() => window.dispatchEvent(new CustomEvent('prolink:exitGuestMode'))}
              className="flex items-center gap-1.5 px-4 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-black text-xs rounded-xl shadow-md shadow-blue-500/20 transition-all active:scale-95"
            >
              <LogIn size={14} />
              <span>تسجيل الدخول</span>
            </button>
          )}
        </div>
      </div>

      {/* ─── Mobile ─── */}
      <div className="md:hidden flex items-center justify-between px-3 h-16">
        {/* Logo */}
        <div
          className="relative group cursor-pointer shrink-0"
          onClick={() => { setActiveTab('about'); setSearchQuery(''); }}
        >
          <div className="relative w-10 h-10 rounded-2xl shadow-lg overflow-hidden bg-gradient-to-br from-[#0a2463] via-[#1e4fd9] to-[#002d5b]">
            <img src={`${import.meta.env.BASE_URL}logo.png`} className="w-full h-full object-cover" alt="عمل"
              onError={(e) => {
                const el = e.target as HTMLImageElement; el.style.display = 'none';
                const fb = el.parentElement?.querySelector('.logo-fallback') as HTMLElement;
                if (fb) fb.style.display = 'flex';
              }}
            />
            <div className="logo-fallback absolute inset-0 hidden items-center justify-center">
              <span className="text-white font-black text-lg">ع</span>
            </div>
          </div>
        </div>

        {/* Mobile right: Theme + Bell + Avatar or Login */}
        <div className="flex items-center gap-2 shrink-0">
          {toggleTheme && (
            <button
              type="button"
              onClick={(e) => toggleTheme(e)}
              className="p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-2xl transition-all border border-slate-100/80 dark:border-slate-700/60 active:scale-90 cursor-pointer flex items-center justify-center"
              title={theme === 'light' ? 'الوضع الليلي' : theme === 'dark' ? (canUseKhakiTheme ? 'الثيم الكاكي' : 'الوضع الفاتح') : 'الوضع الفاتح'}
              aria-label="تغيير الثيم"
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={theme || 'light'}
                  initial={{ rotate: -45, scale: 0.6, opacity: 0 }}
                  animate={{ rotate: 0, scale: 1, opacity: 1 }}
                  exit={{ rotate: 45, scale: 0.6, opacity: 0 }}
                  transition={{ duration: 0.18 }}
                  className="flex items-center justify-center"
                >
                  {theme === 'light' ? (
                    <Moon size={18} className="text-indigo-600" />
                  ) : theme === 'dark' ? (
                    canUseKhakiTheme ? (
                      <Palette size={18} className="text-lime-600" />
                    ) : (
                      <Sun size={18} className="text-amber-500" />
                    )
                  ) : (
                    <Sun size={18} className="text-amber-600" />
                  )}
                </motion.span>
              </AnimatePresence>
            </button>
          )}
          {appUser ? (
            <>
              <div className="relative">
                <button
                  ref={mobileBellRef}
                  type="button"
                  onClick={(e) => {
                    if (bellButtonRef) {
                      bellButtonRef.current = e.currentTarget;
                    }
                    setShowNotifications(!showNotifications);
                  }}
                  aria-label="الإشعارات"
                  className={`p-2.5 rounded-2xl transition-all border active:scale-90 cursor-pointer ${
                    showNotifications
                      ? 'bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-700/60 shadow-xs'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 border-slate-100/80 dark:border-slate-700/60'
                  }`}
                >
                  <Bell size={18} />
                </button>
                {unreadNotificationsCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 notif-badge-premium text-[8px] rounded-full shadow-md animate-pulse pointer-events-none">
                    {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
                  </span>
                )}
              </div>
              <div
                className="relative group cursor-pointer"
                onClick={() => { setSelectedProfile(null); setActiveTab('profile'); }}
              >
                <div className="absolute -inset-1 bg-gradient-to-tr from-blue-600 to-indigo-600 rounded-2xl blur opacity-20 group-active:opacity-40 transition-opacity" />
                <img
                  src={appUser?.avatar || `https://ui-avatars.com/api/?name=${appUser?.name || 'User'}&background=random`}
                  className="relative w-9 h-9 rounded-2xl border-2 border-white shadow-md object-cover hover:scale-105 transition-transform"
                  alt="Profile"
                  referrerPolicy="no-referrer"
                />
              </div>
            </>
          ) : (
            <button
              onClick={() => window.dispatchEvent(new CustomEvent('prolink:exitGuestMode'))}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white font-black text-[11px] rounded-xl shadow-sm active:scale-95 transition-all"
            >
              <LogIn size={13} />
              <span>دخول</span>
            </button>
          )}
        </div>
      </div>
    </nav>
  );
};
