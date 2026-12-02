import { supabase } from '../supabase';
import { AppUser } from '../../types';
import { rateLimiter } from '../security/rateLimiter';
import { serverRateLimiter } from '../security/serverRateLimiter';
import { sanitizeInput, validateEmail, validatePassword } from '../security/inputValidator';

/**
 * 🔑 Admin Role System
 * ─────────────────────────────────────────────────────────────────────────────
 * Admin status is determined by the `is_admin` column in the `profiles` table.
 * This column is NEVER set by the client — only via Supabase SQL Editor by the
 * database owner. The client only reads it.
 *
 * To grant admin to a user, run this in Supabase SQL Editor:
 *   UPDATE profiles SET is_admin = true WHERE id = '<user-uuid>';
 *
 * To revoke:
 *   UPDATE profiles SET is_admin = false WHERE id = '<user-uuid>';
 *
 * RLS ensures users cannot set their own is_admin to true.
 */

/**
 * 📨 Email Confirmation Flow
 * ─────────────────────────────────────────────────────────────────────────────
 * تدفق التسجيل بالبريد الإلكتروني (مع تأكيد البريد مُفعَّل):
 *
 * 1. emailSignUp()     → Supabase ينشئ auth.users + يرسل بريد تأكيد
 * 2. DB Trigger        → يُنشئ profile (role=NULL) تلقائياً
 * 3. المستخدم يفتح الرابط → Supabase يُطلق SIGNED_IN event
 * 4. onAuthStateChange → getProfile() → profile موجود (role=NULL)
 * 5. needsRole = true  → شاشة اختيار الدور
 * 6. selectRole()      → يُحدِّث role في profiles
 * 7. المستخدم يدخل التطبيق ✅
 */

export interface SignupProfileMeta {
  title?: string;
  display_title?: string;
  company_name?: string;
  location?: string;
  phone?: string;
  email?: string;
}

const PUBLIC_GITHUB_PAGES_URL = 'https://nhdtcc100-ui.github.io/professional-jobs-app-prolink/';
const NATIVE_AUTH_CALLBACK_URL = 'com.prolink.app://auth-callback';

function isNativeCapacitorApp(): boolean {
  try {
    const cap = (window as any)?.Capacitor;
    return Boolean(cap?.isNativePlatform?.());
  } catch {
    return false;
  }
}

export function getWebAuthRedirectUrl(): string {
  if (typeof window === 'undefined') return PUBLIC_GITHUB_PAGES_URL;
  const origin = window.location.origin || '';
  if (
    isNativeCapacitorApp() ||
    origin.startsWith('capacitor://') ||
    origin.startsWith('ionic://') ||
    origin.startsWith('file://')
  ) {
    return PUBLIC_GITHUB_PAGES_URL;
  }
  try {
    const base = (import.meta as any).env?.BASE_URL || '/';
    const normalizedBase = base.startsWith('/') ? base : `/${base}`;
    return new URL(normalizedBase, origin).toString();
  } catch {
    return origin || PUBLIC_GITHUB_PAGES_URL;
  }
}

export const authService = {
  // ── Google OAuth ────────────────────────────────────────────────────────────
  async googleLogin() {
    const isNative = isNativeCapacitorApp();
    // على الويب (GitHub Pages): نمرر المسار الكامل /professional-jobs-app-prolink/ بدل أصل النطاق فقط
    // داخل تطبيق الهاتف (Capacitor): نفتح Chrome Custom Tab مع Deep Link للعودة مباشرة إلى التطبيق
    // ملاحظة مهمة في Supabase Dashboard -> Auth -> URL Configuration:
    // يجب تعيين Site URL إلى https://nhdtcc100-ui.github.io/professional-jobs-app-prolink/
    // وإضافة الروابط المسموحة في Redirect URLs حتى لا يعود المتصفح إلى localhost
    if (isNative) {
      const result = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: NATIVE_AUTH_CALLBACK_URL,
          skipBrowserRedirect: true,
          queryParams: {
            access_type: 'offline',
            prompt: 'select_account',
          }
        }
      });
      if (result.error) return result;
      const oauthUrl = result.data?.url;
      if (oauthUrl) {
        try {
          const { Browser } = await import('@capacitor/browser');
          await Browser.open({ url: oauthUrl, windowName: '_self' });
        } catch {
          window.location.assign(oauthUrl);
        }
      }
      return result;
    }

    return supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: getWebAuthRedirectUrl(),
        queryParams: {
          access_type: 'offline',
          prompt: 'select_account', // دائماً اطلب من المستخدم اختيار الحساب
        }
      }
    });
  },

  async handleOAuthCallbackUrl(rawUrl: string): Promise<boolean> {
    if (!rawUrl) return false;
    const isAuthDeepLink =
      rawUrl.startsWith(NATIVE_AUTH_CALLBACK_URL) ||
      rawUrl.includes('access_token=') ||
      rawUrl.includes('code=');
    if (!isAuthDeepLink) return false;

    try {
      const hashIdx = rawUrl.indexOf('#');
      const queryIdx = rawUrl.indexOf('?');
      const hashStr = hashIdx !== -1 ? rawUrl.slice(hashIdx + 1) : '';
      const queryEnd = hashIdx !== -1 && hashIdx > queryIdx ? hashIdx : rawUrl.length;
      const queryStr = queryIdx !== -1 ? rawUrl.slice(queryIdx + 1, queryEnd) : '';

      const hashParams = new URLSearchParams(hashStr);
      const queryParams = new URLSearchParams(queryStr);

      const code = queryParams.get('code');
      const accessToken = hashParams.get('access_token') || queryParams.get('access_token');
      const refreshToken = hashParams.get('refresh_token') || queryParams.get('refresh_token');

      let handled = false;
      if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (!error) handled = true;
      } else if (accessToken && refreshToken) {
        const { error } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        if (!error) handled = true;
      }

      if (isNativeCapacitorApp()) {
        try {
          const { Browser } = await import('@capacitor/browser');
          await Browser.close();
        } catch (_) {}
      }
      return handled;
    } catch (err) {
      console.warn('[authService.handleOAuthCallbackUrl] Error:', (err as Error).message);
      return false;
    }
  },

  // ── Email Login (with Rate Limiting) ────────────────────────────────────────
  async emailLogin(email: string, pass: string) {
    const cleanEmail = sanitizeInput(email, 255).toLowerCase();

    // 1. Validate format
    const emailCheck = validateEmail(cleanEmail);
    if (!emailCheck.valid) throw new Error(emailCheck.error);

    // 2. Check DB rate limit BEFORE hitting Supabase
    const rlCheck = await serverRateLimiter.check(cleanEmail);
    if (!rlCheck.allowed) {
      throw new Error(`⛔ الحساب مقفل مؤقتاً. حاول مجدداً بعد ${rlCheck.remainingMinutes} دقيقة`);
    }

    // 3. Attempt login
    const result = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password: pass,
    });

    if (result.error) {
      // Record DB failure
      await serverRateLimiter.record(cleanEmail, false);
      const { locked, remainingAttempts } = rateLimiter.recordFailure(cleanEmail);

      if (
        result.error.message?.toLowerCase().includes('email not confirmed') ||
        result.error.message?.toLowerCase().includes('email_not_confirmed')
      ) {
        throw new Error(
          '📧 بريدك الإلكتروني لم يُؤكَّد بعد. يرجى فحص صندوق البريد والنقر على رابط التأكيد.'
        );
      }

      if (locked) {
        throw new Error(`🔒 تم قفل الحساب مؤقتاً لمدة 15 دقيقة بسبب المحاولات المتعددة`);
      }
      throw new Error(
        remainingAttempts > 0
          ? `بيانات الدخول غير صحيحة. تبقّى ${remainingAttempts} محاولات`
          : 'بيانات الدخول غير صحيحة'
      );
    }

    // 4. Success — reset rate limiters
    await serverRateLimiter.record(cleanEmail, true);
    rateLimiter.reset(cleanEmail);
    return result;
  },

  // ── Email Sign Up ────────────────────────────────────────────────────────────
  /**
   * ✅ التدفق الصحيح (مع تأكيد البريد):
   * - ينشئ مستخدماً في auth.users
   * - DB Trigger يُنشئ profile تلقائياً (role=NULL)
   * - يُرسَل بريد التأكيد
   * - المستخدم يُوجَّه لرسالة "تحقق من بريدك"
   * - بعد التأكيد: onAuthStateChange → شاشة اختيار الدور
   */
  async emailSignUp(
    email: string,
    pass: string,
    name?: string,
    role: string = '',
    extraMeta: SignupProfileMeta = {}
  ) {
    const cleanEmail = sanitizeInput(email, 255).toLowerCase();
    const cleanName = name ? sanitizeInput(name, 100) : cleanEmail.split('@')[0];
    const cleanTitle = extraMeta.title ? sanitizeInput(extraMeta.title, 120) : '';
    const cleanCompany = extraMeta.company_name ? sanitizeInput(extraMeta.company_name, 100) : '';
    const cleanLocation = extraMeta.location ? sanitizeInput(extraMeta.location, 100) : '';
    const cleanPhone = extraMeta.phone ? sanitizeInput(extraMeta.phone, 30) : '';

    // Validate
    const emailCheck = validateEmail(cleanEmail);
    if (!emailCheck.valid) throw new Error(emailCheck.error);

    const passCheck = validatePassword(pass);
    if (!passCheck.valid) throw new Error(passCheck.error);

    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password: pass,
      options: {
        data: {
          full_name: cleanName,
          role: role || 'seeker',
          phone: cleanPhone,
          title: cleanTitle,
          display_title: cleanTitle,
          company_name: cleanCompany,
          location: cleanLocation,
          avatar_url: null,
        },
        emailRedirectTo: getWebAuthRedirectUrl(),
      }
    });

    if (error) throw error;

    // ── تحقق من حالة البريد وضمان إنشاء البروفايل فوراً بكافة البيانات ──────
    if (data.user) {
      await authService.ensureProfile(data.user.id, {
        name: cleanName,
        email: cleanEmail,
        phone: cleanPhone,
        role: role || 'seeker',
        title: cleanTitle,
        display_title: cleanTitle,
        company_name: cleanCompany,
        location: cleanLocation,
      });
    }

    return { data, error: null, requiresEmailConfirmation: false };
  },

  // ── Helper: ضمان وجود الـ Profile (Defense in Depth) ────────────────────────
  /**
   * إذا فشل الـ Trigger لأي سبب، هذه الدالة تضمن إنشاء الـ profile وتعبئة حقول التسجيل.
   * تُستدعى من onAuthStateChange أو فور التسجيل عند وجود Trigger أنشأ صفاً مبدئياً.
   */
  async ensureProfile(
    userId: string,
    userData: {
      name: string;
      email: string;
      phone?: string;
      role?: string;
      title?: string;
      display_title?: string;
      company_name?: string;
      location?: string;
    }
  ): Promise<void> {
    try {
      const { data: existing } = await supabase
        .from('profiles')
        .select('id, role, name, email, phone, title, display_title, company_name, location')
        .eq('id', userId)
        .maybeSingle() as any;

      const patch: Record<string, any> = {};
      if (userData.role && (!existing || existing.role !== userData.role)) patch.role = userData.role;
      if (userData.name && (!existing?.name || existing.name === 'مستخدم' || existing.name === 'مستخدم جديد')) {
        patch.name = sanitizeInput(userData.name, 100);
      }
      if (userData.email && (!existing?.email)) patch.email = userData.email;
      if (userData.phone && (!existing?.phone)) patch.phone = sanitizeInput(userData.phone, 30);
      if (userData.title && (!existing?.title)) patch.title = sanitizeInput(userData.title, 120);
      if ((userData.display_title || userData.title) && (!existing?.display_title)) {
        patch.display_title = sanitizeInput(userData.display_title || userData.title || '', 120);
      }
      if (userData.company_name && (!existing?.company_name)) {
        patch.company_name = sanitizeInput(userData.company_name, 100);
      }
      if (userData.location && (!existing?.location)) {
        patch.location = sanitizeInput(userData.location, 100);
      }

      if (existing) {
        if (Object.keys(patch).length > 0) {
          await supabase.from('profiles').update(patch as any).eq('id', userId);
        }
        return;
      }

      // إنشاء profile جديد مع كافة بيانات التسجيل (تبقى role=null عند دخول Google لأول مرة لإظهار شاشة إكمال البيانات)
      await supabase.from('profiles').insert({
        id: userId,
        name: sanitizeInput(userData.name, 100),
        email: userData.email,
        phone: userData.phone || '',
        role: userData.role ? userData.role : null,
        title: userData.title ? sanitizeInput(userData.title, 120) : '',
        display_title: (userData.display_title || userData.title) ? sanitizeInput(userData.display_title || userData.title || '', 120) : '',
        company_name: userData.company_name ? sanitizeInput(userData.company_name, 100) : '',
        location: userData.location ? sanitizeInput(userData.location, 100) : '',
        is_pro: false,
        bio: ''
      } as any);
    } catch (err) {
      // نتجاهل الأخطاء (ON CONFLICT في الـ Trigger يعالجها)
      console.warn('[authService.ensureProfile] Skipped:', (err as Error).message);
    }
  },

  // ── Phone Auth (normalized, no duplicates, legacy domain support) ─────────────
  /**
   * تسجيل الدخول/التسجيل عبر رقم الهاتف مع التنسيق الموحد ومنع التكرار نهائياً:
   * - توحيد أرقام الهواتف العراقية والدولية (مثل 0770... / +964770... / 770...)
   * - دعم الحسابات السابقة التي أنشئت تحت نطاقات مختلفة (@prolink.internal, @prolink.phone, إلخ)
   * - منع إنشاء حسابات مكررة لنفس الرقم
   */
  async phoneAuth(
    phone: string,
    pass: string,
    name?: string,
    role: string = '',
    mode: 'login' | 'signup' = 'login',
    extraMeta: SignupProfileMeta = {}
  ) {
    let cleanPhone = phone.replace(/\D/g, '');
    if (cleanPhone.startsWith('00964')) {
      cleanPhone = cleanPhone.slice(5);
    } else if (cleanPhone.startsWith('964')) {
      cleanPhone = cleanPhone.slice(3);
    }
    if (cleanPhone.startsWith('7') && cleanPhone.length === 10) {
      cleanPhone = '0' + cleanPhone;
    }
    if (!cleanPhone || cleanPhone.length < 10) throw new Error('رقم الهاتف غير صحيح');

    // Rate limit by phone number (client + server, fail-closed)
    const rlCheck = rateLimiter.check(cleanPhone);
    if (!rlCheck.allowed) {
      throw new Error(`⛔ الرقم مقفل مؤقتاً. حاول مجدداً بعد ${rlCheck.remainingMinutes} دقيقة`);
    }
    const serverCheck = await serverRateLimiter.check(cleanPhone);
    if (!serverCheck.allowed) {
      throw new Error(`⛔ الرقم مقفل مؤقتاً. حاول مجدداً بعد ${serverCheck.remainingMinutes ?? 15} دقيقة`);
    }

    // النطاقات التاريخية والحالية التي قد يكون الحساب مسجلاً بها
    const candidateEmails = [
      `${cleanPhone}@prolink.internal`,
      `${cleanPhone}@prolink.phone`,
      `phone_${cleanPhone}@prolink.app`,
      `${cleanPhone}@prolink.com`,
      `phone_${cleanPhone}@prolink.demo`,
    ];

    // ── 1. في وضع تسجيل الدخول (login): جرب النطاقات السابقة ───────────────────
    for (const emailAttempt of candidateEmails) {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: emailAttempt,
        password: pass,
      });

      if (!error && data?.session) {
        // ✅ تسجيل دخول ناجح
        rateLimiter.reset(cleanPhone);
        await serverRateLimiter.record(cleanPhone, true);
        return { data, error: null, isNewUser: false };
      }
    }

    // إذا كنا في وضع تسجيل الدخول فقط وفشلت المحاولات → لا تنشئ مستخدماً جديداً مطلقاً
    if (mode === 'login') {
      await serverRateLimiter.record(cleanPhone, false);
      const { locked, remainingAttempts } = rateLimiter.recordFailure(cleanPhone);
      if (locked) throw new Error('🔒 تم قفل الحساب مؤقتاً لمدة 15 دقيقة');
      throw new Error(
        remainingAttempts > 0
          ? `بيانات الدخول غير صحيحة. تبقّى ${remainingAttempts} محاولات`
          : 'بيانات الدخول غير صحيحة'
      );
    }

    // ── 2. في وضع إنشاء الحساب (signup) ────────────────────────────────────────
    // تحقق أولاً هل يوجد حساب مسجل مسبقاً بنفس رقم الهاتف لمنع تكرار المستخدمين
    try {
      const { data: existingProfiles } = await supabase
        .from('profiles')
        .select('id, phone')
        .eq('phone', cleanPhone)
        .limit(1);

      if (existingProfiles && existingProfiles.length > 0) {
        throw new Error('⚠️ رقم الهاتف هذا مسجل مسبقاً بالفعل في المنصة. يرجى التبديل إلى "تسجيل الدخول" وإدخال كلمة المرور.');
      }
    } catch (checkErr: any) {
      if (checkErr.message?.includes('مسجل مسبقاً')) {
        throw checkErr;
      }
      console.warn('[authService.phoneAuth] Existing phone check error:', checkErr);
    }

    const { locked } = rateLimiter.recordFailure(cleanPhone);
    if (locked) throw new Error('🔒 تم قفل الرقم مؤقتاً لمدة 15 دقيقة');

    const primaryInternalEmail = `${cleanPhone}@prolink.internal`;

    const cleanTitle = extraMeta.title ? sanitizeInput(extraMeta.title, 120) : '';
    const cleanCompany = extraMeta.company_name ? sanitizeInput(extraMeta.company_name, 100) : '';
    const cleanLocation = extraMeta.location ? sanitizeInput(extraMeta.location, 100) : '';

    const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
      email: primaryInternalEmail,
      password: pass,
      options: {
        data: {
          full_name: sanitizeInput(name || 'مستخدم جديد', 100),
          role: role || 'seeker',
          phone: cleanPhone,
          title: cleanTitle,
          display_title: cleanTitle,
          company_name: cleanCompany,
          location: cleanLocation,
          avatar_url: null,
        },
      }
    });

    if (signUpError) {
      // إذا كان البريد الداخلي موجوداً مسبقاً في auth.users
      if (signUpError.message?.toLowerCase().includes('already registered')) {
        throw new Error('⚠️ هذا الحساب مسجل مسبقاً بالفعل. يرجى التبديل إلى "تسجيل الدخول".');
      }
      throw new Error(signUpError.message || 'فشل إنشاء حساب الهاتف');
    }

    // ✅ تسجيل ناجح
    rateLimiter.reset(cleanPhone);
    await serverRateLimiter.record(cleanPhone, true);

    if (signUpData.user) {
      await authService.ensureProfile(signUpData.user.id, {
        name: sanitizeInput(name || 'مستخدم جديد', 100),
        email: primaryInternalEmail,
        phone: cleanPhone,
        role: role || 'seeker',
        title: cleanTitle,
        display_title: cleanTitle,
        company_name: cleanCompany,
        location: cleanLocation,
      });
    }

    return { data: signUpData, error: null, isNewUser: true };
  },

  // ── Logout ───────────────────────────────────────────────────────────────────
  async logout() {
    return supabase.auth.signOut();
  },

  // ── Resend Verification Email ────────────────────────────────────────────────
  async resendVerification(email: string) {
    const cleanEmail = sanitizeInput(email, 255).toLowerCase();
    return supabase.auth.resend({ type: 'signup', email: cleanEmail });
  },

  // ── Role Selection (شاشة اختيار الدور أو تحويل نوع الحساب) ──────────────────
  async selectRole(
    userId: string, 
    role: 'seeker' | 'employer' | 'freelancer', 
    userData: Record<string, unknown> = {}
  ) {
    const extraUpdates: Record<string, any> = {};
    if (userData.full_name) extraUpdates.name = sanitizeInput(userData.full_name as string, 100);
    if (userData.name) extraUpdates.name = sanitizeInput(userData.name as string, 100);
    if (userData.title) extraUpdates.title = sanitizeInput(userData.title as string, 120);
    if (userData.display_title) extraUpdates.display_title = sanitizeInput(userData.display_title as string, 120);
    if (userData.displayTitle) extraUpdates.display_title = sanitizeInput(userData.displayTitle as string, 120);
    if (!extraUpdates.title && extraUpdates.display_title) extraUpdates.title = extraUpdates.display_title;
    if (userData.company_name) extraUpdates.company_name = sanitizeInput(userData.company_name as string, 100);
    if (userData.companyName) extraUpdates.company_name = sanitizeInput(userData.companyName as string, 100);
    if (userData.specialty) extraUpdates.specialty = sanitizeInput(userData.specialty as string, 100);
    if (userData.freelancer_type) extraUpdates.freelancer_type = userData.freelancer_type;
    if (userData.freelancerType) extraUpdates.freelancer_type = userData.freelancerType;
    if (userData.home_address) extraUpdates.home_address = sanitizeInput(userData.home_address as string, 200);
    if (userData.homeAddress) extraUpdates.home_address = sanitizeInput(userData.homeAddress as string, 200);
    if (userData.service_request) extraUpdates.service_request = sanitizeInput(userData.service_request as string, 500);
    if (userData.serviceRequest) extraUpdates.service_request = sanitizeInput(userData.serviceRequest as string, 500);
    if (userData.location) extraUpdates.location = sanitizeInput(userData.location as string, 100);
    if (userData.phone) extraUpdates.phone = sanitizeInput(userData.phone as string, 30);
    if (userData.email) extraUpdates.email = sanitizeInput(userData.email as string, 255);

    // قصر الدور المُعيَّن من العميل على الأدوار المصرّح بها فقط (منع ترفيع الصلاحيات)
    const safeRole: 'seeker' | 'employer' | 'freelancer' =
      role === 'employer' ? 'employer' : role === 'freelancer' ? 'freelancer' : 'seeker';

    // مزامنة البيانات أيضاً في auth.users metadata
    try {
      await supabase.auth.updateUser({
        data: {
          role: safeRole,
          ...(extraUpdates.name ? { full_name: extraUpdates.name } : {}),
          ...(extraUpdates.title ? { title: extraUpdates.title, display_title: extraUpdates.title } : {}),
          ...(extraUpdates.company_name ? { company_name: extraUpdates.company_name } : {}),
          ...(extraUpdates.location ? { location: extraUpdates.location } : {}),
        }
      });
    } catch (_) {}

    // 1. تحقق أولاً إذا كان الحساب والملف الشخصي موجوداً بالفعل
    const { data: existing } = await supabase
      .from('profiles')
      .select('id, name, role')
      .eq('id', userId)
      .maybeSingle();

    if (existing) {
      // ✅ الحساب موجود: نُحدِّث الدور (role) مع أي بيانات إضافية
      return supabase
        .from('profiles')
        .update({ role: safeRole, ...extraUpdates })
        .eq('id', userId);
    }

    // 2. مستخدم جديد لأول مرة عند التسجيل:
    const cleanName = sanitizeInput(
      (userData?.full_name as string) ||
      (userData?.name as string) ||
      ((userData?.email as string) || '').split('@')[0] ||
      'مستخدم جديد',
      100
    );

    const profileData = {
      id: userId,
      name: cleanName,
      email: (userData?.email as string) || '',
      avatar_url: (userData?.avatar_url as string) || null,
      phone: (userData?.phone as string) || '',
      role: safeRole,
      is_pro: false,
      bio: '',
      ...extraUpdates,
    };

    // upsert: سينشئ إذا لم يكن موجوداً
    return supabase.from('profiles').upsert(profileData as any, {
      onConflict: 'id',
      ignoreDuplicates: false,
    });
  },

  // ── Get Profile (admin status read from DB, never hardcoded) ─────────────────
  async getProfile(userId: string) {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle() as any;

    if (data) {
      // ✅ Admin status comes ONLY from DB column `is_admin` — never from client logic
      const isAdmin = data.is_admin === true;
      return {
        data: {
          ...data,
          is_admin: isAdmin,
          isAdmin: isAdmin,
        },
        error
      };
    }
    return { data, error };
  }
};

export const unifiedAuth = async (
  identifier: string, 
  pass: string, 
  name?: string, 
  mode: "login" | "signup" = "login",
  role: 'seeker' | 'employer' | 'freelancer' = 'seeker',
  extraMeta: SignupProfileMeta = {}
) => {
  const cleanId = identifier.trim();
  const isEmail = cleanId.includes("@");
  
  if (isEmail) {
    if (mode === "login") {
      return authService.emailLogin(cleanId, pass);
    } else {
      if (!name || name.trim().length < 2) {
        throw new Error("الاسم الكامل مطلوب وإنشائه يتطلب حرفين على الأقل");
      }
      return authService.emailSignUp(cleanId, pass, name, role, extraMeta);
    }
  } else {
    return authService.phoneAuth(cleanId, pass, name, role, mode, extraMeta);
  }
};

