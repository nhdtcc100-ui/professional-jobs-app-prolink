import { test, expect, type Page } from '@playwright/test';

const seekerId = '11111111-1111-4111-8111-111111111111';
const employerId = '22222222-2222-4222-8222-222222222222';
const jobId = '33333333-3333-4333-8333-333333333333';
const applicationId = '44444444-4444-4444-8444-444444444444';
const existingCvUrl = 'https://example.com/storage/v1/object/public/resumes/existing-cv.pdf';

const seeker = {
  id: seekerId,
  auth_id: seekerId,
  name: 'سارة أحمد',
  email: 'seeker@example.com',
  phone: '07700000000',
  title: 'محاسبة',
  industry: 'المحاسبة',
  location: 'بغداد',
  bio: 'نبذة قديمة',
  role: 'seeker',
  avatar: 'https://example.com/seeker.png',
  skills: ['Excel'],
  cv_data: {
    fullName: 'سارة أحمد',
    title: 'محاسبة',
    industry: 'المحاسبة',
    email: 'seeker@example.com',
    phone: '07700000000',
    location: 'بغداد',
    summary: 'نبذة قديمة',
    experienceText: 'سنة واحدة',
    educationText: 'دبلوم',
    skills: ['Excel'],
    prevWorks: [],
    workExperiences: [],
  },
};

const employer = {
  id: employerId,
  auth_id: employerId,
  name: 'شركة الأمل',
  email: 'employer@example.com',
  role: 'employer',
  avatar: 'https://example.com/employer.png',
};

const job = {
  id: jobId,
  employer_id: employerId,
  title: 'محاسبة أولى',
  company: 'شركة الأمل',
  location: 'بغداد',
  type: 'full-time',
  description: 'إدارة الحسابات والتقارير المالية',
  salary: '500000',
  status: 'open',
  created_at: '2026-01-01T00:00:00.000Z',
};

function sessionFor(user: typeof seeker | typeof employer) {
  return {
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
  };
}

async function seedSession(page: Page, user: typeof seeker | typeof employer) {
  await page.addInitScript(
    ({ currentUser, session, activeTab }) => {
      if (!localStorage.getItem('prolink_v2_auth_session')) {
        localStorage.setItem('prolink_v2_auth_session', JSON.stringify(session));
        localStorage.setItem('prolink_cached_user', JSON.stringify(currentUser));
        localStorage.setItem('prolink_onboarding_done', 'true');
        localStorage.setItem('prolink_active_tab', activeTab);
      }
    },
    { currentUser: user, session: sessionFor(user), activeTab: user.role === 'employer' ? 'home' : 'jobs' }
  );
}

test('يحفظ تعديل الطلب ويزامن الملف الشخصي رغم الأعمدة الناقصة ويحافظ على الحالة', async ({ page }) => {
  let application: Record<string, any> = {
    id: applicationId,
    job_id: jobId,
    applicant_id: seekerId,
    employer_id: employerId,
    cover_letter: 'رسالة قديمة',
    cv_url: existingCvUrl,
    status: 'accepted',
    created_at: '2026-01-01T00:00:00.000Z',
  };
  let profile: Record<string, any> = { ...seeker };
  const applicationPatches: Record<string, any>[] = [];
  const profilePatches: Record<string, any>[] = [];
  const notificationPosts: Record<string, any>[] = [];

  await seedSession(page, seeker);
  await page.route('**/auth/v1/**', route => route.fulfill({ status: 200, json: seeker }));
  await page.route('**/rest/v1/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const table = url.pathname.split('/').pop() || '';
    const method = request.method();

    if (table === 'rpc' && url.pathname.includes('prolink_get_my_profile')) {
      return route.fulfill({ status: 200, json: profile });
    }
    if (table === 'jobs' && method === 'GET') {
      return route.fulfill({ status: 200, json: [job] });
    }
    if (table === 'profiles' && method === 'GET') {
      return route.fulfill({ status: 200, json: [profile, employer] });
    }
    if (table === 'job_applications' && method === 'GET') {
      return route.fulfill({ status: 200, json: [application] });
    }
    if (table === 'job_applications' && method === 'PATCH') {
      const patch = request.postDataJSON() as Record<string, any>;
      applicationPatches.push(patch);
      for (const missing of ['experience', 'education', 'skills', 'applicant_data']) {
        if (patch[missing] !== undefined) {
          return route.fulfill({
            status: 400,
            json: {
              code: 'PGRST204',
              message: `Could not find the '${missing}' column of 'job_applications' in the schema cache`,
            },
          });
        }
      }
      application = { ...application, ...patch, status: 'accepted' };
      return route.fulfill({ status: 200, json: [application] });
    }
    if (table === 'profiles' && method === 'PATCH') {
      const patch = request.postDataJSON() as Record<string, any>;
      profilePatches.push(patch);
      for (const missing of ['prev_works', 'work_experiences']) {
        if (patch[missing] !== undefined) {
          return route.fulfill({
            status: 400,
            json: {
              code: 'PGRST204',
              message: `Could not find the '${missing}' column of 'profiles' in the schema cache`,
            },
          });
        }
      }
      profile = { ...profile, ...patch };
      return route.fulfill({ status: 200, json: [profile] });
    }
    if (table === 'notifications' && method === 'POST') {
      const payload = request.postDataJSON();
      notificationPosts.push(Array.isArray(payload) ? payload[0] : payload);
      const notification = Array.isArray(payload) ? payload[0] : payload;
      if (notification.data !== undefined) {
        return route.fulfill({
          status: 400,
          json: {
            code: 'PGRST204',
            message: "Could not find the 'data' column of 'notifications' in the schema cache",
          },
        });
      }
      return route.fulfill({ status: 201, json: [{ id: '55555555-5555-4555-8555-555555555555', ...notification }] });
    }
    return route.fulfill({ status: 200, json: [] });
  });

  await page.goto('/');
  await page.getByRole('button', { name: /طلباتي المرسلة/ }).click();
  const card = page.locator('#app-card-' + applicationId);
  await expect(card).toBeVisible();

  const cardBox = await card.boundingBox();
  const viewport = page.viewportSize()!;
  expect(cardBox).not.toBeNull();
  expect(Math.abs(cardBox!.x + cardBox!.width / 2 - viewport.width / 2)).toBeLessThan(2);

  await card.getByRole('button', { name: 'تعديل', exact: true }).click();
  await expect(page.getByText('تعديل بيانات طلب التقديم 📝')).toBeVisible();
  await page.getByPlaceholder('الاسم الكامل').fill('سارة أحمد المحدثة');
  await page.getByPlaceholder('07xxxxxxxxx').fill('07701111111');
  await page.getByPlaceholder('مثال: محاسب / مهندس برمجيات').fill('مديرة حسابات');
  await page.getByPlaceholder('بغداد / أربيل...').fill('البصرة');
  await page.getByPlaceholder('name@example.com').fill('updated@example.com');
  await page.getByPlaceholder('مثال: تقنية، هندسة، مبيعات...').fill('التقنية المالية');
  await page.getByPlaceholder('اكتب نبذة مختصرة عن تخصصك وأبرز إنجازاتك...').fill('نبذة محدثة');
  await page.locator('#apply-cover-letter').fill('رسالة محدثة');
  await page.locator('#apply-experience').fill('5 سنوات');
  await page.locator('#apply-education').fill('بكالوريوس');
  await page.getByPlaceholder('أضف مهارة جديدة...').fill('Power BI');
  await page.getByRole('button', { name: 'إضافة', exact: true }).click();
  await page.getByRole('button', { name: /إضافة عمل سابق/ }).click();
  await page.getByPlaceholder('اسم الشركة أو المؤسسة').fill('شركة الاختبار');
  await page.getByPlaceholder('مسمى الدور الوظيفي').fill('محاسبة');
  await page.getByPlaceholder('أهم المهام والإنجازات...').fill('إعداد التقارير المالية');
  await page.getByRole('button', { name: /حفظ التعديلات/ }).click();

  await expect(page.getByText('تم حفظ التعديلات وإشعار صاحب العمل بنجاح! 🚀')).toBeVisible();
  await expect.poll(() => applicationPatches.length).toBeGreaterThanOrEqual(5);
  await expect.poll(() => profilePatches.length).toBeGreaterThanOrEqual(3);
  await expect.poll(() => notificationPosts.length).toBe(2);

  const savedProfilePatch = profilePatches.at(-1)!;
  expect(savedProfilePatch.name).toBe('سارة أحمد المحدثة');
  expect(savedProfilePatch.phone).toBe('07701111111');
  expect(savedProfilePatch.title).toBe('مديرة حسابات');
  expect(savedProfilePatch.industry).toBe('التقنية المالية');
  expect(savedProfilePatch.location).toBe('البصرة');
  expect(savedProfilePatch.bio).toBe('نبذة محدثة');
  expect(savedProfilePatch.experience).toContain('5 سنوات');
  expect(savedProfilePatch.experience).toContain('شركة الاختبار');
  expect(savedProfilePatch.education).toBe('بكالوريوس');
  expect(savedProfilePatch.skills).toContain('Power BI');
  expect(savedProfilePatch.cv_data.fullName).toBe('سارة أحمد المحدثة');
  expect(savedProfilePatch.cv_data.industry).toBe('التقنية المالية');
  expect(savedProfilePatch.cv_data.prevWorks[0].company).toBe('شركة الاختبار');
  expect(application.cover_letter).toBe('رسالة محدثة');
  expect(application.cv_url).toBe(existingCvUrl);
  expect(application.status).toBe('accepted');

  for (const notification of notificationPosts) {
    expect(notification).not.toHaveProperty('to_id');
    expect(notification.from_id).toBe(seekerId);
    expect(notification.target_id).toBe(applicationId);
    expect(notification.from_name).toBe('سارة أحمد المحدثة');
  }
  const savedNotification = notificationPosts.at(-1)!;
  expect(savedNotification).not.toHaveProperty('data');
  expect(savedNotification.type).toBe('application_updated');
  expect(savedNotification.user_id).toBe(employerId);

  const cached = await page.evaluate(() => JSON.parse(localStorage.getItem('prolink_cached_user') || '{}'));
  expect(cached.name).toBe('سارة أحمد المحدثة');
  expect(cached.cv_data.fullName).toBe('سارة أحمد المحدثة');

  await page.reload();
  await page.getByRole('button', { name: /طلباتي المرسلة/ }).click();
  await page.locator('#app-card-' + applicationId).getByRole('button', { name: 'تعديل', exact: true }).click();
  await expect(page.getByPlaceholder('الاسم الكامل')).toHaveValue('سارة أحمد المحدثة');
  await expect(page.locator('#apply-cover-letter')).toHaveValue('رسالة محدثة');
});

test('يعرض الإشعار باسم المرسل الحالي ويوسّط اللوحة', async ({ page }) => {
  const staleNotification = {
    id: '55555555-5555-4555-8555-555555555555',
    user_id: employerId,
    from_id: seekerId,
    from_name: 'الاسم القديم',
    type: 'application_updated',
    title: 'تحديث في طلب تقديم من الاسم القديم 📝',
    message: 'قام المتقدم الاسم القديم بتحديث بيانات طلبه لوظيفة "محاسبة أولى".',
    read: false,
    is_read: false,
    target_id: applicationId,
    created_at: '2026-01-02T00:00:00.000Z',
  };

  await seedSession(page, employer);
  await page.route('**/auth/v1/**', route => route.fulfill({ status: 200, json: employer }));
  await page.route('**/rest/v1/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const table = url.pathname.split('/').pop() || '';
    if (table === 'rpc' && url.pathname.includes('prolink_get_my_profile')) {
      return route.fulfill({ status: 200, json: employer });
    }
    if (table === 'profiles') {
      return route.fulfill({ status: 200, json: [seeker, employer] });
    }
    if (table === 'jobs') {
      return route.fulfill({ status: 200, json: [job] });
    }
    if (table === 'job_applications') {
      return route.fulfill({
        status: 200,
        json: [{
          id: applicationId,
          job_id: jobId,
          applicant_id: seekerId,
          employer_id: employerId,
          status: 'accepted',
        }],
      });
    }
    if (table === 'notifications') {
      return route.fulfill({ status: 200, json: [staleNotification] });
    }
    return route.fulfill({ status: 200, json: [] });
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'الإشعارات', exact: true }).click();
  await expect(page.getByText('تحديث في طلب تقديم من سارة أحمد 📝')).toBeVisible();
  await expect(page.getByText('قام المتقدم سارة أحمد بتحديث بيانات طلبه لوظيفة "محاسبة أولى".')).toBeVisible();
  await expect(page.getByText(/الاسم القديم/)).toHaveCount(0);

  const panel = page.locator('div.fixed.inset-x-0.mx-auto').first();
  await expect(panel).toBeVisible();
  const panelBox = await panel.boundingBox();
  const viewport = page.viewportSize()!;
  expect(panelBox).not.toBeNull();
  expect(Math.abs(panelBox!.x + panelBox!.width / 2 - viewport.width / 2)).toBeLessThan(2);
});
