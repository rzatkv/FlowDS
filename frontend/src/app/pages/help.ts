import { Component, inject } from '@angular/core';
import { I18n } from '../core/i18n';
import { Icon } from '../shared/icon';

type MockKind = 'sidebar' | 'dashboard' | 'device' | 'chart' | 'terminal' | 'settings' | 'none';

interface HelpSection {
  id: string; icon: string; mock: MockKind;
  titleFa: string; titleEn: string;
  linesFa: string[]; linesEn: string[];
}

const SECTIONS: HelpSection[] = [
  {
    id: 'install', icon: 'server', mock: 'terminal',
    titleFa: 'نصب و راه‌اندازی', titleEn: 'Installation and setup',
    linesFa: [
      'پیش‌نیازها: پایتون و جنگو (آخرین نسخه)، MySQL نسخه ۹ یا بالاتر، Redis، و Nginx برای ارائه پنل و وب‌سرویس عمومی.',
      '۱) دیتابیس MySQL و کاربر اختصاصی FlowDS را بسازید. ۲) متغیرهای محیطی (اتصال دیتابیس، Redis و کلید محرمانه) را روی سرور تنظیم کنید؛ هیچ رمزی داخل کد نوشته نمی‌شود. ۳) وابستگی‌های بک‌اند را نصب و مهاجرت‌های دیتابیس را اجرا کنید. ۴) فرانت‌اند انگولار را بیلد کنید و خروجی آن را با Nginx ارائه دهید؛ درخواست‌های API به بک‌اند جنگو (Gunicorn) پروکسی می‌شوند. ۵) کارگرهای Celery و زمان‌بند آن برای جمع‌آوری ترافیک، ریست ماهیانه و اعلان‌ها اجرا شوند.',
      'اطلاعات سرور (نام سیستم‌عامل و وب‌سرور) در پاسخ‌ها نمایش داده نمی‌شود. پس از نصب، با حساب پرسنل وارد شوید و از تنظیمات، زبان، کپچا و ارائه‌دهنده پیامک را مشخص کنید.',
    ],
    linesEn: [
      'Requirements: Python with the latest Django, MySQL 9 or newer, Redis, and Nginx serving the panel and the public web service.',
      '1) Create the MySQL database and a dedicated FlowDS user. 2) Set the environment variables (database, Redis and secret key) on the server; no secret is written into code. 3) Install the backend dependencies and run the database migrations. 4) Build the Angular frontend and serve it with Nginx; API requests are proxied to the Django backend (Gunicorn). 5) Run the Celery workers and beat scheduler for traffic collection, monthly reset and alerts.',
      'Server information (operating system and web server names) is hidden from responses. After installation, sign in with a staff account and configure language, captcha and the SMS provider in Settings.',
    ],
  },
  {
    id: 'login', icon: 'lock', mock: 'sidebar',
    titleFa: 'ورود پرسنل', titleEn: 'Staff sign-in',
    linesFa: [
      'ورود با نام کاربری و رمز عبور، با شماره همراه و کد تأیید پیامکی، با گوگل و با تلگرام (در صورت اتصال حساب) ممکن است.',
      'اگر تأیید دو مرحله‌ای در پروفایل فعال شده باشد، پس از رمز عبور کد یک‌بارمصرف برنامه احراز هویت هم خواسته می‌شود.',
      'بازیابی رمز عبور با کد تأیید ایمیل یا پیامک انجام می‌شود. کپچای گوگل یا سفارشی از تنظیمات فعال می‌شود.',
    ],
    linesEn: [
      'Sign in with username and password, with a phone number and SMS code, with Google, or with Telegram when the account is linked.',
      'If two-factor authentication is enabled in your profile, a one-time code from your authenticator app is also required after the password.',
      'Password recovery uses a verification code by email or SMS. Google or custom captcha is enabled from Settings.',
    ],
  },
  {
    id: 'dashboard', icon: 'dashboard', mock: 'dashboard',
    titleFa: 'داشبورد', titleEn: 'Dashboard',
    linesFa: [
      'داشبورد مثل ادمین WHMCS ویجت دارد: هر ویجت با موس جابه‌جا و بزرگ و کوچک می‌شود و چیدمان برای هر کاربر ذخیره می‌شود.',
      'کارت‌ها و نمودارهای لازم مصرف ترافیک در داشبورد دیده می‌شوند و منوی کناری جمع‌شونده است.',
    ],
    linesEn: [
      'The dashboard has WHMCS-style widgets: each widget can be dragged and resized with the mouse, and the layout is saved per user.',
      'Traffic cards and charts are shown on the dashboard, and the side menu is collapsible.',
    ],
  },
  {
    id: 'devices', icon: 'devices', mock: 'device',
    titleFa: 'دستگاه‌ها', titleEn: 'Devices',
    linesFa: [
      'در صفحه دستگاه‌ها فقط نام، مدل، آی‌پی و هاست‌نیم دیده می‌شود. افزودن با پاپ‌آپ: نام دستگاه، آی‌پی، پورت SSH، نام کاربری و رمز عبور.',
      'بلافاصله بعد از ذخیره، تست اتصال انجام می‌شود و در صورت موفقیت دستور show version اجرا و نسخه سیستم‌عامل روتر سیسکو، مدل و هاست‌نیم ذخیره می‌شود.',
      'عملیات هر دستگاه: مدیریت دستگاه، تست اتصال (با تأیید شما در پاپ‌آپ)، ویرایش اطلاعات اتصال و حذف با وارد کردن دوباره نام دستگاه. جستجو و فیلتر در بالای جدول است.',
    ],
    linesEn: [
      'The devices page shows only name, model, IP and hostname. Adding uses a popup: device name, IP, SSH port, username and password.',
      'Right after saving, a connection test runs; on success the show version command is executed and the Cisco router OS version, model and hostname are stored.',
      'Per-device actions: manage device, test connection (with your confirmation in a popup), edit connection details, and delete by retyping the device name. Search and filters sit above the table.',
    ],
  },
  {
    id: 'shells', icon: 'shell', mock: 'terminal',
    titleFa: 'مدیریت دستگاه و شل‌ها', titleEn: 'Device management and shells',
    linesFa: [
      'پاپ‌آپ مدیریت دستگاه چهار تب دارد: عملیات‌ها، شل‌ها، تاریخچه اجرا و ترمینال دستگاه؛ هر تب دکمه ذخیره جدا دارد.',
      'در عملیات‌ها برای ایجاد اولیه، مسدودسازی، محدودسازی، رفع مسدودی و رفع محدودی، شل مربوط به همان دستگاه انتخاب می‌شود.',
      'نام شل حتماً انگلیسی است و دستورات حتماً انگلیسی و زیر هم (چندخطی) نوشته می‌شوند؛ تک‌خطی قبول نیست. فقط دستورات زیر اینترفیس مجاز است و دستورات پرریسک مثل reload ممنوع‌اند: هنگام تایپ، نوشته ممنوعه قرمز می‌شود، خطای «استفاده از دستورات پر ریسک مجاز نیست» دیده می‌شود و ذخیره ممکن نیست.',
      'متغیرهای شل: %interface_name% و %interface_mode% و %ipaddress% (لیست آی‌پی با کاما جدا؛ از آی‌پی دوم به بعد انتهای دستور secondary اضافه می‌شود) و %shape% و %description% و %vlanid% و %customername% (نام مشتری).',
      'اجرا خط‌به‌خط است؛ در هر خط ارور، همان ارور لاگ و ادامه متوقف می‌شود. تاریخچه اجرا شناسه لاگ، زمان، شروع، خاتمه و وضعیت را نشان می‌دهد و خروجی کامل ترمینال در پاپ‌آپ جدا دیده می‌شود.',
      'ترمینال دستگاه یک ترمینال کوچک تحت وب است؛ جلوی دستورات پرریسک گرفته می‌شود و هر دستور لاگ می‌شود.',
    ],
    linesEn: [
      'The device management popup has four tabs: operations, shells, execution history and device terminal; each tab has its own save button.',
      'In operations, you pick the shell of that device for initial creation, block, limit, unblock and unlimit.',
      'Shell names must be English and commands must be English and written line under line (multi-line); a single line is not accepted. Only interface-submode commands are allowed and high-risk commands such as reload are forbidden: while typing, forbidden text turns red, the error "High-risk commands are not allowed" is shown, and saving is impossible.',
      'Shell variables: %interface_name%, %interface_mode%, %ipaddress% (comma-separated IP list; from the second IP on, "secondary" is appended), %shape%, %description%, %vlanid% and %customername% (customer name).',
      'Execution is line by line; on any line error, that error is logged and execution stops. Execution history shows log id, time, start, finish and status, and the full terminal output opens in a separate popup.',
      'The device terminal is a small web terminal; high-risk commands are blocked and every command is logged.',
    ],
  },
  {
    id: 'monitors', icon: 'monitor', mock: 'chart',
    titleFa: 'پایشگر ترافیک (NfSen)', titleEn: 'Traffic monitor (NfSen)',
    linesFa: [
      'سرورهای NfSen از طریق API ترافیک NfSen وصل می‌شوند. افزودن با پاپ‌آپ: نام دستگاه در سرور NfSen، آی‌پی سرور، دامنه سرور، کلید وب‌سرویس NfSen و زمان جمع‌آوری اطلاعات (دقیقه، مثلاً هر ۵ دقیقه).',
      'بعد از ذخیره تست اتصال انجام می‌شود؛ اگر موفق بود پیام موفقیت می‌آید و سرور به لیست اضافه می‌شود، و اگر ناموفق بود خطا نمایش داده می‌شود، در همان صفحه می‌مانید و ورودی مقصر قرمز می‌شود.',
      'عملیات: تست اتصال (با تأیید قبل از تست)، ویرایش و حذف با وارد کردن دوباره نام سرور.',
    ],
    linesEn: [
      'NfSen servers connect through the NfSen Traffic API. Adding uses a popup: device name on the NfSen server, server IP, server domain, NfSen web-service key, and collection interval in minutes (for example every 5 minutes).',
      'After saving, a connection test runs; on success you get a success message and the server joins the list, and on failure the error is shown, you stay on the form, and the faulty field turns red.',
      'Actions: test connection (with confirmation before testing), edit, and delete by retyping the server name.',
    ],
  },
  {
    id: 'stats', icon: 'stats', mock: 'chart',
    titleFa: 'گزارش خرید، کارت‌ها و نمودارها', titleEn: 'Purchase report, cards and charts',
    linesFa: [
      'گزارش خرید ترافیک، خرید هر سرویس و زمان اعمال آن را با جستجو و فیلتر نشان می‌دهد.',
      'کارت‌های آماری: بیشترین و کمترین مصرف‌کننده ترافیک، بیشترین و کمترین مصرف‌کننده روزانه و بیشترین خریدار ترافیک؛ زیر هر کارت نمودار همان مورد است.',
      'کنار هر نمودار بازه زمانی و نوع گراف انتخاب می‌شود. نمودارها: کل ترافیک مصرفی، کل ترافیک مصرف روزانه و ترافیک اینترفیس‌های هر پایشگر به‌صورت جداگانه، با زیبایی در حد گرافانا.',
    ],
    linesEn: [
      'The traffic purchase report shows each service purchase and when it was applied, with search and filters.',
      'Stat cards: highest and lowest traffic consumer, highest and lowest daily consumer, and top traffic buyer; under each card is its chart.',
      'Beside each chart you choose the time range and chart type. Charts cover total consumed traffic, total daily traffic, and each monitor interface traffic separately, with Grafana-level polish.',
    ],
  },
  {
    id: 'alerts', icon: 'alerts', mock: 'settings',
    titleFa: 'اعلان‌های ترافیک و قالب‌های ایمیل', titleEn: 'Traffic alerts and email templates',
    linesFa: [
      'در مدیریت اعلان‌های ترافیک درصد مصرف (مثلاً ۸۰٪ یا ۱۰۰٪) تعیین می‌شود و کارها مشخص‌اند: عملیات محدودسازی یا مسدودسازی روی دستگاه، ارسال ایمیل با قالب انتخابی و ارسال پیامک با ارائه‌دهنده و قالب تنظیمات.',
      'قالب‌های ایمیل نام انگلیسی دارند و متن آن‌ها با ویرایشگر HTML نوشته می‌شود. متغیرها: %servername% و %percentage% و %clientname%؛ همین متغیرها برای قالب پیامک هم هستند.',
    ],
    linesEn: [
      'In traffic alert management you set a usage percent (for example 80% or 100%) and the actions: limit or block operation on the device, email with a chosen template, and SMS with the provider and template from Settings.',
      'Email templates have English names and HTML bodies written in a dedicated editor. Variables: %servername%, %percentage% and %clientname%; the same variables apply to the SMS template.',
    ],
  },
  {
    id: 'customers', icon: 'customers', mock: 'device',
    titleFa: 'مدیریت مشتریان', titleEn: 'Customer management',
    linesFa: [
      'مشتریان: شناسه مشتری (ورودی شما)، نام و نام خانوادگی، نام شرکت (حقوقی)، ایمیل و شماره همراه. افزودن و ویرایش با پاپ‌آپ و حذف با تأیید شناسه کاربری.',
      'کنترل مشتریان گزارش اکسل، فایل تکست و PDF فارسی و انگلیسی اداری می‌دهد؛ با فیلتر مشتریان دارای سرویس فعال و بازه زمانی.',
      'ترافیک مشتری نمودار دقیق مصرف هر مشتری را با انتخاب مشتری نشان می‌دهد.',
    ],
    linesEn: [
      'Customers: customer code (entered by you), full name, company name (legal), email and phone. Add and edit use popups; delete confirms by retyping the customer code.',
      'Customer control exports Excel, text and formal Persian and English PDF reports, filtered by customers with an active service and by time range.',
      'Customer traffic shows an exact consumption chart per selected customer.',
    ],
  },
  {
    id: 'services', icon: 'services', mock: 'chart',
    titleFa: 'مدیریت سرویس‌ها', titleEn: 'Service management',
    linesFa: [
      'سرویس‌ها: شناسه سرویس، نام سرور اختصاصی (حتماً انگلیسی)، آی‌پی‌های سرویس (با کاما جدا)، نوع اینترفیس (Port-channel یا vlan یا Ethernet)، نام اینترفیس، پهنای باند مگابیت (با حرف m کوچک در انتها نمایش داده می‌شود)، کل ترافیک ماهیانه (ماه شمسی از یکم تا پایان ماه)، نوع محاسبه ترافیک (دانلود، آپلود یا هر دو)، انتخاب دستگاه و پایشگر و امکان ریست ترافیک در پایان ماه.',
      'هنگام ایجاد سرویس، عملیات ایجاد اولیه روی دستگاه اجرا می‌شود. عملیات: ویرایش در پاپ‌آپ، حذف با تأیید نام سرور اختصاصی و اضافه کردن ترافیک با پاپ‌آپ توسط ادمین.',
      'کنترل سرویس‌ها گزارش اکسل، تکست و PDF فارسی و انگلیسی می‌دهد و ترافیک سرویس نمودار هر سرویس را نشان می‌دهد.',
    ],
    linesEn: [
      'Services: service code, dedicated server name (must be English), service IPs (comma-separated), interface type (Port-channel, vlan or Ethernet), interface name, bandwidth in megabits (shown with a small m suffix), total monthly traffic (Jalali month from the 1st to month end), traffic calculation type (download, upload or both), device and monitor selection, and optional traffic reset at month end.',
      'When a service is created, the initial operation runs on the device. Actions: edit in a popup, delete by confirming the dedicated server name, and add traffic via an admin popup.',
      'Service control exports Excel, text and Persian and English PDF reports, and service traffic shows each service chart.',
    ],
  },
  {
    id: 'api', icon: 'api-keys', mock: 'terminal',
    titleFa: 'مدیریت وب‌سرویس و توکن Bearer', titleEn: 'Web service management and Bearer token',
    linesFa: [
      'در مدیریت کلیدها نام کلید (انگلیسی)، کلید وب‌سرویس قابل کپی، وضعیت جاودانه یا دارای تاریخ انقضا و نقش وب‌سرویس دیده می‌شود. افزودن فقط با نام کلید و نقش انجام می‌شود و کلید توسط سیستم ساخته می‌شود.',
      'نقش‌های وب‌سرویس دسترسی‌ها را مشخص می‌کنند: مشاهده و ویرایش مشتریان و سرویس‌ها، افزودن ترافیک، مشاهده ترافیک، نمودارها و خریدها. ویرایش و حذف نقش با تأیید نام نقش است.',
      'توکن وب‌سرویس عمومی حتماً Bearer است و در هدر Authorization فرستاده می‌شود: Authorization: Bearer <token>. توکن را در آدرس نفرستید و در لاگ ثبت نکنید.',
      'وب‌سرویس عمومی: افزودن و ویرایش و لیست مشتریان و سرویس‌ها، اضافه کردن ترافیک به سرویس (هر فراخوانی یعنی یک خرید جدید)، داده نمودار و خریدهای هر سرویس و مشتری.',
      'مستندات وب‌سرویس کامل است با نمونه کد به زبان‌های مختلف، دانلود PDF فارسی و انگلیسی و دانلود فایل Postman.',
    ],
    linesEn: [
      'Key management shows the key name (English), the copyable web-service key, forever or expiry status, and the web-service role. Adding needs only a key name and a role; the key is generated by the system.',
      'Web-service roles define permissions: read and write customers and services, add traffic, and read traffic, charts and purchases. Editing and deleting a role confirm by role name.',
      'The public web-service token is always a Bearer token sent in the Authorization header: Authorization: Bearer <token>. Never send the token in the URL or write it to logs.',
      'The public web service supports creating, editing and listing customers and services, adding traffic to a service (every call is a new purchase), chart data, and purchases per service and customer.',
      'The web-service documentation is complete with code samples in many languages, Persian and English PDF downloads, and a Postman file download.',
    ],
  },
  {
    id: 'logs', icon: 'logs', mock: 'device',
    titleFa: 'تاریخچه‌ها', titleEn: 'Histories',
    linesFa: [
      'چهار تاریخچه وجود دارد: لاگ‌های کلی سیستم، لاگ‌های ترمینال دستگاه‌ها، لاگ‌های وب‌سرویس و لاگ‌های کارهای ادمین‌ها.',
      'همه با جستجو، فیلتر بازه تاریخ و سطح یا وضعیت و صفحه‌بندی کار می‌کنند و جزئیات کامل هر لاگ در پاپ‌آپ دیده می‌شود.',
    ],
    linesEn: [
      'There are four histories: general system logs, device terminal logs, web-service logs, and admin activity logs.',
      'All support search, date-range and level or status filters, and pagination; full details of each log open in a popup.',
    ],
  },
  {
    id: 'staff', icon: 'staff', mock: 'sidebar',
    titleFa: 'مدیریت پرسنل و نقش‌ها', titleEn: 'Staff and role management',
    linesFa: [
      'لیست پرسنل: نام کاربری، ایمیل، شماره، رمز عبور و نقش‌های دسترسی. افزودن دستی با دکمه و پاپ‌آپ، ویرایش در پاپ‌آپ و حذف با تأیید نام کاربری.',
      'نقش‌های دسترسی پرسنل ریز و دقیق تعریف می‌شوند؛ افزودن و ویرایش با پاپ‌آپ، جستجو و فیلتر و حذف با تأیید نام دسترسی.',
      'هر پرسنل پروفایل و رمز عبور خود و تأیید دو مرحله‌ای را از صفحه پروفایل مدیریت می‌کند.',
    ],
    linesEn: [
      'Staff list: username, email, phone, password and access roles. Manual adding via button and popup, editing in a popup, and deletion confirmed by username.',
      'Staff access roles are defined fine-grained; add and edit via popup, with search, filters, and deletion confirmed by role name.',
      'Each staff member manages their own profile, password and two-factor authentication from the Profile page.',
    ],
  },
  {
    id: 'settings', icon: 'settings', mock: 'settings',
    titleFa: 'تنظیمات: کپچا، پیامک، زبان و تم', titleEn: 'Settings: captcha, SMS, language and theme',
    linesFa: [
      'کپچای گوگل (کلید سایت و کلید محرمانه) و کپچای سفارشی از تنظیمات روشن و خاموش می‌شوند؛ کلیدهای محرمانه فقط نوشتنی‌اند و دوباره نمایش داده نمی‌شوند.',
      'ارائه‌دهنده پیامک ملی پیامک یا IPPanel است و قالب پیامک با متغیرهای %servername% و %percentage% و %clientname% نوشته می‌شود.',
      'زبان پنل فارسی یا انگلیسی است و امکان چندزبانه شدن وجود دارد. تم پنل از میان ۴۰ تم با حالت روشن، تیره یا خودکار انتخاب می‌شود و منوی کناری جمع‌شونده است.',
    ],
    linesEn: [
      'Google captcha (site key and secret key) and the custom captcha are toggled in Settings; secret keys are write-only and are never shown again.',
      'The SMS provider is Melipayamak or IPPanel, and the SMS template uses the %servername%, %percentage% and %clientname% variables.',
      'The panel language is Persian or English, with room for more languages. The panel theme is chosen from 40 themes with light, dark or auto mode, and the side menu is collapsible.',
    ],
  },
  {
    id: 'faq', icon: 'help', mock: 'none',
    titleFa: 'نکته‌های مهم', titleEn: 'Important notes',
    linesFa: [
      'حذف‌ها همیشه با وارد کردن دوباره نام یا شناسه تأیید می‌شوند تا حذف اشتباهی رخ ندهد.',
      'حجم ترافیک در وب‌سرویس بر حسب بایت است و هر فراخوانی افزودن ترافیک یک خرید جدید ثبت می‌کند.',
      'اگر تست اتصال دستگاه یا پایشگر ناموفق بود، خطا همان‌جا نمایش داده می‌شود و ورودی مقصر مشخص است؛ اطلاعات را اصلاح و دوباره تلاش کنید.',
      'توکن وب‌سرویس و رمزهای دستگاه و پایشگر را مثل رمز عبور نگه دارید؛ آن‌ها در لاگ‌ها ثبت نمی‌شوند.',
    ],
    linesEn: [
      'Deletions always require retyping the name or code, so nothing is deleted by mistake.',
      'Traffic volume in the web service is in bytes, and every add-traffic call records a new purchase.',
      'If a device or monitor connection test fails, the error is shown in place and the faulty field is marked; fix the details and try again.',
      'Treat the web-service token and device and monitor passwords like passwords; they are never written to logs.',
    ],
  },
];

@Component({
  selector: 'app-help-page', standalone: true,
  imports: [Icon],
  template: `
  <section class="page">
    <div class="page-head">
      <span class="head-icon"><app-icon name="help" [size]="26" /></span>
      <div style="flex:1;min-width:160px">
        <h1>{{ i18n.d('help') }}</h1>
        <p class="muted">{{ i18n.t('راهنمای تصویری کامل، از نصب و راه‌اندازی تا استفاده از همه بخش‌ها.', 'A complete visual guide, from installation and setup to using every section.') }}</p>
      </div>
    </div>

    <nav class="card" style="margin-bottom:16px;display:flex;gap:8px;flex-wrap:wrap"
         [attr.aria-label]="i18n.t('فهرست راهنما', 'Guide contents')">
      @for (s of sections; track s.id) {
        <button type="button" class="btn btn-sm" (click)="go(s.id)">
          <app-icon [name]="s.icon" [size]="16" />{{ i18n.t(s.titleFa, s.titleEn) }}
        </button>
      }
    </nav>

    @for (s of sections; track s.id) {
      <article class="card" [id]="'help-' + s.id" style="margin-bottom:16px;scroll-margin-top:16px">
        <h2 style="margin-top:0;display:flex;gap:10px;align-items:center">
          <span class="head-icon" style="width:42px;height:42px;border-radius:13px"><app-icon [name]="s.icon" [size]="21" /></span>
          {{ i18n.t(s.titleFa, s.titleEn) }}
        </h2>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(300px,100%),1fr));gap:18px;align-items:start">
          <div>
            @for (line of lines(s); track $index) { <p style="line-height:2;margin:0 0 10px">{{ line }}</p> }
          </div>
          @if (s.mock !== 'none') {
            <div aria-hidden="true" style="border:1px solid var(--border);border-radius:18px;padding:14px;background:var(--surface-2);min-width:0">
              @switch (s.mock) {
                @case ('sidebar') {
                  <div style="display:flex;gap:12px">
                    <div style="width:34%;display:grid;gap:8px;align-content:start">
                      @for (w of [86, 64, 76, 58, 70, 52]; track $index) {
                        <div [style.width.%]="w" style="height:14px;border-radius:7px;background:var(--accent-gradient);opacity:.75"></div>
                      }
                    </div>
                    <div style="flex:1;display:grid;gap:8px;align-content:start;min-width:0">
                      <div style="height:16px;border-radius:8px;background:var(--accent-soft)"></div>
                      <div style="height:64px;border-radius:12px;background:var(--surface);border:1px solid var(--border)"></div>
                      <div style="height:40px;border-radius:12px;background:var(--surface);border:1px solid var(--border)"></div>
                    </div>
                  </div>
                }
                @case ('dashboard') {
                  <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px">
                    @for (n of [1, 2, 3]; track n) {
                      <div style="background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:12px">
                        <div style="height:10px;width:60%;border-radius:5px;background:var(--accent-soft)"></div>
                        <div style="height:18px;width:42%;border-radius:6px;background:var(--accent-gradient);margin-top:10px"></div>
                      </div>
                    }
                    <div style="grid-column:1/-1;background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:10px">
                      <svg viewBox="0 0 320 90" style="width:100%;height:auto;display:block">
                        <polyline points="0,72 45,58 90,64 135,38 180,46 225,24 270,32 320,12" fill="none"
                                  stroke="var(--accent)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
                      </svg>
                    </div>
                  </div>
                }
                @case ('device') {
                  <div style="display:grid;gap:8px">
                    <div style="display:grid;grid-template-columns:2fr 1fr 1fr 1fr;gap:8px">
                      @for (n of [1, 2, 3, 4]; track n) {
                        <div style="height:12px;border-radius:6px;background:var(--accent-soft)"></div>
                      }
                    </div>
                    @for (r of [1, 2, 3]; track r) {
                      <div style="display:grid;grid-template-columns:2fr 1fr 1fr 1fr;gap:8px;align-items:center">
                        <div style="height:11px;border-radius:6px;background:var(--surface);border:1px solid var(--border)"></div>
                        <div style="height:11px;border-radius:6px;background:var(--surface);border:1px solid var(--border)"></div>
                        <div style="height:11px;border-radius:6px;background:var(--surface);border:1px solid var(--border)"></div>
                        <div style="display:flex;gap:5px">
                          <span style="width:18px;height:18px;border-radius:6px;background:var(--accent-gradient)"></span>
                          <span style="width:18px;height:18px;border-radius:6px;background:var(--accent-soft)"></span>
                        </div>
                      </div>
                    }
                  </div>
                }
                @case ('chart') {
                  <svg viewBox="0 0 320 130" style="width:100%;height:auto;display:block">
                    <line x1="8" y1="118" x2="312" y2="118" stroke="var(--border)" stroke-width="2" />
                    <polyline points="8,102 55,84 102,92 149,58 196,70 243,36 290,48 312,22" fill="none"
                              stroke="var(--accent)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
                    <polyline points="8,112 55,100 102,106 149,88 196,94 243,74 290,80 312,64" fill="none"
                              stroke="var(--accent-2, #0EA5E9)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity=".7" />
                  </svg>
                }
                @case ('terminal') {
                  <div class="terminal" dir="ltr" style="max-height:none">
                    <div>$ show version</div>
                    <div>Cisco IOS Software, Version 17.x</div>
                    <div>hostname router-01</div>
                    <div style="opacity:.75">Authorization: Bearer &lt;token&gt;</div>
                  </div>
                }
                @case ('settings') {
                  <div style="display:grid;gap:12px">
                    @for (n of [1, 2, 3]; track n) {
                      <div style="display:flex;align-items:center;gap:10px">
                        <span style="width:40px;height:22px;border-radius:999px;background:var(--accent-gradient);flex:none;position:relative">
                          <span style="position:absolute;top:3px;inset-inline-end:3px;width:16px;height:16px;border-radius:50%;background:#fff"></span>
                        </span>
                        <span style="height:11px;flex:1;border-radius:6px;background:var(--surface);border:1px solid var(--border)"></span>
                      </div>
                    }
                    <div style="display:flex;gap:8px;flex-wrap:wrap">
                      @for (c of swatches; track c) {
                        <span [style.background]="c" style="width:26px;height:26px;border-radius:50%"></span>
                      }
                    </div>
                  </div>
                }
              }
            </div>
          }
        </div>
      </article>
    }
  </section>`,
})
export class HelpPage {
  i18n = inject(I18n);
  readonly sections = SECTIONS;
  readonly swatches = [
    'linear-gradient(135deg,#C1165E,#6D5DF6)', 'linear-gradient(135deg,#0EA5E9,#2563EB)',
    'linear-gradient(135deg,#16A34A,#14B8A6)', 'linear-gradient(135deg,#F59E0B,#E11D48)',
    'linear-gradient(135deg,#A855F7,#EC4899)', 'linear-gradient(135deg,#F97316,#F59E0B)',
  ];

  lines(s: HelpSection): string[] { return s.linesFa.map((fa, i) => this.i18n.t(fa, s.linesEn[i])); }

  go(id: string): void {
    document.getElementById(`help-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

@Component({
  selector: 'app-about-page', standalone: true,
  imports: [Icon],
  template: `
  <section class="page">
    <div class="card" style="text-align:center;padding:36px 22px;margin-bottom:16px">
      <img src="logo.svg" alt="FlowDS" width="96" height="96" style="max-width:100%">
      <h1 style="margin:14px 0 6px" dir="ltr">FlowDS</h1>
      <p class="muted" style="max-width:680px;margin:0 auto;line-height:2">
        {{ i18n.t('سامانه مدیریت ترافیک و سرویس‌های شبکه؛ دستگاه‌ها و شل‌های روتر، پایشگرهای NfSen، مشتریان و سرویس‌ها، اعلان‌های ترافیک و وب‌سرویس عمومی با توکن Bearer، همه در یک پنل فارسی و انگلیسی با ۴۰ تم.',
                   'A network traffic and service management system: router devices and shells, NfSen monitors, customers and services, traffic alerts, and a public web service with Bearer tokens — all in one Persian and English panel with 40 themes.') }}
      </p>
      <p style="margin:16px 0 0"><span class="badge">{{ i18n.t('نسخه', 'Version') }} {{ i18n.num('1.0.0') }}</span></p>
    </div>

    <div class="card" style="margin-bottom:16px">
      <h2 style="margin-top:0">{{ i18n.t('قابلیت‌ها', 'Features') }}</h2>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr));gap:14px">
        @for (f of features; track f.icon) {
          <div style="display:flex;gap:12px;align-items:flex-start">
            <span class="head-icon" style="width:42px;height:42px;border-radius:13px;flex:none"><app-icon [name]="f.icon" [size]="21" /></span>
            <div>
              <strong>{{ i18n.t(f.titleFa, f.titleEn) }}</strong>
              <p class="muted" style="margin:4px 0 0;line-height:1.9">{{ i18n.t(f.descFa, f.descEn) }}</p>
            </div>
          </div>
        }
      </div>
    </div>

    <div class="card">
      <h2 style="margin-top:0">{{ i18n.t('فناوری‌ها', 'Technologies') }}</h2>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        @for (tech of technologies; track tech) { <span class="badge" dir="ltr">{{ tech }}</span> }
      </div>
      <p class="muted" style="line-height:2;margin-bottom:0">
        {{ i18n.t('برای استفاده از همه بخش‌ها، راهنمای استفاده را ببینید؛ مستندات وب‌سرویس عمومی هم با نمونه کد و فایل Postman در بخش مدیریت وب‌سرویس است. امنیت اولویت اول است: توکن‌ها و رمزها در لاگ ثبت نمی‌شوند و اطلاعات سرور نمایش داده نمی‌شود.',
                   'See the User Guide for every section; the public web-service documentation, with code samples and a Postman file, lives under Web Service Management. Security comes first: tokens and passwords are never written to logs, and server information is hidden.') }}
      </p>
    </div>
  </section>`,
})
export class AboutPage {
  i18n = inject(I18n);
  readonly technologies = ['Angular', 'Django', 'MySQL 9', 'Redis', 'Nginx', 'Celery', 'ECharts'];
  readonly features = [
    { icon: 'devices', titleFa: 'دستگاه‌ها و شل‌ها', titleEn: 'Devices and shells', descFa: 'مدیریت روترها با تست اتصال، شل‌های امن زیر اینترفیس و ترمینال تحت وب.', descEn: 'Router management with connection tests, safe interface-submode shells and a web terminal.' },
    { icon: 'monitor', titleFa: 'پایشگر ترافیک NfSen', titleEn: 'NfSen traffic monitor', descFa: 'جمع‌آوری دوره‌ای ترافیک اینترفیس‌ها از سرورهای NfSen.', descEn: 'Periodic interface traffic collection from NfSen servers.' },
    { icon: 'customers', titleFa: 'مشتریان و سرویس‌ها', titleEn: 'Customers and services', descFa: 'مدیریت مشتری و سرویس، خرید ترافیک و گزارش‌های اداری فارسی و انگلیسی.', descEn: 'Customer and service management, traffic purchases and formal Persian and English reports.' },
    { icon: 'alerts', titleFa: 'اعلان‌های ترافیک', titleEn: 'Traffic alerts', descFa: 'محدودسازی یا مسدودسازی خودکار و ایمیل و پیامک بر اساس درصد مصرف.', descEn: 'Automatic limiting or blocking plus email and SMS by usage percent.' },
    { icon: 'api-keys', titleFa: 'وب‌سرویس عمومی', titleEn: 'Public web service', descFa: 'API کامل با توکن Bearer، نقش‌های دسترسی، مستندات و فایل Postman.', descEn: 'A complete API with Bearer tokens, access roles, documentation and a Postman file.' },
    { icon: 'logs', titleFa: 'تاریخچه‌ها', titleEn: 'Histories', descFa: 'لاگ سیستم، ترمینال، وب‌سرویس و کارهای ادمین‌ها با جستجو و فیلتر.', descEn: 'System, terminal, web-service and admin logs with search and filters.' },
    { icon: 'staff-roles', titleFa: 'پرسنل و دسترسی‌ها', titleEn: 'Staff and permissions', descFa: 'نقش‌های ریز و دقیق، تأیید دو مرحله‌ای و ورود با گوگل، تلگرام و شماره همراه.', descEn: 'Fine-grained roles, two-factor authentication, and Google, Telegram and phone sign-in.' },
    { icon: 'palette', titleFa: '۴۰ تم و ۸ زبان', titleEn: '40 themes and 8 languages', descFa: 'ظاهر کاملاً ریسپانسیو با منوی جمع‌شونده و حالت روشن، تیره و خودکار.', descEn: 'A fully responsive look with a collapsible menu and light, dark and auto modes.' },
  ];
}
