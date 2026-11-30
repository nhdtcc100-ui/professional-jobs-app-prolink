import { test, expect, type Page } from '@playwright/test';

const APP_URL = 'http://127.0.0.1:3000';

const TEST_JOB = {
  id: '11111111-1111-4111-8111-111111111111',
  title: 'مطور واجهات أمامية',
  company: 'شركة الاختبار',
  location: 'بغداد',
  salary: '1,500,000 د.ع',
  job_type: 'دوام كامل',
  working_hours: '8 ساعات',
  image_url: null,
  description: 'نبحث عن مطور واجهات أمامية للعمل على تطبيق مهني حديث.',
  requirements: 'React وTypeScript وتجربة العمل ضمن فريق.',
  created_at: '2026-11-28T08:00:00.000Z',
  employer_id: '22222222-2222-4222-8222-222222222222',
  is_active: true,
};

test.beforeEach(async ({ page }) => {
  await page.route('**/rest/v1/platform_settings?*', async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{ key: 'nav_style', value: 'dock' }]),
    });
  });

  await page.route('**/rest/v1/posts?*', async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '[]',
    });
  });

  await page.route('**/rest/v1/jobs?*', async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([TEST_JOB]),
    });
  });

  await page.route('**/rest/v1/profiles?*', async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '[]',
    });
  });
});

async function enterGuestMode(page: Page) {
  await page.getByRole('button', { name: 'تصفح بدون تسجيل الدخول' }).click();
  await expect(page.locator('nav:visible').first()).toBeVisible();
  await page.getByRole('button', { name: 'الرئيسية', exact: true }).click();
  await expect(page.getByText('التغذية المباشرة', { exact: true })).toBeVisible();
}

async function openGuestHome(page: Page, waitForHome = false) {
  await page.goto(APP_URL, { waitUntil: 'domcontentloaded' });
  await enterGuestMode(page);
  if (waitForHome) {
    await expect(page.getByText('التغذية المباشرة', { exact: true }).first()).toBeVisible();
  }
}

test('تحميل الصفحة الرئيسية بسرعة', async ({ page }) => {
  const startTime = Date.now();

  await page.goto(APP_URL, { waitUntil: 'domcontentloaded' });
  const loadTime = Date.now() - startTime;

  expect(loadTime).toBeLessThan(3000);
  await expect(page.getByRole('heading', { name: 'PROLINK' })).toBeVisible();

  await enterGuestMode(page);
  await expect(page.getByRole('main')).toBeVisible();
});

test('استخدام خط Cairo المحلي في كامل الواجهة', async ({ page }) => {
  await page.goto(APP_URL, { waitUntil: 'domcontentloaded' });
  await page.evaluate(async () => {
    await document.fonts.load('16px "Cairo Variable"', 'مرحبا');
    await document.fonts.ready;
  });

  const fontState = await page.evaluate(() => ({
    family: getComputedStyle(document.body).fontFamily,
    loaded: document.fonts.check('16px "Cairo Variable"', 'مرحبا'),
  }));

  expect(fontState.family).toContain('Cairo Variable');
  expect(fontState.family).not.toContain('Noto Kufi');
  expect(fontState.loaded).toBe(true);
});

test('اختيار صورة من مكتبة الهاتف ثم رفعها ونشرها', async ({ page }) => {
  const userId = '22222222-2222-4222-8222-222222222222';
  const tinyPng = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=';
  const postText = 'منشور تجريبي بصورة من مكتبة الهاتف';
  let uploadedObjectPath: string | null = null;
  let publishedImageUrl: string | null = null;

  await page.addInitScript(({ userId, tinyPng }) => {
    const now = Math.floor(Date.now() / 1000);
    const profile = {
      id: userId,
      name: 'صاحب عمل اختبار',
      email: 'employer@example.com',
      role: 'employer',
      companyName: 'شركة الاختبار',
      isActive: true,
    };
    localStorage.setItem('prolink_cached_user', JSON.stringify(profile));
    localStorage.setItem('prolink_active_tab', 'home');
    localStorage.setItem('prolink_onboarding_done', 'true');
    localStorage.setItem('prolink_v2_auth_session', JSON.stringify({
      access_token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIyMjIyMjIyMi0yMjIyLTQyMjItODIyMi0yMjIyMjIyMjIyMiIsImV4cCI6MTk5OTk5OTk5OX0.test-signature',
      refresh_token: 'test-refresh-token',
      expires_at: now + 3600,
      token_type: 'bearer',
      user: {
        id: userId,
        email: profile.email,
        user_metadata: { full_name: profile.name, role: profile.role },
      },
    }));
    Object.assign(window, {
      __prolinkNativePhotoOptions: null,
      CapacitorCustomPlatform: { name: 'android' },
      Capacitor: {
        PluginHeaders: [{
          name: 'Camera',
          methods: [{ name: 'getPhoto', rtype: 'promise' }],
        }],
        nativePromise: async (_pluginName: string, methodName: string, options: unknown) => {
          if (methodName !== 'getPhoto') throw new Error(`Unexpected native method: ${methodName}`);
          Object.assign(window, { __prolinkNativePhotoOptions: options });
          return {
            base64String: tinyPng,
            format: 'png',
            webPath: `http://127.0.0.1:3000/_capacitor_file_/native-photo.png`,
          };
        },
      },
    });
  }, { userId, tinyPng });

  await page.route('**/storage/v1/object/images/**', async (route) => {
    expect(route.request().method()).toBe('POST');
    expect((await route.request().postDataBuffer())?.length ?? 0).toBeGreaterThan(0);
    uploadedObjectPath = new URL(route.request().url()).pathname.split('/object/images/')[1] || null;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ Key: 'uploaded' }),
    });
  });

  await page.route('**/rest/v1/posts**', async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      return;
    }
    const rows = route.request().postDataJSON();
    const payload = Array.isArray(rows) ? rows[0] : rows;
    if (!payload || typeof payload !== 'object' || !('image_url' in payload)) {
      await route.fallback();
      return;
    }
    publishedImageUrl = payload.image_url;
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify([payload]),
    });
  });

  await page.goto(APP_URL, { waitUntil: 'domcontentloaded' });
  await page.getByText('صورة', { exact: true }).click();

  await expect(page.locator('img[alt="Attachment"]')).toBeVisible();
  const nativeOptions = await page.evaluate(() => (window as any).__prolinkNativePhotoOptions);
  expect(nativeOptions.source).toBe('PHOTOS');
  expect(nativeOptions.resultType).toBe('base64');

  await page.locator('#post-content').fill(postText);
  await page.getByRole('button', { name: /نشر الآن/ }).click();
  await expect(page.getByText(postText, { exact: true }).first()).toBeVisible({ timeout: 15000 });
  expect(uploadedObjectPath).toBeTruthy();
  expect(publishedImageUrl).toBeTruthy();
  expect(new URL(publishedImageUrl!).pathname).toContain(`/images/${uploadedObjectPath}`);
});

for (const scenario of [
  { name: 'الحفاظ على حساب الباحث المسجل عند وجود دور قديم في بيانات المصادقة', storedRole: 'seeker', rpcStatus: 200 },
  { name: 'دخول الحسابات القديمة بلا دور كباحث دون شاشة اختيار الدور', storedRole: '', rpcStatus: 200 },
  { name: 'فتح الحساب عند غياب دالة البروفايل في الإنتاج', storedRole: 'seeker', rpcStatus: 404 },
]) {
  test(scenario.name, async ({ page }) => {
    const userId = '33333333-3333-4333-8333-333333333333';
    const profile = {
      id: userId,
      name: 'باحث اختبار',
      email: 'seeker@example.com',
      role: scenario.storedRole,
      isActive: true,
      is_admin: false,
    };
    const roleUpdates: unknown[] = [];
    let fallbackUsed = false;

    await page.addInitScript(({ userId, profile }) => {
      const now = Math.floor(Date.now() / 1000);
      localStorage.setItem('prolink_cached_user', JSON.stringify({ ...profile, role: 'employer' }));
      localStorage.setItem('prolink_active_tab', 'home');
      localStorage.setItem('prolink_onboarding_done', 'true');
      localStorage.setItem('prolink_v2_auth_session', JSON.stringify({
        access_token: `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${btoa(JSON.stringify({ sub: userId, exp: 1999999999 }))}.test-signature`,
        refresh_token: 'test-refresh-token',
        expires_at: now + 3600,
        token_type: 'bearer',
        user: {
          id: userId,
          email: profile.email,
          user_metadata: { full_name: profile.name, role: 'employer' },
        },
      }));
    }, { userId, profile });

    await page.route('**/rest/v1/rpc/prolink_get_my_profile', async (route) => {
      await route.fulfill({
        status: scenario.rpcStatus,
        contentType: 'application/json',
        body: JSON.stringify(scenario.rpcStatus === 200 ? profile : { message: 'Not found' }),
      });
    });

    await page.route('**/rest/v1/profiles?*', async (route) => {
      if (route.request().method() === 'GET') {
        if (new URL(route.request().url()).searchParams.get('id') === `eq.${userId}`) {
          fallbackUsed = true;
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([profile]),
        });
        return;
      }
      const rows = route.request().postDataJSON();
      const payload = Array.isArray(rows) ? rows[0] : rows;
      if (payload && typeof payload === 'object' && 'role' in payload) {
        roleUpdates.push(payload.role);
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });

    await page.goto(APP_URL, { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('التغذية المباشرة', { exact: true }).first()).toBeVisible({ timeout: 15000 });
    await expect.poll(async () => page.evaluate(() => {
      const cached = JSON.parse(localStorage.getItem('prolink_cached_user') || 'null');
      return cached?.role;
    })).toBe('seeker');
    await expect(page.getByText('حدّد كيف ستستخدم المنصة لتُخصَّص لك الواجهة والصلاحيات المناسبة', { exact: true })).toHaveCount(0);
    expect(roleUpdates).not.toContain('employer');
    if (scenario.storedRole) expect(roleUpdates).toHaveLength(0);
    if (scenario.rpcStatus === 404) expect(fallbackUsed).toBe(true);
  });
}

test('فتح المنصة من الجلسة دون شاشة خطأ عند تعذر تحميل البروفايل', async ({ page }) => {
  const userId = '44444444-4444-4444-8444-444444444444';

  await page.addInitScript((userId) => {
    const now = Math.floor(Date.now() / 1000);
    localStorage.setItem('prolink_active_tab', 'home');
    localStorage.setItem('prolink_onboarding_done', 'true');
    localStorage.setItem('prolink_v2_auth_session', JSON.stringify({
      access_token: `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${btoa(JSON.stringify({ sub: userId, exp: 1999999999 }))}.test-signature`,
      refresh_token: 'test-refresh-token',
      expires_at: now + 3600,
      token_type: 'bearer',
      user: { id: userId, email: 'recovery@example.com', user_metadata: { full_name: 'حساب الاستعادة' } },
    }));
  }, userId);

  await page.route('**/rest/v1/rpc/prolink_get_my_profile', async (route) => {
    await route.fulfill({ status: 404, contentType: 'application/json', body: '{"message":"Not found"}' });
  });
  await page.route('**/rest/v1/profiles**', async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ status: 503, contentType: 'application/json', body: '{"message":"Unavailable"}' });
      return;
    }
    await route.fulfill({ status: 403, contentType: 'application/json', body: '{"message":"Forbidden"}' });
  });

  await page.goto(APP_URL, { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('التغذية المباشرة', { exact: true }).first()).toBeVisible({ timeout: 5000 });
  await expect(page.getByRole('heading', { name: 'تعذر تحميل بيانات الحساب' })).toHaveCount(0);
  await expect(page.getByText('جاري التحميل في منصة عمل...', { exact: true })).toHaveCount(0);
  await expect.poll(async () => page.evaluate(() => {
    const cached = JSON.parse(localStorage.getItem('prolink_cached_user') || 'null');
    return { role: cached?.role, isAdmin: cached?.isAdmin, name: cached?.name };
  })).toEqual({ role: 'seeker', isAdmin: false, name: 'حساب الاستعادة' });
});

test('قراءة البروفايل من الأعمدة العامة عند منع القراءة الكاملة', async ({ page }) => {
  const userId = '55555555-5555-4555-8555-555555555555';
  const profile = {
    id: userId,
    name: 'باحث الأعمدة العامة',
    role: 'seeker',
    is_active: true,
  };
  let publicFallbackUsed = false;

  await page.addInitScript(({ userId, profile }) => {
    const now = Math.floor(Date.now() / 1000);
    localStorage.setItem('prolink_active_tab', 'home');
    localStorage.setItem('prolink_onboarding_done', 'true');
    localStorage.setItem('prolink_v2_auth_session', JSON.stringify({
      access_token: `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${btoa(JSON.stringify({ sub: userId, exp: 1999999999 }))}.test-signature`,
      refresh_token: 'test-refresh-token',
      expires_at: now + 3600,
      token_type: 'bearer',
      user: { id: userId, email: 'public-columns@example.com', user_metadata: { full_name: 'اسم مؤقت' } },
    }));
  }, { userId, profile });

  await page.route('**/rest/v1/rpc/prolink_get_my_profile', async (route) => {
    await route.fulfill({ status: 404, contentType: 'application/json', body: '{"message":"Not found"}' });
  });
  await page.route('**/rest/v1/profiles?*', async (route) => {
    if (route.request().method() !== 'GET') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
      return;
    }
    const select = new URL(route.request().url()).searchParams.get('select') || '';
    if (select === '*') {
      await route.fulfill({ status: 403, contentType: 'application/json', body: '{"message":"permission denied"}' });
      return;
    }
    if (select.includes('id') && select.includes('role')) publicFallbackUsed = true;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([profile]) });
  });

  await page.goto(APP_URL, { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('التغذية المباشرة', { exact: true }).first()).toBeVisible({ timeout: 15000 });
  await expect.poll(async () => page.evaluate(() => {
    const cached = JSON.parse(localStorage.getItem('prolink_cached_user') || 'null');
    return cached?.name;
  })).toBe(profile.name);
  expect(publicFallbackUsed).toBe(true);
});

test('فتح تفاصيل وظيفة بسرعة', async ({ page }) => {
  await openGuestHome(page);
  await page.getByRole('button', { name: 'الوظائف', exact: true }).click();

  const firstJobCard = page.locator('[data-testid="job-card"]:visible').first();
  await expect(firstJobCard).toBeVisible({ timeout: 15000 });

  const start = Date.now();
  await firstJobCard.click();
  const clickDuration = Date.now() - start;

  await expect(page.getByRole('heading', { name: 'تفاصيل الوظيفة ومتطلباتها' })).toBeVisible({ timeout: 5000 });
  const openDuration = Date.now() - start;
  console.log(`Job click: ${clickDuration}ms, details visible: ${openDuration}ms`);
  expect(openDuration).toBeLessThan(5000);
});

test('قياس Core Web Vitals', async ({ page }) => {
  await page.addInitScript(() => {
    const entries: Array<{ startTime: number; element: string }> = [];
    Object.assign(window, { __prolinkLcpEntries: entries });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const element = (entry as any).element as Element | undefined;
        entries.push({
          startTime: entry.startTime,
          element: element ? `${element.tagName}.${element.className}`.slice(0, 180) : 'unknown',
        });
      }
    }).observe({ type: 'largest-contentful-paint', buffered: true });
  });
  await openGuestHome(page, true);
  await page.waitForTimeout(3000);

  const lcpEntries = await page.evaluate(() => {
    return (window as any).__prolinkLcpEntries as Array<{ startTime: number; element: string }>;
  });
  const lcp = lcpEntries.length > 0 ? Math.max(...lcpEntries.map((entry) => entry.startTime)) : null;
  const lcpElement = lcpEntries.find((entry) => entry.startTime === lcp)?.element;

  console.log(`LCP: ${lcp?.toFixed(0) ?? 'unavailable'}ms, element: ${lcpElement ?? 'unknown'}`);
  if (lcp === null) {
    const fcp = await page.evaluate(() => {
      return performance.getEntriesByType('paint').find((entry) => entry.name === 'first-contentful-paint')?.startTime ?? null;
    });
    console.log(`Chromium did not expose LCP; FCP: ${fcp?.toFixed(0) ?? 'unavailable'}ms`);
    expect(fcp).not.toBeNull();
    expect(fcp!).toBeLessThan(2500);
  } else {
    expect(lcp).toBeLessThan(2500);
  }

  const cls = await page.evaluate(() => {
    return new Promise<number>((resolve) => {
      let clsValue = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (!(entry as any).hadRecentInput) {
            clsValue += entry.value;
          }
        }
        resolve(clsValue);
      }).observe({ type: 'layout-shift', buffered: true });

      setTimeout(() => resolve(clsValue), 3000);
    });
  });

  console.log(`CLS: ${cls.toFixed(3)}`);
  expect(cls).toBeLessThan(0.1);
});

test('تجربة الموبايل (iPhone 12)', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15',
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();

  const start = Date.now();
  await page.goto(APP_URL, { waitUntil: 'domcontentloaded' });
  const loadTime = Date.now() - start;

  console.log(`Mobile Load Time: ${loadTime}ms`);
  expect(loadTime).toBeLessThan(4000);

  await enterGuestMode(page);
  await expect(page.locator('nav:visible').first()).toBeVisible({ timeout: 5000 });
  await expect(page.getByRole('button', { name: 'الرئيسية', exact: true })).toBeVisible();

  await context.close();
});

test('فحص طلبات الشبكة للصفحة الرئيسية', async ({ page }) => {
  const apiCalls: { url: string; duration: number; status: number }[] = [];

  page.on('response', (response) => {
    const pathname = new URL(response.url()).pathname;
    if (!/\/(rest|auth|storage)\/v1\//.test(pathname)) return;

    const timing = response.request().timing();
    apiCalls.push({
      url: pathname.replace(/^.*\/rest\/v1\//, ''),
      duration: Math.max(0, timing.responseEnd - timing.requestStart),
      status: response.status(),
    });
  });

  await openGuestHome(page, true);

  const failedCalls = apiCalls.filter((call) => call.status >= 400);
  console.log(`API Calls (${apiCalls.length} total)`);
  apiCalls.forEach((call) => console.log(`  ${call.status} ${call.url}: ${call.duration.toFixed(0)}ms`));

  expect(failedCalls).toEqual([]);
  expect(apiCalls.filter((call) => call.duration > 3000)).toEqual([]);
});
