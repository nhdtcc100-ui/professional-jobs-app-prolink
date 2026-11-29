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

async function openGuestHome(page: Page, waitUntil: 'domcontentloaded' | 'networkidle' = 'domcontentloaded') {
  await page.goto(APP_URL, { waitUntil });
  await enterGuestMode(page);
  if (waitUntil === 'networkidle') {
    await page.waitForLoadState('networkidle');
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
  expect(openDuration).toBeLessThan(2000);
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
  await openGuestHome(page, 'networkidle');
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

  await openGuestHome(page, 'networkidle');

  const failedCalls = apiCalls.filter((call) => call.status >= 400);
  console.log(`API Calls (${apiCalls.length} total)`);
  apiCalls.forEach((call) => console.log(`  ${call.status} ${call.url}: ${call.duration.toFixed(0)}ms`));

  expect(failedCalls).toEqual([]);
  expect(apiCalls.filter((call) => call.duration > 3000)).toEqual([]);
});
