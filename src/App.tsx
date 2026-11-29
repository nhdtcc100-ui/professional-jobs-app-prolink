import React, { useState, useEffect, useRef, Suspense, lazy, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import {
  loadMissionsView,
  loadNetworkView,
  loadNewsView,
  loadGroupsView,
  loadAdminDashboard,
  loadERPView,
  loadAboutPage,
  loadProfilePage,
  loadServicesView,
  loadSettingsPage,
  preloadTab
} from './lib/lazyPreload';
import { Briefcase, Phone, PhoneOff, RefreshCw, MessageSquare, Shield, ChevronDown } from 'lucide-react';
import { supabase } from './lib/supabase';
import { Post, Job, AppUser } from './types';
import { SkeletonPostCard } from './components/ui';
import { 
  ToastContainer, ProfileModal, PostTransmissionCard, AuthView,
  PostBox, NewsCarousel, SearchView, ApplyJobModal, QuickShareJobModal, RelocateModal,
  OnboardingModal, useOnboarding, CallingOverlay, PostNewsCard, PostDetailModal,
  EmailVerificationScreen, DetailFeedPage, EditPostModal
} from './components/features';
import { SmartJobBanner } from './components/features/SmartJobBanner';
import { mapProfile, useAppContext } from './contexts/AppContext';
import { IcyBackground, HomeSidebar, IntelligenceCenter, NotificationPanel, GlobalPostModal, MobileNav, Navbar } from './components/layout';
import { callService } from './lib/services/callService';
import { WebRTCService } from './lib/services/webRTCService';
import { profileService } from './lib/services/profileService';
import { JobDetailModal } from './components/features/missions/JobDetailModal';
import { JobPostForm } from './components/features/missions/JobPostForm';
import { JobCard } from './components/features/missions/JobCard';
import { EditJobModal } from './components/features/missions/EditJobModal';
import { CallsView } from './components/features';
import { jobService } from './lib/services/jobService';
import { AlertBanner } from './components/features/security/AlertBanner';
import { SecurityAlertToast } from './components/features/security/SecurityAlertToast';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { RecedeCard } from './components/common/RecedeCard';
import { GuestBanner } from './components/common/GuestBanner';
import { isJobPoster, canUserPostAndInteract } from './lib/utils/roleUtils';
import { JobCategoriesCard } from './components/features/missions/JobCategoriesCard';
import { HomeServicesSection } from './components/features/services/HomeServicesSection';
import { getJobCategory, isJobInCategory, isJobActive } from './lib/utils/jobCategoryUtils';
import { useMobileBackButton } from './lib/hooks/useMobileBackButton';

declare global {
  interface Window {
    pendingPeerCall: any;
    onCallClosed?: () => void;
    quickShareJob?: (job: Job) => void;
    viewJobDetails?: (jobId: string) => void;
    refreshApplications?: () => void;
  }
}

import { MessagingView } from './components/features/MessagingView';
import { ContactMenuHost } from './components/ui/ContactMenu';
import { FeatureLocked } from './components/ui/FeatureLocked';

// 🚀 Lazy-loaded heavy feature views (integrated with preloadTab)
const MissionsView    = lazy(() => loadMissionsView().then(m => ({ default: m.MissionsView })));
const NetworkView     = lazy(() => loadNetworkView().then(m => ({ default: m.NetworkView })));
const NewsView        = lazy(() => loadNewsView().then(m => ({ default: m.NewsView })));
const GroupsView      = lazy(() => loadGroupsView().then(m => ({ default: m.GroupsView })));
const AdminDashboard  = lazy(() => loadAdminDashboard().then(m => ({ default: m.AdminDashboard })));
const ERPView         = lazy(() => loadERPView().then(m => ({ default: m.ERPView })));
const AboutPage       = lazy(() => loadAboutPage().then(m => ({ default: m.AboutPage })));
const ProfilePage     = lazy(() => loadProfilePage().then(m => ({ default: m.ProfilePage })) as any);
const ServicesView    = lazy(() => loadServicesView().then(m => ({ default: m.ServicesView })));
const SettingsPage    = lazy(() => loadSettingsPage().then(m => ({ default: m.SettingsPage })));

// Fallback spinner for Suspense
const TabSkeleton = () => (
  <div className="space-y-4 pt-2">
    {[...Array(3)].map((_, i) => <SkeletonPostCard key={i} />)}
  </div>
);

function App() {
  const {
    user, appUser, loading, authLoading, authMode, setAuthMode,
    pendingEmailVerification, setPendingEmailVerification,
    posts, setPosts, hasMorePosts, isLoadingMorePosts, loadMorePosts, jobs, setJobs, allUsers, connections, notifications, messages, reports,
    activeTab, setActiveTab, searchQuery, setSearchQuery,
    canUseMessaging, canUseGroups, canUseNetwork,
    selectedProfile, setSelectedProfile, isEditingProfile, setIsEditingProfile,
    toasts, showNotifications, setShowNotifications, showAdmin, setShowAdmin,
    selectedChat, setSelectedChat,
    selectedGroup, setSelectedGroup,
    addToast, handleGoogleLogin, handleEmailLogin, handleEmailSignUp, handlePhoneAuth, logout,
    handleApplyJob, setAppUser, handleSyncSignal, handleAcceptSync,
    handleAcceptConnection, handleRejectConnection,
    handleLike, handleDislike, handleAddComment, handleEchoPost, handleDeletePost, handleDeleteJob, handleRelocateToUser, toggleProRank,
    setNotifications, readNotifIds, setReadNotifIds, setAllUsers, setMessages,
    authEmail, setAuthEmail, authPhone, setAuthPhone, authName, setAuthName, authPassword, setAuthPassword,
    myGroups, fetchMyGroups, allGroups, fetchGroups,
    isPublishingArticle,
    isEditingApp,
    theme, toggleTheme, refreshData,
    isGuestMode, enterGuestMode, exitGuestMode,
  } = useAppContext();

  // ⚡ Keep-alive visited tabs tracker for instant navigation and scroll preservation
  const [visitedTabs, setVisitedTabs] = useState<Record<string, boolean>>({ [activeTab || 'home']: true });

  useEffect(() => {
    if (activeTab && !visitedTabs[activeTab]) {
      setVisitedTabs(prev => ({ ...prev, [activeTab]: true }));
    }
  }, [activeTab, visitedTabs]);

  useEffect(() => {
    if (isGuestMode || appUser) void fetchGroups();
  }, [isGuestMode, appUser?.id]);

  // ── خروج وضع الزائر تلقائياً عند تسجيل الدخول ──
  useEffect(() => {
    if (user && isGuestMode) {
      exitGuestMode();
    }
  }, [user, isGuestMode, exitGuestMode]);

  // ── requireAuth: يجب أن يكون هنا (قبل أي early return) لاحترام Rules of Hooks ──
  const requireAuth = useCallback((message?: string) => {
    if (!appUser) {
      addToast(message || 'سجّل الدخول للتفاعل مع المحتوى 🔒', 'error');
      return false;
    }
    return true;
  }, [appUser, addToast]);

  const [isApplying, setIsApplying] = useState(false);
  const [applyingJob, setApplyingJob] = useState<Job | null>(null);
  const [sharingJob, setSharingJob] = useState<Job | null>(null);
  const [cvCoverLetter, setCvCoverLetter] = useState('');
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [showPostFormGlobal, setShowPostFormGlobal] = useState(false);
  const [sharedPost, setSharedPost] = useState<Post | null>(null);
  const [relocatingPost, setRelocatingPost] = useState<Post | null>(null);
  const [isUploadingCv, setIsUploadingCv] = useState(false);
  const [cvExperience, setCvExperience] = useState('');
  const [cvEducation, setCvEducation] = useState('');
  const [cvExperiences, setCvExperiences] = useState<any[]>([]);
  const [cvFileObj, setCvFileObj] = useState<File | null>(null);
  const [applySuccess, setApplySuccess] = useState(false);
  const [editingFeedJob, setEditingFeedJob] = useState<Job | null>(null);
  const [editingFeedPost, setEditingFeedPost] = useState<Post | null>(null);
  const [isRefreshingFeed, setIsRefreshingFeed] = useState(false);
  const [jobToDeleteFromFeed, setJobToDeleteFromFeed] = useState<string | null>(null);
  const [deletingFeedJob, setDeletingFeedJob] = useState(false);
  const [detailFeed, setDetailFeed] = useState<{
    type: 'job' | 'news' | 'post';
    items: any[];
    initialIndex: number;
  } | null>(null);

  const [activeCall, setActiveCall] = useState<{
    id?: string;
    user: any;
    type: 'incoming' | 'outgoing' | 'active';
    show: boolean;
    isExpanded: boolean;
    callMode: 'voice' | 'video';
  } | null>(null);

  // 💼 Page View state for posting a job
  const [pageJobFormData, setPageJobFormData] = useState({
    title: '', company: appUser?.companyName || '', description: '', requirements: '',
    location: '', salary: '', jobType: 'دوام كامل', category: '', working_hours: '', imageUrl: '', is_active: true
  });
  const [isPostingJobPage, setIsPostingJobPage] = useState(false);
  const [selectedJobCategory, setSelectedJobCategory] = useState<string>('الكل');

  // ⚡ تغذية مدمجة ومفلترة ومخزنة مؤقتاً عبر useMemo لمنح سرعة فائقة 60FPS عند التنقل بين أقسام الوظائف
  const memoizedCombinedFeed = useMemo(() => {
    const filteredFeedJobs = selectedJobCategory === 'الكل'
      ? jobs
      : jobs.filter(j => isJobInCategory(j, selectedJobCategory));

    const feedPosts = selectedJobCategory === 'الكل'
      ? posts
      : (selectedJobCategory === 'أخبار' ? posts : []);

    return [
      ...feedPosts.map(p => ({ ...p, feedType: 'post' as const })),
      ...filteredFeedJobs.map(j => ({ ...j, feedType: 'job' as const, timestamp: j.postedAt }))
    ].sort((a, b) => {
      const dateA = a.timestamp?.toDate ? a.timestamp.toDate() : new Date();
      const dateB = b.timestamp?.toDate ? b.timestamp.toDate() : new Date();
      return dateB.getTime() - dateA.getTime();
    });
  }, [jobs, posts, selectedJobCategory]);

  // 🚀 تقطيع شرائحي ذكي (Feed Windowing): رسم أول 10 عناصر ثم زيادة تدريجية 10 عناصر أثناء التمرير
  const [feedVisibleCount, setFeedVisibleCount] = useState<number>(10);
  const feedObserverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setFeedVisibleCount(10);
  }, [selectedJobCategory]);

  const feedIncludesPosts = selectedJobCategory === 'الكل' || selectedJobCategory === 'أخبار';
  const canFetchOlderPosts = feedIncludesPosts && hasMorePosts;

  // ⚡ Automatic scroll-based infinite loading for the feed
  useEffect(() => {
    if (activeTab !== 'home') return;
    const handleScroll = () => {
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 600) {
        if (feedVisibleCount < memoizedCombinedFeed.length) {
          setFeedVisibleCount(prev => Math.min(prev + 10, memoizedCombinedFeed.length));
        } else if (canFetchOlderPosts && !isLoadingMorePosts) {
          void loadMorePosts();
        }
      }
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [activeTab, memoizedCombinedFeed.length, feedVisibleCount, canFetchOlderPosts, isLoadingMorePosts, loadMorePosts]);

  useEffect(() => {
    if (activeTab !== 'home') return;
    const el = feedObserverRef.current;
    if (!el) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting) {
        if (feedVisibleCount < memoizedCombinedFeed.length) {
          setFeedVisibleCount(prev => Math.min(prev + 10, memoizedCombinedFeed.length));
        } else if (canFetchOlderPosts && !isLoadingMorePosts) {
          void loadMorePosts();
        }
      }
    }, { rootMargin: '400px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, [activeTab, feedVisibleCount, memoizedCombinedFeed.length, canFetchOlderPosts, isLoadingMorePosts, loadMorePosts]);

  const visibleFeedItems = useMemo(() => {
    return memoizedCombinedFeed.slice(0, feedVisibleCount);
  }, [memoizedCombinedFeed, feedVisibleCount]);

  const handlePostJobFromPage = async () => {
    if (!appUser) return;
    if (!isJobPoster(appUser)) {
      addToast('نشر الوظائف مخصص لأصحاب العمل والمؤسسات فقط 🚫', 'error');
      return;
    }
    if (appUser.isActive === false) {
      addToast('حسابك محظور ولا يمكنك نشر وظائف 🚫', 'error');
      return;
    }
    setIsPostingJobPage(true);
    try {
      const finalTitle = pageJobFormData.title.trim() || 'فرصة عمل جديدة';
      const finalCompany = pageJobFormData.company.trim() || appUser.companyName || appUser.name || 'مؤسسة معتمدة';
      const finalCategory = pageJobFormData.category?.trim() || 'أخرى';

      const postData = {
        title: finalTitle,
        company: finalCompany,
        description: pageJobFormData.description,
        requirements: pageJobFormData.requirements,
        location: pageJobFormData.location || appUser.location || 'عن بُعد',
        salary: pageJobFormData.salary,
        jobType: pageJobFormData.jobType,
        category: finalCategory,
        working_hours: pageJobFormData.working_hours,
        imageUrl: appUser.avatar || '',
        employer_id: appUser.id,
        is_active: true,
      };

      const { error } = await jobService.postJob(postData);
      if (error) throw error;

      addToast('🚀 تم نشر الوظيفة بنجاح!');
      setPageJobFormData({
        title: '', company: appUser?.companyName || '', description: '', requirements: '',
        location: '', salary: '', jobType: 'دوام كامل', category: '', working_hours: '', imageUrl: '', is_active: true
      });
      setActiveTab('home');
    } catch (e: any) {
      addToast('فشل النشر: ' + e.message, 'error');
    } finally {
      setIsPostingJobPage(false);
    }
  };

  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [selectedPostDetail, setSelectedPostDetail] = useState<Post | null>(null);
  const [selectedJobDetail, setSelectedJobDetail] = useState<Job | null>(null);
  const [returnToJob, setReturnToJob] = useState<Job | null>(null);
  const [returnToDetailFeed, setReturnToDetailFeed] = useState<{
    type: 'job' | 'news' | 'post';
    items: any[];
    initialIndex: number;
    prevTab?: string;
  } | null>(null);
  // 🔙 يتذكر التبويب السابق قبل فتح الملف الشخصي من سوق الخدمات أو غيرها
  const [profileReturnTab, setProfileReturnTab] = useState<string>('home');
  const [returnToServiceUser, setReturnToServiceUser] = useState<any | null>(null);
  const [initialJobForMissions, setInitialJobForMissions] = useState<Job | null>(null);
  // 🔙 العودة لطلبات التوظيف عند الضغط على الرجوع من الملف الشخصي الذي فُتح من طلب توظيف
  const [returnToApplications, setReturnToApplications] = useState<{
    subTab: 'requests' | 'sent';
    appId?: string;
  } | null>(null);
  const webRTCServiceRef = useRef<WebRTCService | null>(null);
  
  // 💓 Presence Heartbeat: Update 'last_seen_at' every 60 seconds
  useEffect(() => {
    if (!appUser?.id) return;
    
    const updatePresence = () => {
      profileService.updateProfile(appUser.id, { 
        last_seen_at: new Date().toISOString() 
      }).catch(err => {
        console.warn("Presence update skipped:", err.message || "Column missing");
      });
    };

    updatePresence(); // Initial update
    const heartbeat = setInterval(updatePresence, 60000);
    return () => clearInterval(heartbeat);
  }, [appUser?.id]);

  // 📱 Detect mobile vs desktop/iPad screen size
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' ? window.innerWidth < 768 : false);
  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // On all devices (Mobile, iPad, Desktop): opening a profile switches activeTab to 'profile' (page mode)
  useEffect(() => {
    if (selectedProfile) {
      setActiveTab('profile');
    }
  }, [selectedProfile, setActiveTab]);

  // 🛡️ Ensure opening MY OWN profile clears any residual visitor return banners & selectedProfile state
  useEffect(() => {
    if (activeTab === 'profile' && (!selectedProfile || selectedProfile.id === appUser?.id)) {
      if (selectedProfile && selectedProfile.id === appUser?.id) {
        setSelectedProfile(null);
      }
      setReturnToJob(null);
      setReturnToServiceUser(null);
      setReturnToDetailFeed(null);
      setReturnToApplications(null);
      setProfileReturnTab('home');
    }
  }, [activeTab, selectedProfile, appUser?.id, setSelectedProfile]);

  // 🔗 viewUserProfile event — dispatched by components to open a profile
  useEffect(() => {
    const handler = (e: Event) => {
      const userId = (e as CustomEvent).detail;
      const found = allUsers.find(u => u.id === userId);
      if (found) {
        setSelectedProfile(found);
        setActiveTab('profile');
      }
    };
    window.addEventListener('viewUserProfile', handler);
    return () => window.removeEventListener('viewUserProfile', handler);
  }, [allUsers, setSelectedProfile, setActiveTab]);

  // 🔙 استقبال حدث العودة للطلبات من ApplicationsTableView
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail as { subTab: 'sent' | 'requests'; appId?: string };
      if (detail) setReturnToApplications(detail);
    };
    window.addEventListener('prolink_set_return_to_applications', handler);
    return () => window.removeEventListener('prolink_set_return_to_applications', handler);
  }, []);



  const callTimeoutRef = useRef<any>(null);

  // ── Global Scroll Position Restoration on Tab Change ─────────────────
  const tabScrollPositions = useRef<Record<string, number>>({});
  const previousTabRef = useRef<string>(activeTab);

  useEffect(() => {
    // 1. Save scroll position of previous tab
    const prevTab = previousTabRef.current;
    if (prevTab) {
      tabScrollPositions.current[prevTab] = window.scrollY || document.documentElement.scrollTop || 0;
    }
    previousTabRef.current = activeTab;

    // 2. Restore scroll position of current tab
    const savedPos = tabScrollPositions.current[activeTab] ?? 0;
    requestAnimationFrame(() => {
      window.scrollTo({ top: savedPos, behavior: 'instant' });
    });

    try {
      document.body.style.overflow = '';
    } catch (_) {}
  }, [activeTab]);

  // Handle global tab change events (e.g. from Admin Panel)
  useEffect(() => {
    const handleSetTab = (e: any) => {
      if (e.detail) setActiveTab(e.detail);
    };
    window.addEventListener('setTab', handleSetTab);
    return () => window.removeEventListener('setTab', handleSetTab);
  }, [setActiveTab]);

  // Handle opening services market in Home feed from anywhere (e.g. sidebar/drawer)
  useEffect(() => {
    const handleOpenServices = () => {
      setActiveTab('home');
      setSelectedJobCategory('services');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    window.addEventListener('openServicesMarket', handleOpenServices);
    return () => window.removeEventListener('openServicesMarket', handleOpenServices);
  }, [setActiveTab]);

  // Handle guest mode exit from anywhere in the app (e.g. mobile drawer)
  useEffect(() => {
    const handleExit = () => exitGuestMode();
    window.addEventListener('prolink:exitGuestMode', handleExit);
    return () => window.removeEventListener('prolink:exitGuestMode', handleExit);
  }, [exitGuestMode]);

  // ── Call Timeout Logic (WhatsApp Style) ──────────────────────────────────
  useEffect(() => {
    if (activeCall?.type === 'outgoing' && activeCall.show) {
      // Set 45 second timeout
      callTimeoutRef.current = setTimeout(() => {
        if (activeCall.type === 'outgoing') {
          addToast('لا يوجد رد من الطرف الآخر', 'error');
          endCall();
        }
      }, 45000);
    } else {
      if (callTimeoutRef.current) {
        clearTimeout(callTimeoutRef.current);
        callTimeoutRef.current = null;
      }
    }
    return () => {
      if (callTimeoutRef.current) clearTimeout(callTimeoutRef.current);
    };
  }, [activeCall?.type, activeCall?.show]);

  const activeCallRef = useRef(activeCall);
  const ringtoneRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!appUser?.id) return;
    
    // Initialize WebRTC safely
    try {
      webRTCServiceRef.current = new WebRTCService(appUser.id);
      
      // Listen for incoming PeerJS calls (The media part)
      webRTCServiceRef.current.onIncomingCall((peerCall) => {
        window.pendingPeerCall = peerCall;
      });
    } catch (err) {
      console.warn('[WebRTC] Initialization bypassed:', err);
    }

    return () => {
      webRTCServiceRef.current?.destroy();
      webRTCServiceRef.current = null;
    };
  }, [appUser?.id]);

  useEffect(() => {
    activeCallRef.current = activeCall;
    // Handle ringtone logic
    if (activeCall?.type === 'incoming' && activeCall.show && !activeCall.isExpanded) {
      if (!ringtoneRef.current) {
        ringtoneRef.current = new Audio('https://assets.mixkit.co/active_storage/sfx/1359/1359-preview.mp3');
        ringtoneRef.current.loop = true;
      }
      ringtoneRef.current.play().catch(e => console.log("Audio play blocked"));
    } else {
      if (ringtoneRef.current) {
        ringtoneRef.current.pause();
        ringtoneRef.current.currentTime = 0;
      }
    }
  }, [activeCall]);

  const endCall = async () => {
    if (!activeCallRef.current) return;
    const callToClose = activeCallRef.current;
    
    // 🚀 Optimistic UI: Clear local state immediately for instant feedback
    setActiveCall(null);
    setLocalStream(null);
    setRemoteStream(null);
    activeCallRef.current = null;

    console.log("DEBUG: fail-safe endCall initiated");
    try {
      if (callToClose?.id) {
        // If it was ringing and ended by caller, it's a missed call
        if (callToClose.type === 'outgoing' && !remoteStream) {
          await callService.notifyMissedCall(appUser?.id || '', callToClose.user.id, appUser?.name || 'مستخدم', callToClose.callMode);
        }
        await callService.endCall(callToClose.id);
      } else if (callToClose?.user?.id) {
        // Fallback
        await (supabase as any).from('calls')
          .update({ status: 'ended', ended_at: new Date().toISOString() })
          .or(`and(caller_id.eq.${appUser?.id},receiver_id.eq.${callToClose.user.id}),and(caller_id.eq.${callToClose.user.id},receiver_id.eq.${appUser?.id})`)
          .eq('status', 'ringing');
      }
      webRTCServiceRef.current?.endCall();
    } catch (err) {
      console.warn("DEBUG: endCall failed:", err);
    } finally {
      if (ringtoneRef.current) {
        ringtoneRef.current.pause();
        ringtoneRef.current.currentTime = 0;
      }
      if (callTimeoutRef.current) {
        clearTimeout(callTimeoutRef.current);
        callTimeoutRef.current = null;
      }
      addToast('تم إنهاء المكالمة', 'success');
    }
  };

  // 📱 Universal Android Hardware Back Button & Mobile Popstate Controller
  useMobileBackButton({
    activeCall,
    endCall,
    detailFeed,
    setDetailFeed,
    selectedPostDetail,
    setSelectedPostDetail,
    selectedJobDetail,
    setSelectedJobDetail,
    applyingJob,
    setApplyingJob,
    editingFeedJob,
    setEditingFeedJob,
    editingFeedPost,
    setEditingFeedPost,
    showPostFormGlobal,
    setShowPostFormGlobal,
    relocatingPost,
    setRelocatingPost,
    sharingJob,
    setSharingJob,
    showMobileMenu,
    setShowMobileMenu,
    showNotifications,
    setShowNotifications,
    showAdmin,
    setShowAdmin,
    selectedChat,
    setSelectedChat,
    selectedProfile,
    setSelectedProfile,
    isEditingProfile,
    setIsEditingProfile,
    activeTab,
    setActiveTab,
    addToast,
  });


  // Global hook for PeerJS closing
  React.useEffect(() => {
    window.onCallClosed = () => {
      console.log("DEBUG: window.onCallClosed triggered");
      endCall();
    };
    return () => { delete window.onCallClosed; };
  }, []);

  // Close notifications modal when navigating between tabs
  useEffect(() => {
    setShowNotifications(false);
  }, [activeTab]);

  // Cleanup on tab close
  useEffect(() => {
    const handleUnload = () => {
      if (activeCallRef.current) endCall();
    };
    window.addEventListener('beforeunload', handleUnload);
    return () => window.removeEventListener('beforeunload', handleUnload);
  }, []);

  useEffect(() => {
    if (!appUser?.id) return;

    const channel = callService.subscribeToCalls(appUser.id, async (payload) => {
      console.log("DEBUG: App.tsx received event from Service:", payload);
      const eventType = payload.eventType || payload.event;
      
      // 1. Handle New Incoming Call (INSERT)
      if (eventType === 'INSERT') {
        const incomingCall = payload.new;
        if (incomingCall.receiver_id !== appUser.id) return;
        if (activeCallRef.current?.show) return; 
        if (incomingCall.status !== 'ringing') return;

        addToast('📞 مكالمة مهنية واردة...', 'success');
        setActiveCall({ 
          id: incomingCall.id, 
          user: { name: 'مستخدم ProLink', avatar: null },
          type: 'incoming', 
          show: true,
          isExpanded: false,
          callMode: incomingCall.type || 'voice'
        });

        const { data: callerData } = await supabase.from('profiles').select('id, name, avatar_url, role, title, company_name, is_pro').eq('id', incomingCall.caller_id).single();
        if (callerData) setActiveCall(prev => prev ? { ...prev, user: mapProfile(callerData) } : null);
      }

      // 2. Handle Call Updates (UPDATE)
      if (eventType === 'UPDATE') {
        const updatedCall = payload.new;
        const currentActive = activeCallRef.current;
        if (!currentActive) return;

        // Robust match: Check ID or match participants in either direction
        const isMatch = currentActive.id === updatedCall.id || 
                       (updatedCall.caller_id === appUser.id && updatedCall.receiver_id === currentActive.user?.id) ||
                       (updatedCall.receiver_id === appUser.id && updatedCall.caller_id === currentActive.user?.id);

        if (!isMatch) return;

        console.log("DEBUG: Call Update Received - Status:", updatedCall.status);

        if (updatedCall.status === 'ended') {
          console.log("DEBUG: Call status 'ended' detected for ID:", updatedCall.id);
          endCall();
        } else if (updatedCall.status === 'active' && currentActive.type === 'outgoing') {
          console.log("DEBUG: Receiver accepted, transitioning UI and starting media...");
          
          // 1. Transition UI Instantly
          setActiveCall(prev => prev ? { ...prev, type: 'active', id: updatedCall.id } : null);
          addToast('تم قبول المكالمة', 'success');

          // 2. Start Media in background
          const isVideo = currentActive.callMode === 'video';
          webRTCServiceRef.current?.getLocalStream(isVideo).then(async (stream) => {
            if (stream) {
              setLocalStream(stream);
              await webRTCServiceRef.current?.callUser(updatedCall.receiver_id, (rStream) => {
                console.log("DEBUG: Remote stream received for caller!");
                setRemoteStream(rStream);
              });
            }
          });
        }
      }
    });

    return () => { channel.unsubscribe(); };
  }, [appUser?.id]);

  // ── Call Handlers ───────────────────────────────────────────────────────────
  const startCall = async (u: any, mode: 'voice' | 'video' = 'voice') => {
    if (!appUser) return;

    // 🔒 خاصية المكالمات مخصصة للإدارة العليا فقط
    if (!appUser.isAdmin) {
      addToast('خاصية المكالمات الصوتية والمرئية مخصصة للإدارة العليا فقط 🔒', 'error');
      return;
    }

    setActiveCall({ user: u, type: 'outgoing', show: true, isExpanded: true, callMode: mode });
    
    try {
      const { data } = await callService.initiateCall(appUser.id, u.id, mode);
      if (data) {
        setActiveCall(prev => prev ? { ...prev, id: (data as any).id } : null);
      }
    } catch (e) {
      addToast('فشل بدء الاتصال', 'error');
      setActiveCall(null);
    }
  };

  const acceptCall = async () => {
    if (!activeCall?.id) return;
    
    // 1. Update UI and DB
    setActiveCall(prev => prev ? { ...prev, type: 'active', isExpanded: true } : null);
    await callService.acceptCall(activeCall.id);

    // 2. Connect Media
    const peerCall = window.pendingPeerCall;
    if (peerCall && webRTCServiceRef.current) {
      const lStream = await webRTCServiceRef.current.getLocalStream(activeCall.callMode === 'video');
      if (lStream) setLocalStream(lStream);
      
      await webRTCServiceRef.current.answerCall(peerCall, (rStream) => {
        setRemoteStream(rStream);
      });
      window.pendingPeerCall = null;
    }
  };


  // ── Onboarding ─────────────────────────────────────────────────────────────
  const { showOnboarding, setShowOnboarding } = useOnboarding(appUser);

  React.useEffect(() => {
    window.quickShareJob = (job: Job) => {
      if (!appUser) {
        addToast('يرجى تسجيل الدخول أولاً', 'error');
        return;
      }
      setSharingJob(job);
    };

    window.viewJobDetails = (jobId: string) => {
      setActiveTab('jobs');
      const job = jobs.find(j => j.id === jobId);
      if (job) {
        setSearchQuery(job.title);
      }
    };
  }, [appUser, selectedChat, jobs, setActiveTab, addToast, setSearchQuery]);

  const handleShareJobToUser = async (targetUser: AppUser, job: Job) => {
    if (!appUser) return;
    if (!canUseMessaging) {
      addToast('🔒 الرسائل مقفلة حالياً ومتاحة للإدارة فقط', 'info');
      return;
    }
    try {
      const jobMsg = `[JOB_CARD:${job.id}|${job.title}|${job.company}|${job.location || 'عن بُعد'}|${job.salary || 'غير محدد'}|${job.image_url || ''}]`;
      const { error } = await (supabase as any).from('messages').insert([{ 
        sender_id: appUser.id, 
        receiver_id: targetUser.id, 
        content: jobMsg 
      }]);
      
      if (error) throw error;
      
      addToast(`تم إرسال الوظيفة إلى ${targetUser.name} ✅`);
      setSharingJob(null);
      setSelectedChat(targetUser);
      setActiveTab('messages');
    } catch (e) {
      addToast('فشل إرسال الوظيفة', 'error');
    }
  };

  const filteredPosts = posts.filter(p =>
    (p.content || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
    (p.authorName || '').toLowerCase().includes(searchQuery.toLowerCase())
  );

  const filteredJobs = jobs.filter(j =>
    (j.title || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
    (j.company || '').toLowerCase().includes(searchQuery.toLowerCase())
  );

  // Live database lookup when searching to guarantee all users & freelancers are found from database
  useEffect(() => {
    if (!searchQuery || searchQuery.trim().length < 2) return;
    const term = searchQuery.trim();
    const timeout = setTimeout(async () => {
      try {
        const { data } = await (supabase.from('profiles') as any)
          .select('id, name, avatar_url, role, is_pro, title, display_title, specialty, company_name, location, is_available, bio')
          .or(`name.ilike.%${term}%,title.ilike.%${term}%,specialty.ilike.%${term}%,display_title.ilike.%${term}%,location.ilike.%${term}%,company_name.ilike.%${term}%`)
          .limit(30);

        if (data && data.length > 0) {
          const mapped: AppUser[] = data.map((p: any) => ({
            id: p.id,
            name: p.name || 'مجهول',
            email: p.email || '',
            avatar: p.avatar_url || '',
            role: p.role || 'job_seeker',
            isPro: p.is_pro || false,
            is_pro: p.is_pro || false,
            title: p.title || '',
            displayTitle: p.display_title || p.title || p.specialty || '',
            specialty: p.specialty || '',
            companyName: p.company_name || '',
            location: p.location || '',
            isAvailable: p.is_available ?? true,
            bio: p.bio || '',
          }));
          setAllUsers(prev => {
            const existingIds = new Set(prev.map(u => u.id));
            const newUsers = mapped.filter((m: AppUser) => !existingIds.has(m.id));
            return newUsers.length > 0 ? [...prev, ...newUsers] : prev;
          });
        }
      } catch (e) {
        // quiet error handle
      }
    }, 300);
    return () => clearTimeout(timeout);
  }, [searchQuery, setAllUsers]);

  const filteredUsers = allUsers.filter(u => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      (u.name || '').toLowerCase().includes(q) ||
      (u.companyName && u.companyName.toLowerCase().includes(q)) ||
      (u.title && u.title.toLowerCase().includes(q)) ||
      (u.specialty && u.specialty.toLowerCase().includes(q)) ||
      (u.displayTitle && u.displayTitle.toLowerCase().includes(q)) ||
      (u.location && u.location.toLowerCase().includes(q)) ||
      (u.bio && u.bio.toLowerCase().includes(q))
    );
  });

  const filteredGroups = allGroups.filter(g =>
    (g.name || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
    (g.description || '').toLowerCase().includes(searchQuery.toLowerCase())
  );

  if (loading) return (
    <div className="min-h-screen bg-[#f0f4f8] dark:bg-[#090d16] flex flex-col items-center justify-center relative overflow-hidden" dir="rtl">
      <IcyBackground />
      <div className="z-10 flex flex-col items-center">
        <div className="relative group">
          <div className="w-24 h-24 border-4 border-blue-600/20 rounded-[2.5rem]" />
          <div className="absolute top-0 w-24 h-24 border-4 border-blue-600 border-t-transparent rounded-[2.5rem] animate-spin" />
          <div className="absolute inset-0 m-auto w-16 h-16 rounded-2xl overflow-hidden shadow-2xl border-2 border-white/40 bg-gradient-to-br from-[#0a2463] via-[#1e4fd9] to-[#002d5b] flex items-center justify-center">
            <img 
              src={`${import.meta.env.BASE_URL}logo.png`} 
              className="w-full h-full object-cover" 
              alt="منصة عمل" 
              onError={(e) => {
                const el = e.target as HTMLImageElement;
                el.style.display = 'none';
                const fb = el.parentElement?.querySelector('.logo-splash-fb') as HTMLElement;
                if (fb) fb.style.display = 'flex';
              }}
            />
            <div className="logo-splash-fb absolute inset-0 hidden items-center justify-center text-white font-black text-2xl">
              ع
            </div>
          </div>
        </div>
        <div className="mt-8 text-center">
          <h2 className="text-2xl font-black text-slate-800 dark:text-white tracking-tight mb-2">منصة عمل</h2>
          <p className="font-bold text-slate-400 uppercase tracking-[0.3em] text-[10px] animate-pulse">
            جاري التحميل في منصة عمل...
          </p>
        </div>
      </div>
    </div>
  );

  if (user && !appUser && !isGuestMode) return (
    <div className="min-h-screen bg-[#f0f4f8] dark:bg-[#090d16] flex items-center justify-center p-6" dir="rtl">
      <IcyBackground />
      <div className="relative z-10 w-full max-w-sm rounded-3xl bg-white/95 dark:bg-slate-900/95 p-8 text-center shadow-2xl border border-white/60 dark:border-slate-800">
        <h2 className="text-xl font-black text-slate-900 dark:text-white">تعذر تحميل بيانات الحساب</h2>
        <p className="mt-3 text-sm font-bold text-slate-500 dark:text-slate-400 leading-7">
          تحقق من اتصال الإنترنت ثم أعد المحاولة، أو سجّل الخروج ودخل من جديد.
        </p>
        <div className="mt-6 flex gap-3">
          <button
            onClick={() => window.location.reload()}
            className="flex-1 rounded-xl bg-blue-600 px-4 py-3 text-sm font-black text-white hover:bg-blue-700"
          >
            إعادة المحاولة
          </button>
          <button
            onClick={logout}
            className="flex-1 rounded-xl bg-slate-100 dark:bg-slate-800 px-4 py-3 text-sm font-black text-slate-700 dark:text-slate-200"
          >
            تسجيل الخروج
          </button>
        </div>
      </div>
    </div>
  );

  // requireAuth تم نقله إلى الأعلى (قبل early returns) لإصلاح React Error #300

  // ── Guard: show auth screen if not logged in AND not in guest mode ──
  if (!user && !isGuestMode) {
    return (
      <AuthView
        authMode={authMode} setAuthMode={setAuthMode}
        handleGoogleLogin={handleGoogleLogin} handleEmailLogin={handleEmailLogin}
        handleEmailSignUp={handleEmailSignUp} handlePhoneAuth={handlePhoneAuth}
        authLoading={authLoading} authEmail={authEmail} setAuthEmail={setAuthEmail}
        authPhone={authPhone} setAuthPhone={setAuthPhone}
        authName={authName} setAuthName={setAuthName}
        authPassword={authPassword} setAuthPassword={setAuthPassword}
        onGuestMode={enterGuestMode}
      />
    );
  }

  // 🚫 Banned user screen
  if (appUser && appUser.isActive === false) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-6" dir="rtl">
        <div className="max-w-sm w-full text-center">
          <div className="w-24 h-24 bg-red-500/10 rounded-full flex items-center justify-center mx-auto mb-6">
            <span className="text-5xl">🚫</span>
          </div>
          <h1 className="text-2xl font-black text-white mb-3">تم تعليق حسابك</h1>
          <p className="text-slate-400 text-sm leading-relaxed mb-8">تم حظر حسابك بواسطة الإدارة. إذا كنت تعتقد أن هذا خطأ، يرجى التواصل مع الدعم الفني.</p>
          <button
            onClick={logout}
            className="w-full py-4 bg-red-600 text-white font-black rounded-2xl hover:bg-red-700 transition-all active:scale-95"
          >
            تسجيل الخروج
          </button>
        </div>
      </div>
    );
  }

  const handleConfirmDeleteFeedJob = async () => {
    if (!jobToDeleteFromFeed) return;
    setDeletingFeedJob(true);
    const idToDelete = jobToDeleteFromFeed;
    // إغلاق المودال فوراً
    setJobToDeleteFromFeed(null);
    try {
      await handleDeleteJob(idToDelete);
    } catch (err: any) {
      console.error('Delete job error:', err);
      addToast('فشل حذف الوظيفة: ' + (err?.message || 'خطأ غير معروف'), 'error');
    } finally {
      setDeletingFeedJob(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f3f2ef] dark:bg-[#0d1117] text-slate-800 dark:text-slate-100 selection:bg-blue-100 dark:selection:bg-blue-900 font-sans transition-colors duration-500" dir="rtl">
      <IcyBackground />

      {!showAdmin && !applyingJob && !isEditingApp && (
        <Navbar
          activeTab={activeTab} setActiveTab={setActiveTab}
          searchQuery={searchQuery} setSearchQuery={setSearchQuery}
          showNotifications={showNotifications} setShowNotifications={setShowNotifications}
          notifications={notifications} appUser={appUser}
          setSelectedProfile={setSelectedProfile} setIsEditingProfile={setIsEditingProfile}
          toggleProRank={toggleProRank} setShowAdmin={setShowAdmin}
          logout={logout}
          theme={theme} toggleTheme={toggleTheme}
        />
      )}

      {!showAdmin && !applyingJob && !isEditingApp && !detailFeed && !isPublishingArticle && !showPostFormGlobal && !editingFeedPost && !editingFeedJob && activeTab !== 'post-job' && (
        <MobileNav
          activeTab={activeTab} setActiveTab={setActiveTab}
          showMobileMenu={showMobileMenu} setShowMobileMenu={setShowMobileMenu}
          setShowPostFormGlobal={setShowPostFormGlobal}
          appUser={appUser} setSelectedProfile={setSelectedProfile}
          notifications={notifications}
          toggleProRank={toggleProRank} logout={logout}
          setShowAdmin={setShowAdmin}
          theme={theme} toggleTheme={toggleTheme}
        />
      )}

      {/* ── شريط تنبيه الزائر ── */}
      {isGuestMode && !user && (
        <GuestBanner
          onLogin={() => exitGuestMode()}
        />
      )}

      <AnimatePresence mode="wait">
        {/* Incoming Call Notification Banner (Ultra-High Priority) */}
        {activeCall?.type === 'incoming' && activeCall.show && !activeCall.isExpanded && (
          <motion.div
            key="call-banner"
            initial={{ y: -120, opacity: 0, scale: 0.9 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: -120, opacity: 0, scale: 0.9 }}
            transition={{ type: "spring", stiffness: 300, damping: 25 }}
            className="fixed top-6 left-4 right-4 md:left-auto md:right-6 md:w-[420px] z-[9999] bg-slate-900/95 backdrop-blur-2xl border-2 border-blue-500/30 rounded-[2.5rem] p-5 shadow-[0_30px_60px_-12px_rgba(0,0,0,0.6)] cursor-pointer group ring-4 ring-blue-500/10"
            onClick={() => setActiveCall(prev => prev ? { ...prev, isExpanded: true } : null)}
          >
            <div className="flex items-center gap-5">
              <div className="relative shrink-0">
                <div className="absolute inset-0 bg-blue-500 rounded-2xl blur-md animate-pulse opacity-40" />
                <img 
                  src={activeCall.user?.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(activeCall.user?.name || 'U')}&background=random`} 
                  className="relative w-16 h-16 rounded-2xl object-cover border-2 border-white/20 shadow-xl"
                  alt=""
                />
                <div className="absolute -bottom-2 -right-2 w-7 h-7 bg-blue-500 rounded-full border-4 border-slate-900 flex items-center justify-center shadow-lg">
                  <Phone size={12} className="text-white animate-pulse" />
                </div>
              </div>
              
              <div className="flex-1 min-w-0">
                <h4 className="text-base font-black text-white truncate tracking-tight">{activeCall.user?.name}</h4>
                <div className="flex items-center gap-2 mt-1">
                  <span className="flex h-2 w-2 relative">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-500"></span>
                  </span>
                  <p className="text-[11px] font-black text-blue-400 uppercase tracking-[0.2em] animate-pulse">
                     مكالمة {activeCall.callMode === 'video' ? 'فيديو' : 'صوتية'} واردة...
                  </p>
                </div>
              </div>

              <div className="flex gap-3 shrink-0">
                <button 
                  onClick={(e) => { e.stopPropagation(); endCall(); }}
                  className="w-12 h-12 flex items-center justify-center bg-red-500/10 text-red-500 rounded-2xl hover:bg-red-500 hover:text-white transition-all border border-red-500/20 active:scale-95"
                >
                  <PhoneOff size={22} />
                </button>
                <button 
                  onClick={(e) => { e.stopPropagation(); acceptCall(); }}
                  className="w-14 h-14 flex items-center justify-center bg-emerald-500 text-white rounded-2xl hover:bg-emerald-600 transition-all shadow-xl shadow-emerald-500/30 active:scale-95 animate-bounce"
                >
                  <Phone size={24} />
                </button>
              </div>
            </div>
          </motion.div>
        )}

        {activeCall?.show && activeCall.isExpanded && (
          <motion.div 
            key="call-overlay-container" 
            initial={{ opacity: 0 }} 
            animate={{ opacity: 1 }} 
            exit={{ opacity: 0 }} 
            className="fixed inset-0 z-[2001]"
          >
            <CallingOverlay 
              show={activeCall.show} 
              callId={activeCall.id}
              user={activeCall.user} 
              type={activeCall.type} 
              mode={activeCall.callMode}
              localStream={localStream}
              remoteStream={remoteStream}
              onEnd={endCall}
              onAccept={acceptCall}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Cyber Security Alert Banner (إشعار قسم السايبر سيكيورتي للأدمن فقط) ──────────────── */}
      <AlertBanner appUser={appUser} onNavigateToSecurity={() => setShowAdmin(true)} />

      {/* ── Admin Dashboard full page ─────────────────────── */}
      <AnimatePresence mode="wait">
        {showAdmin && (appUser?.isAdmin || appUser?.hasSupportAccess) && (
          <Suspense
            fallback={
              <div className="fixed inset-0 z-[200] bg-slate-900 flex flex-col items-center justify-center text-white" dir="rtl">
                <div className="w-12 h-12 rounded-2xl bg-blue-600/30 text-blue-400 flex items-center justify-center border border-blue-500/30 animate-pulse mb-3">
                  <Shield size={24} />
                </div>
                <p className="text-xs font-black">جاري فتح لوحة التحكم العليا...</p>
              </div>
            }
            key="admin-dashboard"
          >
            <AdminDashboard reports={reports} onClose={() => setShowAdmin(false)} addToast={addToast} />
          </Suspense>
        )}
      </AnimatePresence>

      {/* --- Main Feed --- */}
      {!showAdmin && (
      <main
        className={`relative z-10 ${activeTab === 'messages' ? 'max-w-7xl' : 'max-w-6xl'} mx-auto px-3 sm:px-4 md:px-6 ${activeTab === 'messages' ? 'h-[100dvh] overflow-hidden' : 'pt-2 md:pt-4 pb-12 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start'}`}
        style={activeTab !== 'messages' ? {
          paddingBottom: 'calc(max(7.5rem, env(safe-area-inset-bottom, 0px) + 7.5rem))'
        } : undefined}
      >
        
        <GlobalPostModal
          showPostFormGlobal={showPostFormGlobal} setShowPostFormGlobal={setShowPostFormGlobal}
          appUser={appUser} setActiveTab={setActiveTab} addToast={addToast}
        />

        {/* ApplyJobModal moved outside main to avoid z-index conflict with MobileNav */}

        <AnimatePresence mode="wait">
          {showNotifications && (
            <NotificationPanel
              key="notification-panel"
              notifications={notifications} readNotifIds={readNotifIds}
              setReadNotifIds={setReadNotifIds} setNotifications={setNotifications}
              setShowNotifications={setShowNotifications} setActiveTab={setActiveTab}
              handleAcceptSync={handleAcceptSync} addToast={addToast}
            />
          )}
        </AnimatePresence>

        {/* Left: Profile & Links (Home only) */}
        {activeTab === 'home' && (
          <HomeSidebar
            appUser={appUser}
            setSelectedProfile={setSelectedProfile}
            setActiveTab={setActiveTab}
            onOpenServices={() => { setActiveTab('home'); setSelectedJobCategory('services'); }}
          />
        )}

        {/* Center: Feed Transmission / Full-Width Secondary Pages */}
        <div className={`${activeTab === 'home' ? 'lg:col-span-6' : 'lg:col-span-12'} space-y-4 min-w-0`}>
          <>
              {/* ⚡ Keep-Alive: Home Feed */}
              <div
                key="keepalive-tab-home"
                className={activeTab === 'home' ? 'space-y-4' : 'hidden'}
                aria-hidden={activeTab !== 'home'}
              >
                <>
                  <NewsCarousel
                    appUser={appUser}
                    onViewAll={() => setActiveTab('news')}
                    onViewNews={(newsItem, list) => {
                      const newsList = list && list.length > 0 ? list : [newsItem];
                      const idx = Math.max(0, newsList.findIndex((n: any) => n.id === newsItem.id));
                      setDetailFeed({
                        type: 'news',
                        items: newsList,
                        initialIndex: idx,
                      });
                    }}
                  />

                  {/* 💼 Job Categories Card (أسفل الكاروسيل مباشرة وفق متطلبات التصميم) */}
                  <JobCategoriesCard
                    selectedCategory={selectedJobCategory}
                    onSelectCategory={setSelectedJobCategory}
                    jobs={jobs}
                  />

                  {/* 🔧 سوق الخدمات ضمن أقسام وتصنيفات الوظائف في الصفحة الرئيسية */}
                  {selectedJobCategory === 'services' ? (
                    <div className="mt-2 space-y-4">
                      <Suspense fallback={<TabSkeleton />}>
                        <ServicesView
                          appUser={appUser}
                          onUserClick={(u) => {
                            setProfileReturnTab('home-services'); // remember we came from services inside home
                            setReturnToServiceUser(u);
                            setSelectedProfile(u);
                            setActiveTab('profile');
                          }}
                          onRequireAuth={requireAuth}
                        />
                      </Suspense>
                    </div>
                  ) : (
                    <>

                  {/* Smart Job Banner — only for seekers with profile data */}
                  <SmartJobBanner
                    jobs={jobs}
                    appUser={appUser}
                    onJobClick={(job) => {
                      const idx = Math.max(0, jobs.findIndex(j => j.id === job.id));
                      setDetailFeed({ type: 'job', items: jobs.length > 0 ? jobs : [job], initialIndex: idx });
                    }}
                  />

                  {canUserPostAndInteract(appUser) && (
                    <PostBox avatar={appUser?.avatar} appUser={appUser} addToast={addToast} />
                  )}


                  {/* ── Feed Control & Refresh Bar ── */}
                  <div className="flex items-center justify-between px-4 py-2.5 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm">
                    <div className="flex items-center gap-2">
                      <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                      <span className="text-xs font-black text-slate-800 dark:text-slate-100">
                        التغذية المباشرة
                      </span>
                      <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500">
                        {selectedJobCategory === 'الكل' 
                          ? `(${memoizedCombinedFeed.length} عنصر • يعرض ${Math.min(feedVisibleCount, memoizedCombinedFeed.length)})` 
                          : `(${selectedJobCategory}: ${memoizedCombinedFeed.length} عنصر • يعرض ${Math.min(feedVisibleCount, memoizedCombinedFeed.length)})`}
                      </span>
                    </div>

                    <button
                      onClick={async () => {
                        setIsRefreshingFeed(true);
                        try {
                          if (refreshData) await refreshData();
                          addToast('تم تحديث الصفحة الرئيسية بنجاح 🔄');
                        } finally {
                          setIsRefreshingFeed(false);
                        }
                      }}
                      disabled={isRefreshingFeed}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 hover:bg-blue-600 hover:text-white text-xs font-black transition-all shadow-sm active:scale-95 disabled:opacity-50"
                      title="تحديث التغذية الفورية"
                    >
                      <RefreshCw size={13} className={isRefreshingFeed ? 'animate-spin' : ''} />
                      <span>تحديث التغذية</span>
                    </button>
                  </div>

                  <div className="space-y-4 pb-36 md:pb-12">
                    {memoizedCombinedFeed.length === 0 ? (
                      <div className="text-center py-12 px-4 bg-white/80 dark:bg-slate-900/80 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm" dir="rtl">
                        <div className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-blue-50 dark:bg-blue-900/30 flex items-center justify-center text-blue-600 dark:text-blue-400">
                          <Briefcase size={28} />
                        </div>
                        <h3 className="text-sm font-black text-slate-800 dark:text-slate-100 mb-1">
                          لا توجد وظائف معروضة حالياً في قسم «{selectedJobCategory}»
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                          يمكنك تصفح باقي الأقسام أو إعادة تعيين الفلتر لعرض جميع الوظائف
                        </p>
                        <button
                          onClick={() => setSelectedJobCategory('الكل')}
                          className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-black shadow-md hover:bg-blue-700 active:scale-95 transition-all"
                        >
                          عرض جميع الوظائف
                        </button>
                      </div>
                    ) : (
                      <>
                        {visibleFeedItems.map((item: any, idx) => (
                          <RecedeCard key={item.id}>
                            {item.feedType === 'post' ? (
                              <PostNewsCard
                                post={item}
                                delay={Math.min(idx * 0.03, 0.3)}
                                onClick={() => {
                                  const feedPosts = memoizedCombinedFeed.filter((it: any) => it.feedType === 'post');
                                  const targetList = feedPosts.length > 0 ? feedPosts : [item];
                                  const postIdx = Math.max(0, targetList.findIndex((p: any) => p.id === item.id));
                                  setDetailFeed({
                                    type: 'post',
                                    items: targetList,
                                    initialIndex: postIdx
                                  });
                                }}
                                onAuthorClick={() => {
                                  const found = allUsers.find(au => au.id === item.authorId);
                                  if (found) setSelectedProfile(found);
                                }}
                                allUsers={allUsers}
                                onEditPost={(p) => setEditingFeedPost(p)}
                                onDeletePost={handleDeletePost}
                              />
                            ) : (
                              <div className="px-1">
                                <JobCard 
                                  job={item} 
                                  onClick={() => {
                                    const feedJobs = memoizedCombinedFeed.filter((it: any) => it.feedType !== 'post');
                                    const jobIdx = Math.max(0, feedJobs.findIndex((j: any) => j.id === item.id));
                                    setDetailFeed({
                                      type: 'job',
                                      items: feedJobs,
                                      initialIndex: jobIdx
                                    });
                                  }}
                                  onEditJob={(job) => setEditingFeedJob(job)}
                                  onPublisherClick={(emp) => {
                                    setSelectedProfile(emp);
                                    setActiveTab('profile');
                                  }}
                                  onDeleteJob={handleDeleteJob}
                                />
                              </div>
                            )}
                          </RecedeCard>
                        ))}

                        {/* ⚡ Sentinel & Show More for Lazy-loaded Feed Windowing */}
                        {(feedVisibleCount < memoizedCombinedFeed.length || canFetchOlderPosts) && (
                          <div ref={feedObserverRef} className="py-4 flex flex-col items-center justify-center gap-2">
                            <button
                              disabled={isLoadingMorePosts}
                              onClick={() => {
                                if (feedVisibleCount < memoizedCombinedFeed.length) {
                                  setFeedVisibleCount(prev => Math.min(prev + 10, memoizedCombinedFeed.length));
                                } else {
                                  void loadMorePosts();
                                }
                              }}
                              className="px-5 py-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-black text-slate-700 dark:text-slate-300 shadow-sm hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-all flex items-center gap-2 cursor-pointer active:scale-95"
                            >
                              <span>
                                {isLoadingMorePosts
                                  ? 'جاري تحميل المنشورات...'
                                  : feedVisibleCount < memoizedCombinedFeed.length
                                    ? `عرض المزيد (${memoizedCombinedFeed.length - feedVisibleCount} متبقي)`
                                    : 'تحميل منشورات أقدم'}
                              </span>
                              <ChevronDown size={14} className={isLoadingMorePosts ? '' : 'animate-bounce'} />
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                    </>
                  )}
                </>
              </div>

              {/* ⚡ Keep-Alive: Jobs View */}
              {visitedTabs.jobs && (
                <div
                  key="keepalive-tab-jobs"
                  className={activeTab === 'jobs' ? 'pb-safe-bottom px-1 md:px-0 animate-in fade-in duration-150' : 'hidden'}
                  aria-hidden={activeTab !== 'jobs'}
                >
                  <Suspense fallback={<TabSkeleton />}>
                    <MissionsView 
                      jobs={jobs} 
                      appUser={appUser} 
                      allUsers={allUsers}
                      addToast={addToast} 
                      messages={messages} 
                      setActiveTab={setActiveTab}
                      initialSelectedJob={initialJobForMissions}
                      onClearInitialJob={() => setInitialJobForMissions(null)}
                      onViewJob={(job, list) => {
                        const jobsList = list && list.length > 0 ? list : jobs;
                        const idx = Math.max(0, jobsList.findIndex((j: any) => j.id === job.id));
                        setDetailFeed({
                          type: 'job',
                          items: jobsList,
                          initialIndex: idx,
                        });
                      }}
                      onPublisherClick={(user, job) => {
                        setSelectedProfile(user);
                        if (job) setReturnToJob(job);
                        setActiveTab('profile');
                      }}
                      onApplyJob={(job) => {
                        if (!appUser || isGuestMode) {
                          addToast('يجب تسجيل الدخول أو إنشاء حساب للتقديم على هذه الوظيفة 💼', 'info' as any);
                          exitGuestMode();
                          return;
                        }
                        if (!isJobActive(job)) {
                          addToast('عذراً، تم إغلاق التقديم على هذه الوظيفة من قِبل صاحب العمل 🔒', 'error' as any);
                          return;
                        }
                        const isPublisher = !appUser.isAdmin && (appUser.id === job.employer_id || appUser.id === (job as any).employerId);
                        if (isPublisher) {
                          addToast('أنت ناشر هذه الوظيفة، لا يمكنك التقديم عليها 🏢', 'error' as any);
                          return;
                        }
                        if (appUser.role === 'employer' && !appUser.isAdmin) {
                          addToast('أصحاب العمل لا يمكنهم التقديم على الوظائف. يمكنك التقديم فقط بعد تحويل حسابك إلى باحث عن عمل 👤', 'error' as any);
                          return;
                        }
                        setApplyingJob(job);
                        setIsApplying(false);
                      }} 
                    />
                  </Suspense>
                </div>
              )}
              {activeTab === 'post-job' && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.18, ease: 'easeOut' }}
                >
                  {!isJobPoster(appUser) ? (
                    <div className="p-8 text-center bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 my-8 max-w-lg mx-auto shadow-xl" dir="rtl">
                      <div className="w-14 h-14 bg-amber-500/10 text-amber-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
                        <Briefcase size={28} />
                      </div>
                      <h3 className="text-base font-black text-slate-800 dark:text-white">نشر الوظائف مخصص لأصحاب العمل والمؤسسات فقط 💼</h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-bold mt-2 leading-relaxed">حسابك مسجل كـ (باحث عن عمل). يمكن للحسابات الفردية التصفح والتقديم على الفرص بدلاً من نشرها.</p>
                      <button onClick={() => setActiveTab('home')} className="mt-5 px-6 py-3 bg-blue-600 text-white font-black text-xs rounded-xl shadow-lg shadow-blue-500/20 active:scale-95 transition-all">الرجوع للرئيسية</button>
                    </div>
                  ) : (
                    <div className="pb-safe-bottom px-1 md:px-0">
                      <JobPostForm
                        show={true}
                        asPage={true}
                        formData={pageJobFormData}
                        setFormData={setPageJobFormData}
                        onSubmit={handlePostJobFromPage}
                        isPosting={isPostingJobPage}
                        onClose={() => setActiveTab('home')}
                        appUser={appUser}
                      />
                    </div>
                  )}
                </motion.div>
              )}

              {/* ⚡ Keep-Alive: Network View */}
              {visitedTabs.network && canUseNetwork && (
                <div
                  key="keepalive-tab-network"
                  className={activeTab === 'network' ? 'pb-safe-bottom px-1 md:px-0 animate-in fade-in duration-150' : 'hidden'}
                  aria-hidden={activeTab !== 'network'}
                >
                  <Suspense fallback={<TabSkeleton />}>
                    <NetworkView 
                      users={allUsers} 
                      appUser={appUser} 
                      connections={connections} 
                      onUserClick={setSelectedProfile} 
                      onSyncSignal={handleSyncSignal} 
                      onAcceptConnection={handleAcceptConnection}
                      onRejectConnection={handleRejectConnection}
                      currentId={appUser?.id || ''} 
                      onMessageClick={async (id) => {
                        let targetUser = allUsers.find(x => String(x.id).toLowerCase() === String(id).toLowerCase());
                        if (!targetUser || !targetUser.name || targetUser.name === 'مستخدم' || targetUser.name === 'مستخدم محادثة') {
                          try {
                            const { data: prof } = await supabase.rpc('prolink_get_profile', { p_user_id: id });
                            if (prof) {
                              targetUser = mapProfile(prof);
                              setAllUsers(prev => [...prev.filter(x => x.id !== id), targetUser!]);
                            }
                          } catch {}
                        }
                        if (targetUser) {
                          setSelectedChat(targetUser);
                          setActiveTab('messages');
                        }
                      }} 
                    />
                  </Suspense>
                </div>
              )}

              {activeTab === 'network' && !canUseNetwork && (
                <FeatureLocked
                  title="شبكتي المهنية مقفلة حالياً 🔒"
                  message="خاصية الشبكة المهنية متاحة للإدارة فقط في الوقت الحالي، وسيتم فتحها للجميع قريباً. للتواصل مع الدعم استخدم واتساب أو تلكرام:"
                />
              )}

              {activeTab === 'calls' && appUser?.isAdmin && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.18, ease: 'easeOut' }}
                  className="pb-safe-bottom px-1 md:px-0"
                >
                  <Suspense fallback={<TabSkeleton />}>
                    <CallsView 
                      appUser={appUser} 
                      allUsers={allUsers} 
                      onStartCall={startCall}
                      onSelectChat={(u) => { setSelectedChat(u); setActiveTab('messages'); }}
                    />
                  </Suspense>
                </motion.div>
              )}
              {/* ⚡ Keep-Alive: Messages View */}
              {visitedTabs.messages && (
                !appUser ? (
                  activeTab === 'messages' && (
                    <motion.div
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.18, ease: 'easeOut' }}
                      className="p-8 text-center bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 my-8 max-w-md mx-auto shadow-xl"
                      dir="rtl"
                    >
                      <div className="w-16 h-16 bg-blue-50 dark:bg-blue-950/40 text-blue-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
                        <MessageSquare size={30} />
                      </div>
                      <h3 className="text-base font-black text-slate-800 dark:text-white">الرسائل والمحادثات مقفلة 🔒</h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-bold mt-2 leading-relaxed">
                        أنت تتصفح كزائر. يرجى تسجيل الدخول للوصول إلى المحادثات والرسائل المباشرة.
                      </p>
                      <button
                        onClick={() => window.dispatchEvent(new CustomEvent('prolink:exitGuestMode'))}
                        className="mt-5 w-full py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-black text-xs rounded-xl shadow-lg shadow-blue-500/20 active:scale-95 transition-all flex items-center justify-center gap-2"
                      >
                        <span>تسجيل الدخول الآن</span>
                      </button>
                    </motion.div>
                  )
                ) : !canUseMessaging ? (
                  activeTab === 'messages' && (
                    <FeatureLocked
                      title="الرسائل مقفلة حالياً 🔒"
                      message="خاصية الرسائل متاحة للإدارة فقط في الوقت الحالي، وسيتم فتحها للجميع قريباً. للتواصل مع صاحب وظيفة أو مرشح استخدم أزرار واتساب / الاتصال على الأرقام المنشورة، أو تواصل مع الدعم:"
                      icon={<MessageSquare size={30} />}
                    />
                  )
                ) : (
                  <div
                    key="keepalive-tab-messages"
                    className={activeTab === 'messages' ? 'pb-safe-bottom md:pb-0 h-full' : 'hidden'}
                    aria-hidden={activeTab !== 'messages'}
                  >
                    <MessagingView 
                      messages={messages} 
                      setMessages={setMessages} 
                      currentUser={appUser} 
                      allUsers={allUsers} 
                      connections={connections} 
                      notifications={notifications}
                      selectedChat={selectedChat} 
                      onSelectChat={setSelectedChat}
                      selectedGroup={selectedGroup}
                      setSelectedGroup={setSelectedGroup}
                      myGroups={myGroups}
                      addToast={addToast}
                      fetchMyGroups={fetchMyGroups}
                      setSelectedProfile={setSelectedProfile}
                      onStartCall={startCall}
                    />
                  </div>
                )
              )}

              {activeTab === 'groups' && (canUseGroups ? (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.13, ease: 'easeOut' }}
                  className="pb-safe-bottom px-1 md:px-0"
                >
                  <Suspense fallback={<TabSkeleton />}>
                    <GroupsView
                      appUser={appUser}
                      addToast={addToast}
                      onSelectGroup={(g) => {
                        setSelectedChat(null);
                        setSelectedGroup(g);
                        setActiveTab('messages');
                      }}
                    />
                  </Suspense>
                </motion.div>
              ) : (
                <FeatureLocked
                  title="المجموعات المهنية مقفلة حالياً 🔒"
                  message="خاصية المجموعات المهنية متاحة للإدارة فقط في الوقت الحالي، وسيتم فتحها للجميع قريباً. للتواصل مع الدعم استخدم واتساب أو تلكرام:"
                />
              ))}

              {/* ⚡ Keep-Alive: News View */}
              {visitedTabs.news && (
                <div
                  key="keepalive-tab-news"
                  className={activeTab === 'news' ? 'pb-safe-bottom px-1 md:px-0 animate-in fade-in duration-150' : 'hidden'}
                  aria-hidden={activeTab !== 'news'}
                >
                  <Suspense fallback={<TabSkeleton />}>
                    <NewsView
                      appUser={appUser}
                      onViewNews={(newsItem, list) => {
                        const newsList = list && list.length > 0 ? list : [newsItem];
                        const idx = Math.max(0, newsList.findIndex((n: any) => n.id === newsItem.id));
                        setDetailFeed({
                          type: 'news',
                          items: newsList,
                          initialIndex: idx,
                        });
                      }}
                    />
                  </Suspense>
                </div>
              )}

              {activeTab === 'services' && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.13, ease: 'easeOut' }}
                  className="pb-safe-bottom px-1 md:px-0"
                >
                  <Suspense fallback={<TabSkeleton />}>
                    <ServicesView
                      appUser={appUser}
                      onUserClick={(u) => {
                        setProfileReturnTab('services'); // remember we came from services tab
                        setReturnToServiceUser(u);
                        setSelectedProfile(u);
                        setActiveTab('profile');
                      }}
                      onRequireAuth={requireAuth}
                    />
                  </Suspense>
                </motion.div>
              )}

              {activeTab === 'erp' && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.13, ease: 'easeOut' }}
                  className="pb-safe-bottom px-1 md:px-0"
                >
                  {(appUser && (appUser.isAdmin || isJobPoster(appUser))) ? (
                    <Suspense fallback={<TabSkeleton />}>
                      <ERPView appUser={appUser} addToast={addToast} />
                    </Suspense>
                  ) : (
                    // 🚫 مخصص لأصحاب العمل والإدارة فقط
                    <div className="p-8 text-center bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 my-8 max-w-lg mx-auto shadow-xl" dir="rtl">
                      <div className="w-14 h-14 bg-red-500/10 text-red-500 rounded-2xl flex items-center justify-center mx-auto mb-4">
                        <Briefcase size={28} />
                      </div>
                      <h3 className="text-base font-black text-slate-800 dark:text-white">نظام الموارد البشرية (ERP) — مخصص لأصحاب العمل والإدارة 🔒</h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-bold mt-2 leading-relaxed">حسابك الحالي ليس لديه صلاحية الوصول لهذا النظام. هذا النظام مخصص للشركات وأصحاب العمل والإدارة العليا.</p>
                      <button onClick={() => setActiveTab('home')} className="mt-5 px-6 py-3 bg-blue-600 text-white font-black text-xs rounded-xl shadow-lg shadow-blue-500/20 active:scale-95 transition-all">الرجوع للرئيسية</button>
                    </div>
                  )}
                </motion.div>
              )}

              {activeTab === 'support' && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.18, ease: 'easeOut' }}
                  className="pb-safe-bottom px-1 md:px-0"
                >
                  <Suspense fallback={<TabSkeleton />}>
                    <AboutPage 
                      onBack={() => setActiveTab('home')} 
                      appUser={appUser}
                      initialTab="support"
                      supportOnly={true}
                      onOpenChat={(supportUser: any) => {
                        setSelectedChat(supportUser);
                        setActiveTab('messages');
                      }}
                    />
                  </Suspense>
                </motion.div>
              )}

              {activeTab === 'about' && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.18, ease: 'easeOut' }}
                  className="pb-safe-bottom px-1 md:px-0"
                >
                  <Suspense fallback={<TabSkeleton />}>
                    <AboutPage 
                      onBack={() => setActiveTab('home')} 
                      appUser={appUser}
                      onOpenChat={(supportUser: any) => {
                        setSelectedChat(supportUser);
                        setActiveTab('messages');
                      }}
                    />
                  </Suspense>
                </motion.div>
              )}

              {activeTab === 'profile' && (selectedProfile || appUser) && (() => {
                const isViewingOwnProfile = !selectedProfile || selectedProfile.id === appUser?.id;
                const activeProfileUser = isViewingOwnProfile ? appUser! : selectedProfile!;
                const profileKey = activeProfileUser?.id || 'me';
                return (
                <motion.div
                  key={`profile-view-${profileKey}`}
                  initial={{ opacity: 0, x: -32, scale: 0.98 }}
                  animate={{ opacity: 1, x: 0, scale: 1 }}
                  exit={{ opacity: 0, x: 32, scale: 0.98 }}
                  transition={{
                    x: { type: 'spring', stiffness: 440, damping: 38, mass: 0.7 },
                    opacity: { duration: 0.15 },
                    scale: { duration: 0.15 },
                  }}
                  className="pb-safe-bottom px-1 md:px-0 will-change-transform transform-gpu"
                >
                  <Suspense fallback={<TabSkeleton />}>
                    <ProfilePage
                      key={`profile-page-${profileKey}`}
                      profile={activeProfileUser}
                      isMe={isViewingOwnProfile}
                      isEditing={isEditingProfile}
                      user={user || appUser}
                      returnToJob={isViewingOwnProfile ? null : returnToJob}
                      returnToServiceUser={isViewingOwnProfile ? null : returnToServiceUser}
                      onReturnToJob={(job: any) => {
                        setSelectedProfile(null);
                        setActiveTab('jobs');
                        setInitialJobForMissions(job);
                        setReturnToJob(null);
                      }}
                      onBack={() => {
                        if (returnToDetailFeed) {
                          const prevTab = returnToDetailFeed.prevTab || 'home';
                          const savedFeed = { type: returnToDetailFeed.type, items: returnToDetailFeed.items, initialIndex: returnToDetailFeed.initialIndex };
                          setSelectedProfile(null);
                          setActiveTab(prevTab);
                          setDetailFeed(savedFeed);
                          setReturnToDetailFeed(null);
                        } else if (returnToJob) {
                          setSelectedProfile(null);
                          setActiveTab('jobs');
                          setInitialJobForMissions(returnToJob);
                          setReturnToJob(null);
                        } else if (returnToApplications) {
                          // 🔙 العودة لطلبات التوظيف (المُرسَلة أو الواردة) بالضبط
                          const { subTab, appId } = returnToApplications;
                          setSelectedProfile(null);
                          setReturnToApplications(null);
                          setActiveTab('jobs');
                          setTimeout(() => {
                            window.dispatchEvent(new CustomEvent('openJobsTab', { detail: 'requests' }));
                            if (subTab === 'sent') {
                              window.dispatchEvent(new CustomEvent('prolink_open_sent_applications', { detail: { appId } }));
                            } else {
                              window.dispatchEvent(new CustomEvent('prolink_open_incoming_applications', { detail: { appId } }));
                            }
                          }, 80);
                        } else if (profileReturnTab === 'services') {
                          // العودة لسوق الخدمات (تبويب مستقل) مع التمرير للشخص
                          const targetId = returnToServiceUser?.id;
                          setSelectedProfile(null);
                          setProfileReturnTab('home');
                          setReturnToServiceUser(null);
                          setActiveTab('services');
                          if (targetId) {
                            setTimeout(() => {
                              const el = document.getElementById(`service-provider-${targetId}`);
                              if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                            }, 150);
                          }
                        } else if (profileReturnTab === 'home-services') {
                          // العودة للرئيسية مع تحديد قسم سوق الخدمات والتمرير للشخص
                          const targetId = returnToServiceUser?.id;
                          setSelectedProfile(null);
                          setProfileReturnTab('home');
                          setReturnToServiceUser(null);
                          setActiveTab('home');
                          setSelectedJobCategory('services');
                          if (targetId) {
                            setTimeout(() => {
                              const el = document.getElementById(`service-provider-${targetId}`);
                              if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                            }, 150);
                          }
                        } else {
                          setSelectedProfile(null);
                          setActiveTab('home');
                        }
                      }}
                      isConnected={connections.some(c =>
                        c.status === 'accepted' &&
                        ((c.requesterId === appUser?.id && c.recipientId === activeProfileUser?.id) ||
                          (c.requesterId === activeProfileUser?.id && c.recipientId === appUser?.id))
                      )}
                      onSyncSignal={() => handleSyncSignal(activeProfileUser!)}
                      handleRelocatePost={handleEchoPost}
                      setRelocatingPost={setRelocatingPost}
                      addToast={addToast}
                      onLike={handleLike}
                      onDislike={handleDislike}
                      onAddComment={handleAddComment}
                      setAppUser={(updated: any) => {
                        setAppUser(updated as any);
                        if (selectedProfile && selectedProfile.id === updated?.id) {
                          setSelectedProfile(null);
                        }
                      }}
                      onMessageClick={() => {
                        setSelectedChat(activeProfileUser);
                        setActiveTab('messages');
                        setSelectedProfile(null);
                      }}
                      onCallClick={startCall}
                      onGoToSettings={() => setActiveTab('settings')}
                      onSave={async (updates: any) => {
                        if (appUser) {
                          const merged = { ...appUser, ...updates };
                          setAppUser(merged as any);
                          if (selectedProfile && selectedProfile.id === appUser.id) {
                            setSelectedProfile(null);
                          }
                        }
                      }}
                    />
                  </Suspense>
                </motion.div>
                );
              })()}

              {/* ─── Settings Page ─── */}
              {activeTab === 'settings' && appUser && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.18, ease: 'easeOut' }}
                  className="pb-safe-bottom px-1 md:px-0"
                >
                  <Suspense fallback={<TabSkeleton />}>
                    <SettingsPage
                      user={user || appUser}
                      appUser={appUser}
                      addToast={addToast}
                      setAppUser={(updated) => { setAppUser(updated as any); }}
                      onBack={() => setActiveTab('home')}
                    />
                  </Suspense>
                </motion.div>
              )}
            </>
        </div>

        {/* Right Column: Task Manager Card (Home only - Desktop) */}
        {activeTab === 'home' && (
          <IntelligenceCenter 
            addToast={addToast} 
            setShowAdmin={setShowAdmin} 
            appUser={appUser} 
            setSelectedProfile={setSelectedProfile} 
          />
        )}

        <AnimatePresence mode="wait">
          {relocatingPost && (
            <RelocateModal
              key="relocate-modal"
              post={relocatingPost} connections={connections} allUsers={allUsers}
              currentId={appUser?.id || ''} onClose={() => setRelocatingPost(null)}
              onRelocate={(u) => { handleRelocateToUser(u, relocatingPost); setRelocatingPost(null); }}
            />
          )}
        </AnimatePresence>

        {/* DetailFeedPage moved outside main to avoid z-index conflict with MobileNav */}

        <AnimatePresence mode="wait">
          {sharingJob && (
            <QuickShareJobModal
              key="share-job-modal"
              job={sharingJob} connections={connections} allUsers={allUsers}
              currentId={appUser?.id || ''} onClose={() => setSharingJob(null)}
              onShare={(u) => handleShareJobToUser(u, sharingJob)}
            />
          )}
        </AnimatePresence>
      </main>
      )}

      {/* ── Full-screen overlays: rendered OUTSIDE <main> at root level to be above MobileNav ── */}
      <AnimatePresence mode="wait">
        {applyingJob && appUser && (
          <ApplyJobModal
            key="apply-job-modal"
            applyingJob={applyingJob} appUser={appUser}
            applySuccess={applySuccess} setApplySuccess={setApplySuccess}
            setApplyingJob={setApplyingJob} cvCoverLetter={cvCoverLetter} setCvCoverLetter={setCvCoverLetter}
            cvFileObj={cvFileObj} setCvFileObj={setCvFileObj}
            cvExperience={cvExperience} setCvExperience={setCvExperience}
            cvEducation={cvEducation} setCvEducation={setCvEducation}
            isApplying={isApplying} setIsApplying={setIsApplying}
            isUploadingCv={isUploadingCv} setIsUploadingCv={setIsUploadingCv}
            addToast={addToast}
            allUsers={allUsers}
          />
        )}
      </AnimatePresence>

      <AnimatePresence mode="wait">
        {detailFeed && (
          <DetailFeedPage
            key="detail-feed-page"
            type={detailFeed.type}
            items={detailFeed.items}
            initialIndex={detailFeed.initialIndex}
            onClose={() => setDetailFeed(null)}
            onNavigateHome={() => {
              setDetailFeed(null);
              setActiveTab('home');
            }}
            onNavigateTab={(tab) => {
              setDetailFeed(null);
              setActiveTab(tab);
            }}
            onApplyJob={(job) => {
              if (!appUser || isGuestMode) {
                addToast('يجب تسجيل الدخول أو إنشاء حساب للتقديم على هذه الوظيفة 💼', 'info' as any);
                exitGuestMode();
                return;
              }
              if (!isJobActive(job)) {
                addToast('عذراً، تم إغلاق التقديم على هذه الوظيفة من قِبل صاحب العمل 🔒', 'error' as any);
                return;
              }
              const isPublisher = !appUser.isAdmin && (appUser.id === job.employer_id || appUser.id === (job as any).employerId);
              if (isPublisher) {
                addToast('أنت ناشر هذه الوظيفة، لا يمكنك التقديم عليها 🏢', 'error' as any);
                return;
              }
              if (appUser.role === 'employer' && !appUser.isAdmin) {
                addToast('أصحاب العمل لا يمكنهم التقديم على الوظائف. يمكنك التقديم فقط بعد تحويل حسابك إلى باحث عن عمل 👤', 'error' as any);
                return;
              }
              setDetailFeed(null);
              setApplyingJob(job);
              setIsApplying(false);
            }}
            appUser={appUser}
            onEditPost={(p: any) => setEditingFeedPost(p)}
            onDeletePost={handleDeletePost}
            onLike={handleLike}
            onDislike={handleDislike}
            onAddComment={handleAddComment}
            allUsers={allUsers}
            onPublisherClick={(user: any, item?: any, itemIndex?: number) => {
              if (detailFeed) {
                setReturnToDetailFeed({
                  type: detailFeed.type,
                  items: detailFeed.items,
                  initialIndex: typeof itemIndex === 'number' ? itemIndex : detailFeed.initialIndex,
                  prevTab: activeTab,
                });
              }
              setDetailFeed(null);
              setSelectedProfile(user);
              if (item && detailFeed?.type === 'job') setReturnToJob(item);
              setActiveTab('profile');
            }}
          />
        )}
      </AnimatePresence>

      {/* Security Alert Toast for instant real-time cybersecurity threats */}
      <SecurityAlertToast onOpenAdmin={() => setShowAdmin(true)} />

      <ToastContainer toasts={toasts} />
      <ContactMenuHost />

      {/* Onboarding Modal for new users */}
      <AnimatePresence mode="wait">
        {showOnboarding && appUser && (
          <OnboardingModal
            key="onboarding-modal"
            appUser={appUser}
            onClose={() => setShowOnboarding(false)}
            setActiveTab={setActiveTab}
          />
        )}
      </AnimatePresence>

      <AnimatePresence mode="wait">
        {selectedPostDetail && (
          <PostDetailModal
            post={selectedPostDetail}
            appUser={appUser}
            onClose={() => setSelectedPostDetail(null)}
            onLike={handleLike}
            onAddComment={handleAddComment}
            onEcho={handleEchoPost}
            onShareToGroup={(p) => { 
               setSharedPost(p); 
               setActiveTab('messages'); 
               setSelectedPostDetail(null);
               addToast('تمت إضافة المنشور للمشاركة في المجموعات 🌐'); 
            }}
            onRelocate={(p) => {
               setRelocatingPost(p);
               setSelectedPostDetail(null);
            }}
            allUsers={allUsers}
            addToast={addToast}
            setSelectedProfile={setSelectedProfile}
          />
        )}
      </AnimatePresence>

      {/* ── Edit Job Modal (from feed) ── */}
      {editingFeedJob && (
        <EditJobModal
          job={editingFeedJob}
          onClose={() => setEditingFeedJob(null)}
          onSuccess={(updatedJob: Job) => {
            // ① تحديث jobs state فورًا بالكائن المُحدَّث (بدون انتظار refreshData)
            setJobs((prev: Job[]) => prev.map(j => j.id === updatedJob.id ? { ...j, ...updatedJob } : j));
            // ② تحديث detailFeed.items إذا كان مفتوحًا ويحتوي على نفس الوظيفة
            setDetailFeed((prev: any) => {
              if (!prev || prev.type !== 'job') return prev;
              return {
                ...prev,
                items: prev.items.map((item: any) =>
                  item.id === updatedJob.id ? { ...item, ...updatedJob } : item
                ),
              };
            });
            refreshData?.(true);
            setEditingFeedJob(null);
          }}
        />
      )}

      {/* ── Edit Post Modal (Full Editor for articles/posts/images) ── */}
      {editingFeedPost && (
        <EditPostModal
          post={editingFeedPost}
          onClose={() => setEditingFeedPost(null)}
          onSuccess={(updated) => {
            setPosts(prev => prev.map(p => p.id === updated.id ? { ...p, ...updated } : p));
            setEditingFeedPost(null);
          }}
        />
      )}

      {/* ══ Confirm Delete Job Modal ══ */}
      {jobToDeleteFromFeed && createPortal(
        <AnimatePresence>
          <div
            className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
            dir="rtl"
            onClick={() => setJobToDeleteFromFeed(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              transition={{ type: 'spring', damping: 25, stiffness: 350 }}
              className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-800/60 rounded-3xl p-6 max-w-xs w-full shadow-2xl text-center space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-14 h-14 rounded-2xl bg-red-100 dark:bg-red-950/60 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto shadow-sm">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="3 6 5 6 21 6"></polyline>
                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path>
                  <line x1="10" y1="11" x2="10" y2="17"></line>
                  <line x1="14" y1="11" x2="14" y2="17"></line>
                </svg>
              </div>
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">حذف الوظيفة</h3>
                <p className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  هل أنت متأكد من حذف هذه الوظيفة؟<br/>لا يمكن التراجع عن هذا الإجراء.
                </p>
              </div>
              <div className="flex gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setJobToDeleteFromFeed(null)}
                  disabled={deletingFeedJob}
                  className="flex-1 py-3 rounded-2xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-black text-sm hover:bg-slate-50 dark:hover:bg-slate-800 transition-all active:scale-95 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDeleteFeedJob}
                  disabled={deletingFeedJob}
                  className="flex-1 py-3 rounded-2xl bg-red-600 hover:bg-red-700 text-white font-black text-sm shadow-lg shadow-red-600/30 transition-all active:scale-95 disabled:opacity-50 cursor-pointer flex items-center justify-center gap-1.5"
                >
                  {deletingFeedJob && (
                    <svg className="animate-spin" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
                    </svg>
                  )}
                  {deletingFeedJob ? 'جارٍ الحذف...' : 'نعم، احذف'}
                </button>
              </div>
            </motion.div>
          </div>
        </AnimatePresence>,
        document.body
      )}
    </div>
  );
}

const AppRoot: React.FC = () => (
  <ErrorBoundary>
    <MotionConfig reducedMotion="user">
      <App />
    </MotionConfig>
  </ErrorBoundary>
);

export default AppRoot;
