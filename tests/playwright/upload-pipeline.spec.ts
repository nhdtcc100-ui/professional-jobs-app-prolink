import { test, expect, type Page } from '@playwright/test';

const APP_URL = 'http://127.0.0.1:3000';
const seekerId = '11111111-1111-4111-8111-111111111111';
const employerId = '22222222-2222-4222-8222-222222222222';
const adminId = '33333333-3333-4333-8333-333333333333';
const tinyPng = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=';
const cvBuffer = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF');

const seeker = {
  id: seekerId,
  auth_id: seekerId,
  name: 'باحث اختبار',
  email: 'seeker@example.com',
  role: 'seeker',
  isActive: true,
  cv_url: '',
  skills: [],
};

const employer = {
  id: employerId,
  auth_id: employerId,
  name: 'صاحب عمل اختبار',
  email: 'employer@example.com',
  role: 'employer',
  companyName: 'شركة الاختبار',
  isActive: true,
};

const admin = {
  ...employer,
  id: adminId,
  auth_id: adminId,
  name: 'مشرف اختبار',
  email: 'admin@example.com',
  role: 'admin',
};

type TestUser = typeof seeker | typeof employer | typeof admin;

async function seedSession(page: Page, user: TestUser, activeTab: string) {
  await page.addInitScript(({ currentUser, session, tab }) => {
    localStorage.setItem('prolink_cached_user', JSON.stringify(currentUser));
    localStorage.setItem('prolink_active_tab', tab);
    localStorage.setItem('prolink_onboarding_done', 'true');
    localStorage.setItem('prolink_v2_auth_session', JSON.stringify(session));
  }, {
    currentUser: user,
    tab: activeTab,
    session: {
      access_token: 'test-access-token',
      refresh_token: 'test-refresh-token',
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: {
        id: user.id,
        aud: 'authenticated',
        role: 'authenticated',
        email: user.email,
        app_metadata: {},
        user_metadata: {},
        created_at: '2026-01-01T00:00:00.000Z',
      },
    },
  });
}

async function mockProfileApi(page: Page, user: TestUser, profileRows: unknown[] = [user]) {
  await page.route('**/auth/v1/**', route => route.fulfill({ status: 200, json: user }));
  await page.route('**/rest/v1/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const table = url.pathname.split('/').pop() || '';
    if (table === 'rpc' && url.pathname.includes('prolink_get_my_profile')) {
      return route.fulfill({ status: 200, json: user });
    }
    if (table === 'profiles' && request.method() === 'GET') {
      return route.fulfill({ status: 200, json: profileRows });
    }
    if (table === 'profiles' && request.method() === 'PATCH') {
      return route.fulfill({ status: 200, json: profileRows });
    }
    return route.fulfill({ status: 200, json: [] });
  });
}

for (const scenario of [
  { name: 'يرفع الباحث سيرته عبر التخزين الخاص ويحفظ رابطها', zeroRows: false },
  { name: 'لا يظهر نجاح السيرة عندما لا تحفظ قاعدة البيانات أي صف', zeroRows: true },
]) {
  test(scenario.name, async ({ page }) => {
    let uploadedPath = '';
    const cvPatches: Record<string, any>[] = [];

    await seedSession(page, seeker, 'profile');
    await mockProfileApi(page, seeker);
    await page.route('**/rest/v1/profiles?*', async route => {
      if (route.request().method() !== 'PATCH') return route.fallback();
      const patch = route.request().postDataJSON() as Record<string, any>;
      if (patch.cv_url !== undefined) cvPatches.push(patch);
      await route.fulfill({ status: 200, json: scenario.zeroRows ? [] : [{ ...seeker, ...patch }] });
    });
    await page.route('**/storage/v1/object/resumes/**', async route => {
      expect(route.request().method()).toBe('POST');
      expect((await route.request().postDataBuffer())?.length ?? 0).toBeGreaterThan(0);
      uploadedPath = new URL(route.request().url()).pathname.split('/object/resumes/')[1] || '';
      await route.fulfill({ status: 200, json: { Key: 'uploaded' } });
    });

    await page.goto(APP_URL, { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'السيرة الذاتية (CV)' })).toBeVisible();
    await page.locator('#cv-file-input').setInputFiles({ name: 'cv.pdf', mimeType: 'application/pdf', buffer: cvBuffer });

    if (scenario.zeroRows) {
      await expect(page.getByText(/فشل حفظ السيرة الذاتية:.*لم يُحفظ التغيير/)).toBeVisible();
      await expect(page.getByText('✅ تم رفع وتثبيت السيرة الذاتية بنجاح!')).toHaveCount(0);
    } else {
      await expect(page.getByText('✅ تم رفع وتثبيت السيرة الذاتية بنجاح!')).toBeVisible();
      await expect(page.getByRole('button', { name: 'تحميل الملف المرفق' })).toBeVisible();
    }
    expect(uploadedPath.startsWith(`${seekerId}/cv-`)).toBe(true);
    expect(cvPatches).toHaveLength(1);
    expect(cvPatches[0].cv_url).toContain(`/resumes/${uploadedPath}`);
  });
}

test('يرفع صورة الوظيفة فعلياً وينشر رابطها بدلاً من صورة الحساب', async ({ page }) => {
  let uploadedPath = '';
  let publishedJob: Record<string, any> | null = null;

  await seedSession(page, employer, 'post-job');
  await mockProfileApi(page, employer);
  await page.route('**/storage/v1/object/job-images/**', async route => {
    expect(route.request().method()).toBe('POST');
    expect((await route.request().postDataBuffer())?.length ?? 0).toBeGreaterThan(0);
    uploadedPath = new URL(route.request().url()).pathname.split('/object/job-images/')[1] || '';
    await route.fulfill({ status: 200, json: { Key: 'uploaded' } });
  });
  await page.route('**/rest/v1/jobs?*', async route => {
    if (route.request().method() !== 'POST') return route.fulfill({ status: 200, json: [] });
    const rows = route.request().postDataJSON();
    publishedJob = Array.isArray(rows) ? rows[0] : rows;
    await route.fulfill({ status: 201, json: [publishedJob] });
  });

  await page.goto(APP_URL, { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('نشر فرصة وظيفية جديدة', { exact: true })).toBeVisible();
  const chooserPromise = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'اختيار صورة', exact: true }).click();
  const chooser = await chooserPromise;
  await chooser.setFiles({ name: 'job.png', mimeType: 'image/png', buffer: Buffer.from(tinyPng, 'base64') });
  await expect(page.getByRole('button', { name: 'استبدال الصورة', exact: true })).toBeVisible();

  await page.locator('#job-title').fill('مطور اختبار');
  await page.locator('#job-company').fill('شركة الاختبار');
  await page.locator('#job-description').fill('وصف وظيفي تجريبي طويل بما يكفي لاجتياز التحقق.');
  await page.getByRole('button', { name: /نشر الوظيفة الآن/ }).click();

  await expect(page.getByText('🚀 تم نشر الوظيفة بنجاح!')).toBeVisible();
  expect(uploadedPath.startsWith(`${employerId}/`)).toBe(true);
  expect(publishedJob).not.toBeNull();
  expect(publishedJob!.image_url).toContain(`/job-images/${uploadedPath}`);
  expect(publishedJob!.image_url).not.toBe(employer.avatar || '');
});

test('يرفع فيديو الهاتف بلا نوع MIME إلى حاوية الفيديو وينشره', async ({ page }) => {
  const postText = 'منشور تجريبي بفيديو بلا نوع MIME';
  const videoBuffer = Buffer.from([0, 0, 0, 24, 102, 116, 121, 112, 109, 112, 52, 50]);
  let uploadedPath = '';
  let publishedVideoUrl: string | null = null;

  await seedSession(page, admin, 'home');
  await mockProfileApi(page, admin);
  await page.route('**/storage/v1/object/videos/**', async route => {
    expect(route.request().method()).toBe('POST');
    expect((await route.request().postDataBuffer())?.length ?? 0).toBeGreaterThan(0);
    uploadedPath = new URL(route.request().url()).pathname.split('/object/videos/')[1] || '';
    await route.fulfill({ status: 200, json: { Key: 'uploaded' } });
  });
  await page.route('**/rest/v1/posts**', async route => {
    if (route.request().method() === 'GET') return route.fulfill({ status: 200, json: [] });
    const rows = route.request().postDataJSON();
    const payload = Array.isArray(rows) ? rows[0] : rows;
    if (!payload || typeof payload !== 'object') return route.fallback();
    publishedVideoUrl = payload.video_url;
    await route.fulfill({ status: 201, json: [payload] });
  });

  await page.goto(APP_URL, { waitUntil: 'domcontentloaded' });
  await page.getByText('فيديو', { exact: true }).click();
  await page.locator('input[accept="image/*,video/*"]').setInputFiles({
    name: 'phone-clip.mp4',
    mimeType: 'application/octet-stream',
    buffer: videoBuffer,
  });
  await expect(page.locator('video')).toBeVisible();

  await page.locator('#post-content').fill(postText);
  await page.getByRole('button', { name: /نشر الآن/ }).click();

  await expect(page.getByText(postText, { exact: true }).first()).toBeVisible({ timeout: 15000 });
  await expect.poll(() => publishedVideoUrl, { timeout: 15000 }).not.toBeNull();
  expect(uploadedPath.startsWith(`${adminId}/`)).toBe(true);
  expect(publishedVideoUrl).toContain(`/videos/${uploadedPath}`);
});
