# ProLink — خطة تنفيذ وإطلاق iOS وAndroid

## 1. الهدف

إصدار تطبيق ProLink لنظامي iOS وAndroid من نفس كود React، مع Supabase كخلفية مشتركة، ورفع صور المنشورات من معرض الهاتف بشكل موثوق، وسياسات صلاحيات وخصوصية محكمة.

هذه الخطة تستبدل الخطة القديمة. لا يوجد دخول تجريبي برقم سري ثابت، ولا يجوز إضافة PIN أو كلمة مرور داخل التطبيق.

## 2. الوضع الحالي

- المشروع يستخدم Capacitor 8، ومعرّف التطبيق `com.prolink.app`.
- Android: الحد الأدنى API 24، وcompile/target SDK 36، والإصدار الحالي `3.1.1` والكود `32`.
- iOS: الحد الأدنى iOS 15.0، والإصدار الحالي `1.0.1` والبناء `2`.
- تم حذف Gemini من الكود والتبعيات وملفات النشر.
- تعتمد صور الهاتف الأصلية على Base64 مباشرة من Capacitor بدل مسار `webPath/uri` المؤقت، مع ضغط الصورة قبل الرفع والتحقق من الجلسة والمهلة.
- تمت إضافة أذونات مكتبة الصور والكاميرا إلى iOS.
- تمت إضافة أعمدة المنشورات والوظائف والملفات الناقصة إلى Migration الرسمي.
- تم تشديد RLS وحماية الملفات الخاصة ودوال Telegram في SQL والكود.
- أصبح خط الواجهة Cairo محليًا في `main.tsx` و`index.css`، مع إبقاء Aref Ruqaa للزخرفة فقط وإزالة Google Fonts.
- أزيلت شاشة اختيار الدور بعد الدخول؛ دور `profiles` هو المرجع، والحسابات الباحثة الحالية تبقى باحثة، والحسابات القديمة بلا دور تدخل كباحث.
- دفع GitHub يحدّث نسخة الويب/PWA فقط؛ التطبيقات الأصلية المثبتة تحتاج تثبيت APK/IPA جديد.
- عند غياب `prolink_get_my_profile` في الإنتاج يُسجَّل الخطأ 404/PGRST202 مرة واحدة، ثم تُقرأ `profiles` مباشرة؛ وإذا مُنعت القراءة الكاملة تُعاد المحاولة بأعمدة الملف العامة فقط.
- أزيلت شاشة «تعذر تحميل بيانات الحساب» بالكامل. تُفتح المنصة فورًا بمستخدم مؤقت مشتق من الجلسة بلا صلاحيات إدارية، ويُستبدل ببروفايل قاعدة البيانات عند توفره، بينما تُحمَّل بيانات الواجهة في الخلفية.
- لم يتم تطبيق Migration على قاعدة الإنتاج، ولم يتم اختبار الرفع على جهاز Android أو iPhone فعلي.
- نتائج التحقق المحلي بتاريخ 2026-11-29: TypeScript والبناء ناجحان، و`npm audit --omit=dev` بلا ثغرات، و48 اختبار Playwright ناجحة على Chrome وFirefox وiPhone وiPad، وأعلى LCP مقاس 1385ms وأعلى CLS مقاس 0.001. حزمة الويب المحلية `index-9noHFSxv.js`.
- APK السابق `C:/prolink_out/app/outputs/apk/debug/app-debug.apk` بالإصدار `3.1.1 (32)` وبصمة SHA-256: `fbcca87df73743cfd4bb04c0b4e32c55c78637bcd3830fd94624637836f8c1cd` لا يحتوي إزالة شاشة الحساب الأخيرة، ويجب إعادة بنائه بعد النشر. استُخدم JDK 25 مؤقتًا للتحقق المحلي بسبب غياب JDK 21؛ إصدار الإنتاج يبقى على JDK 21. لا يوجد جهاز Android متصل، ولم يُنشأ iOS Archive لأن البيئة Windows وليست macOS/Xcode.
- دُفع إصلاح الإنتاج السابق في الـ commit `31bb7ac34f1a6ac230e75e1fccd9195aff96daf5`، ونجح نشر GitHub Pages في التشغيل `46319284700`؛ الحزمة المباشرة حينها كانت `index-BVPij93x.js`.
- دُفعت إزالة شاشة الحساب في الـ commit `8eace0d3dcb40c2460e75bb9a6c134eb79844620`، ونجح GitHub Pages في التشغيل `46328776725` وCI في `46328776733`. الحزمة المباشرة `index-d74cmdPQ.js`، وتأكد المتصفح من فتح التغذية المباشرة دون شاشة «تعذر تحميل بيانات الحساب».

## 3. شروط النشر الإلزامية

لا يُعتبر الإصدار جاهزًا إلا بعد نجاح البنود التالية:

1. تطبيق Migration على بيئة اختبار ثم الإنتاج مع نسخة احتياطية.
2. نجاح `npm run lint` و`npm run test:e2e -- --workers=1` و`npm run build`.
3. نجاح `npm audit` دون ثغرات حرجة أو مرتفعة.
4. اختبار رفع صورة JPEG وPNG وHEIC على Android وiPhone فعليين.
5. اختبار رفض إذن الصور، وانقطاع الشبكة، وإعادة المحاولة دون تكرار المنشور.
6. تدوير مفتاح Telegram وحذف أسرار Gemini القديمة من الخدمات الخارجية.
7. حذف Edge Function المنشورة `ai-gemini`.
8. إعداد توقيع Android وشهادات iOS وحسابات المتاجر.

## 4. إدارة البيئات والأسرار

### متغيرات التطبيق

ملف `.env.example` هو المرجع. متغيرات `VITE_*` تُبنى داخل التطبيق ولذلك يجب ألا تحتوي إلا على قيم عامة:

```env
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key_here
```

مفتاح Supabase الأنون عام بحسب التصميم، والأمان الحقيقي يعتمد على RLS. لا تضع service-role key أو كلمات مرور أو مفاتيح Telegram في `.env` أو في كود الواجهة.

### أسرار Supabase Edge Functions

اضبط الأسرار التالية من Supabase Dashboard أو CLI، ولا تعرض قيمتها في السجلات:

- `TELEGRAM_BOT_TOKEN`
- `TELEGRAM_SUPPORT_CHAT_ID`
- `TELEGRAM_WEBHOOK_SECRET`
- `NOTIFY_WEBHOOK_SECRET`

يجب أن تكون أسرار Webhook عشوائية وطويلة، وأن يطابق إعداد Telegram القيمة المستخدمة في `telegram-webhook`.

### إجراءات Gemini الخارجية

نفّذها صاحب المشروع من اللوحات الرسمية:

1. تدوير أو حذف مفتاح Gemini من Google Cloud.
2. حذف متغيرات Gemini من GitHub Secrets وNetlify وSupabase.
3. حذف الدالة المنشورة `ai-gemini` من Supabase.
4. مراجعة سجلات الاستخدام بحثًا عن أي استخدام غير مصرح به قبل التدوير.

## 5. ترحيل قاعدة البيانات

### قاعدة موجودة

1. أخذ نسخة احتياطية أو إنشاء Supabase Branch للاختبار.
2. تشغيل `supabase/SECURITY_HARDENING_MIGRATION.sql` في SQL Editor. الملف يحتوي معاملة `BEGIN/COMMIT` حتى لا يترك تطبيقًا جزئيًا عند الخطأ.
3. مراجعة الأخطاء قبل المتابعة؛ الملف ليس قابلًا للتطبيق إذا كانت الجداول الأساسية مفقودة.
4. اختبار الصلاحيات بحسابات seeker وemployer وsupport وadmin.
5. تطبيق الملف نفسه على الإنتاج بعد نجاح الاختبار.

الملف يضيف الأعمدة الناقصة، ويقيّد تحديث الصفوف، ويحمي أدوار المشرف، ويضبط صلاحيات الملفات الخاصة، وينشئ RPCs الملفات والخصوصية، ويزيل بث `profiles` الكامل عبر Realtime.

### تثبيت جديد

شغّل ملفات `supabase` بالترتيب التالي، ثم الملف الأمني أخيرًا:

```text
00_PROLINK_ALL_IN_ONE_MASTER.sql
01_STORAGE_AND_MEDIA.sql
02_PROFILES_AND_ROLES.sql
03_MESSAGES_CONNECTIONS_CALLS.sql
04_POSTS_AND_JOBS.sql
05_GROUPS_AND_NOTIFICATIONS.sql
06_REALTIME_PUBLICATIONS.sql
07_TELEGRAM_SUPPORT_INTEGRATION.sql
SECURITY_HARDENING_MIGRATION.sql
```

لا تشغّل بعد التشديد أيًا من الملفات القديمة أو ملفات الاختبار التي تعيد السياسات المفتوحة، خصوصًا `01_lock_roles.sql` و`tests/database_optimization.sql` وملفات `FIX_*`.

### تحقق ما بعد الترحيل

- زائر: يرى أعمدة الملف العامة فقط، ولا يرى الهاتف أو CV أو البريد.
- مستخدم: يقرأ ويكتب ملفه عبر RPC المسموح.
- employer/support: لا يصل إلى بيانات خاصة إلا وفق RPCs المصرح بها.
- admin: لا يرقّي نفسه من الواجهة؛ التغيير يتم عبر `prolink_set_user_access`.
- نشر منشور: `author_id` يجب أن يطابق جلسة Supabase.
- تحديث وظيفة أو طلب توظيف: لا يمكن انتحال الملكية أو تغيير الحالة من العميل.

## 6. بوابة التحقق المشتركة

من جذر التطبيق:

```bash
npm ci
npm run lint
npm run test:e2e -- --workers=1
npm run build
npm audit --omit=dev
```

تشغيل الاختبارات بعامل واحد مقصود لقياس الأداء دون تنافس المتصفحات على المعالج. لا تُخفّض حدود LCP أو زمن فتح الوظيفة لإجبار الاختبار على النجاح.

## 7. تنفيذ Android

### المتطلبات

- Node.js 20 أو أحدث.
- Android Studio مع Android SDK 36.
- JDK 21 لبناء Capacitor 8 بهدف JVM 21.
- جهاز Android فعلي واحد على الأقل للاختبار النهائي.

### البناء والتشغيل

```bash
npm run build:android
npx cap open android
```

بعد فتح Android Studio:

1. مزامنة Gradle إذا طُلب.
2. تشغيل التطبيق على جهاز فعلي.
3. اختبار تسجيل الدخول أولًا؛ لا يُدخل الوكيل كلمات المرور.
4. نشر منشور نصي ثم منشور بصورة من المعرض.
5. اختبار الصور الكبيرة وHEIC ورفض الإذن وانقطاع الشبكة.

### نسخة الإنتاج

1. زيادة `versionCode` في `android/app/build.gradle` لكل رفع جديد.
2. إنشاء upload keystore وحفظه بعيدًا عن المستودع.
3. ربط Signing Config بمتغيرات بيئة أو ملف `keystore.properties` غير متتبع.
4. بناء App Bundle:

```bash
cd android
./gradlew.bat bundleRelease
```

5. رفع AAB إلى Google Play Console، وبدء الإطلاق التدريجي.
6. مراقبة Android vitals والانخفاضات والبلاغات قبل توسيع النسبة.

## 8. تنفيذ iOS

### المتطلبات

- macOS مع Xcode متوافق مع Capacitor 8.
- Swift Package Manager المرفق مع Xcode؛ المشروع الحالي يستخدم `CapApp-SPM/Package.swift` ولا يحتاج Podfile.
- حساب Apple Developer Program.
- شهادة توزيع وProvisioning Profile لمعرّف `com.prolink.app`.
- iPhone وiPad للاختبار.

### البناء والتشغيل

```bash
npm run build:ios
npx cap open ios
```

عند فتح المشروع على macOS، يترك Xcode حزم Swift Package Manager المطلوبة. من Xcode:

1. اختيار فريق التوقيع الصحيح.
2. تشغيل التطبيق على جهاز فعلي.
3. السماح بمكتبة الصور عند ظهور الطلب.
4. اختبار صورة HEIC من iPhone ثم PNG من iPad.
5. اختبار رفض الإذن وإعادة المحاولة دون تكرار المنشور.

### نسخة الإنتاج

1. زيادة `CURRENT_PROJECT_VERSION` و`MARKETING_VERSION` عند الحاجة.
2. اختيار Scheme `App` وConfiguration `Release`.
3. إنشاء Archive من Xcode.
4. تصدير IPA وتوقيعه بشهادة التوزيع.
5. رفعه إلى App Store Connect ومراجعة معلومات الخصوصية والأذونات.
6. بدء الإطلاق التدريجي ومراقبة Crash Reports.

## 9. مصفوفة اختبار رفع الصور

| الحالة | Android | iOS | النتيجة المطلوبة |
|---|---|---|---|
| JPEG من المعرض | API 24+ | iOS 15+ | معاينة ثم رفع ونشر |
| PNG كبيرة | جهاز حديث | iPhone/iPad | ضغط آمن دون فشل صامت |
| HEIC/HEIF | إن كان مدعومًا | iPhone | تحويل إلى JPEG ثم رفع |
| رفض الإذن | أول مرة وبعد الرفض | أول مرة وبعد الرفض | رسالة عربية دون نشر |
| شبكة ضعيفة | Wi-Fi/4G | Wi-Fi/LTE | مهلة واضحة وإعادة محاولة |
| فشل Storage | محاكاة الخطأ | محاكاة الخطأ | لا ينشر المنشور بدون صورة |
| إعادة الإرسال | نقر متكرر | نقر متكرر | منشور واحد فقط |
| جلسة منتهية | بعد انتهاء الرمز | بعد انتهاء الرمز | تجديد الجلسة أو طلب دخول |

## 10. Telegram وEdge Functions

بعد ضبط الأسرار:

```bash
supabase functions deploy telegram-support --project-ref YOUR_PROJECT_REF
supabase functions deploy notify-telegram --project-ref YOUR_PROJECT_REF --no-verify-jwt
supabase functions deploy telegram-webhook --project-ref YOUR_PROJECT_REF --no-verify-jwt
```

ثم:

1. تسجيل Webhook مع `TELEGRAM_WEBHOOK_SECRET`.
2. إرسال رسالة دعم من التطبيق والتأكد من وصولها مرة واحدة.
3. الرد من Telegram والتأكد من مزامنة الرد للمستخدم الصحيح.
4. التأكد من رفض الطلبات المزيفة بدون السر.
5. حذف `ai-gemini` المنشورة.

## 11. CI/CD والنشر

- GitHub Actions: TypeScript والبناء وPlaywright و`npm audit`.
- Netlify: نشر الويب بعد اجتياز CI، مع متغيرات Supabase العامة فقط.
- Supabase: ترحيل SQL منفصل ومراجَب، ونشر Edge Functions من workflow المخصص.
- Android/iOS: التوقيع والنشر يتمان من بيئة موثوقة أو GitHub Actions بأسرار محمية.
- لا تُنشر مفاتيح التوقيع أو keystore أو service-role key إلى المستودع.

## 12. التراجع واستعادة الخدمة

- قبل Migration: نسخة احتياطية وخطة استعادة.
- الويب: إعادة نشر آخر build ناجح من Netlify.
- التطبيقات: إيقاف الإطلاق التدريجي أو إصدار تصحيح برقم بناء أعلى.
- قاعدة البيانات: استعادة النسخة الاحتياطية عند ضرورة قصوى؛ لا تلغِ سياسات الأمان يدويًا كحل مؤقت.
- Telegram: تعطيل Webhook مؤقتًا إذا تكرر الإرسال، ثم إصلاح السبب وإعادة تسجيله.

## 13. قائمة الإطلاق النهائية

- [ ] Migration نجح على staging والإنتاج.
- [ ] لا توجد ثغرات حرجة أو مرتفعة.
- [x] جميع اختبارات المتصفحات ناجحة.
- [ ] رفع الصور نجح على Android وiPhone فعليين.
- [ ] حالات رفض الإذن وانقطاع الشبكة وإعادة المحاولة نجحت.
- [ ] خصوصية الملفات مُختبرة بحسابات مختلفة.
- [ ] Telegram يعمل ويرفض الطلبات المزورة.
- [ ] Gemini محذوف من الكود والخدمات والمفاتيح.
- [ ] Android AAB موقّع وجاهز للإطلاق التدريجي.
- [ ] iOS Archive موقّع وجاهز للمراجعة.
- [ ] خطة المراقبة والدعم جاهزة.
