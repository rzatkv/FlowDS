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
      'پیش‌نیاز: یک سرور تازه Debian/Ubuntu یا خانواده RHEL با دسترسی root و اینترنت؛ برای SSL دامنه‌ای که رکورد DNS آن به آی‌پی همین سرور اشاره کند. لازم نیست چیزی را دستی نصب کنید.',
      'نصب با یک دستور انجام می‌شود و نصب‌کننده خودش وابستگی‌ها را چک و نصب می‌کند: Python 3.12 یا بالاتر، Node.js 24، MySQL 9، Redis، Nginx، git و ابزارهای بیلد؛ منطقه زمانی سرور Asia/Tehran و همگام‌سازی NTP هم تنظیم می‌شود. خروجی ترمینال فقط انگلیسی و به‌صورت مرحله‌های تیک‌خورنده است و خروجی بسته‌ها در فایل لاگ /var/log/flowds-install.log می‌رود، نه در ترمینال.',
      'در پایان آدرس پنل و نام کاربری و رمز ادمین اولیه فقط همان یک بار نمایش داده می‌شود؛ رمز را همان‌جا بردارید و بعد از اولین ورود عوض کنید. برای به‌روزرسانی و تعمیر همیشه تازه‌ترین نصب‌کننده را بگیرید: curl -fsSL https://raw.githubusercontent.com/rzatkv/FlowDS/main/installation/install.sh -o /tmp/flowds-install.sh && sudo bash /tmp/flowds-install.sh --repair — دیتابیس، تنظیمات و فایل‌های آپلودی حفظ می‌شوند.',
    ],
    linesEn: [
      'Requirements: a fresh Debian/Ubuntu or RHEL-family server with root access and internet; for SSL, a domain whose DNS record points to this server IP. You do not need to install anything manually.',
      'Installation runs with one command and the installer checks and installs the dependencies itself: Python 3.12 or newer, Node.js 24, MySQL 9, Redis, Nginx, git and build tools; it also sets the server time zone to Asia/Tehran and NTP synchronization. Terminal output is English only, as ticking steps, and package output goes to the log file /var/log/flowds-install.log, not to the terminal.',
      'At the end, the panel address and the initial admin username and password are shown only once; take the password then and change it after first sign-in. For update and repair always fetch the freshest installer: curl -fsSL https://raw.githubusercontent.com/rzatkv/FlowDS/main/installation/install.sh -o /tmp/flowds-install.sh && sudo bash /tmp/flowds-install.sh --repair — the database, settings and uploaded files are kept.',
    ],
  },
  {
    id: 'login', icon: 'lock', mock: 'sidebar',
    titleFa: 'ورود پرسنل', titleEn: 'Staff sign-in',
    linesFa: [
      'ورود با نام کاربری و رمز عبور و با شماره همراه و کد تأیید پیامکی ممکن است؛ ورود با گوگل و تلگرام فقط وقتی در تنظیمات، بخش اتصال‌ها فعال و تنظیم شده باشند نشان داده می‌شود.',
      'اگر تأیید دو مرحله‌ای در پروفایل فعال شده باشد، پس از رمز عبور کد یک‌بارمصرف برنامه احراز هویت هم خواسته می‌شود.',
      'بازیابی رمز عبور با کد تأیید ایمیل یا پیامک انجام می‌شود. کپچای گوگل و کپچای سفارشی از تنظیمات فعال می‌شوند و هر دو می‌توانند هم‌زمان روشن باشند؛ در کپچای سفارشی رقم‌های فارسی هم قبول است.',
    ],
    linesEn: [
      'Sign in with username and password or with a phone number and SMS code; Google and Telegram sign-in appear only when enabled and configured under Settings, Connections.',
      'If two-factor authentication is enabled in your profile, a one-time code from your authenticator app is also required after the password.',
      'Password recovery uses a verification code by email or SMS. Google captcha and custom captcha are enabled in Settings and both can be on at the same time; Persian digits are also accepted in the custom captcha.',
    ],
  },
  {
    id: 'dashboard', icon: 'dashboard', mock: 'dashboard',
    titleFa: 'داشبورد', titleEn: 'Dashboard',
    linesFa: [
      'داشبورد چهار کارت آماری (سرویس‌های فعال، مشتریان، دستگاه‌ها و پایشگرهای ترافیک) و ویجت‌های قابل جابه‌جایی و بزرگ و کوچک‌کردن با موس دارد؛ با دکمه شخصی‌سازی ویجت‌ها هر ویجت نشان یا پنهان می‌شود و چیدمان برای هر کاربر ذخیره می‌شود.',
      'کنار زنگوله، تقویم شمسی با مناسبت‌ها و صفحه رویدادها هست؛ در رویدادها رویداد و تعطیلات تعریف و تاریخ شمسی، میلادی و قمری به هم تبدیل می‌شود. منوی کناری هم جمع‌شونده است.',
    ],
    linesEn: [
      'The dashboard has four stat cards (active services, customers, devices and traffic monitors) and widgets that can be dragged and resized with the mouse; the Customize widgets button shows or hides each widget, and the layout is saved per user.',
      'Beside the bell are the Jalali calendar with occasions and the Events page, where events and holidays are defined and Jalali, Gregorian and Hijri dates are converted. The side menu is collapsible.',
    ],
  },
  {
    id: 'devices', icon: 'devices', mock: 'device',
    titleFa: 'دستگاه‌ها', titleEn: 'Devices',
    linesFa: [
      'در صفحه دستگاه‌ها فقط نام، مدل، آی‌پی و هاست‌نیم دیده می‌شود. افزودن با پاپ‌آپ: نام دستگاه، آی‌پی، پورت SSH، نام کاربری و رمز عبور.',
      'بلافاصله بعد از ذخیره، تست اتصال انجام می‌شود و در صورت موفقیت دستور show version اجرا و نسخه سیستم‌عامل روتر سیسکو، مدل و هاست‌نیم ذخیره می‌شود.',
      'عملیات هر دستگاه: مدیریت دستگاه، تست اتصال (با تأیید شما در پاپ‌آپ)، ویرایش اطلاعات اتصال و حذف با وارد کردن دوباره نام دستگاه. جستجو و فیلتر در بالای جدول است.',
      'روترهای قدیمی سیسکو که فقط الگوریتم‌های قدیمی SSH (SHA1 و ssh-rsa) دارند هم وصل می‌شوند؛ الگوریتم‌های جدید همیشه اول پیشنهاد می‌شوند و قدیمی فقط وقتی دستگاه هیچ الگوریتم جدیدی نداشته باشد استفاده می‌شود.',
    ],
    linesEn: [
      'The devices page shows only name, model, IP and hostname. Adding uses a popup: device name, IP, SSH port, username and password.',
      'Right after saving, a connection test runs; on success the show version command is executed and the Cisco router OS version, model and hostname are stored.',
      'Per-device actions: manage device, test connection (with your confirmation in a popup), edit connection details, and delete by retyping the device name. Search and filters sit above the table.',
      'Older Cisco routers that only offer legacy SSH algorithms (SHA1 and ssh-rsa) connect too; modern algorithms are always offered first and legacy ones are used only when the device has no modern algorithm.',
    ],
  },
  {
    id: 'shells', icon: 'shell', mock: 'terminal',
    titleFa: 'مدیریت دستگاه و شل‌ها', titleEn: 'Device management and shells',
    linesFa: [
      'پاپ‌آپ مدیریت دستگاه چهار تب دارد: عملیات‌ها، شل‌ها، تاریخچه اجرا و ترمینال دستگاه؛ هر تب دکمه ذخیره جدا دارد.',
      'در عملیات‌ها برای ایجاد اولیه، مسدودسازی، محدودسازی، رفع مسدودی، رفع محدودی و شل جمع‌آوری سرویس، شل مربوط به همان دستگاه انتخاب می‌شود؛ شل جمع‌آوری هنگام پایان‌یافته کردن سرویس اجرا می‌شود.',
      'نام شل حتماً انگلیسی است و دستورات حتماً انگلیسی و زیر هم (چندخطی) نوشته می‌شوند؛ تک‌خطی قبول نیست. فقط دستورات زیر اینترفیس مجاز است و دستورات پرریسک مثل reload ممنوع‌اند: هنگام تایپ، نوشته ممنوعه قرمز می‌شود، خطای «استفاده از دستورات پر ریسک مجاز نیست» دیده می‌شود و ذخیره ممکن نیست.',
      'متغیرهای شل: %interface_name% و %interface_mode% و %ipaddress% (لیست آی‌پی سرویس با پیشوند CIDR و جدا با کاما، مثل 172.16.1.29/30؛ روی دستگاه به صورت آی‌پی و نت‌ماسک اجرا می‌شود، مثل ip address 172.16.1.29 255.255.255.252 و از آی‌پی دوم به بعد انتهای دستور secondary اضافه می‌شود) و %shape% و %description% و %vlanid% و %customername% (نام مشتری).',
      'اجرا خط‌به‌خط است؛ در هر خط ارور، همان ارور لاگ و ادامه متوقف می‌شود. تاریخچه اجرا شناسه لاگ، زمان، شروع، خاتمه و وضعیت را نشان می‌دهد و خروجی کامل ترمینال در پاپ‌آپ جدا دیده می‌شود.',
      'ترمینال دستگاه یک ترمینال کوچک تحت وب است و فقط وقتی در تنظیمات، بخش امنیت فعال باشد دیده می‌شود؛ می‌شود آن را به دستگاه‌های مشخص محدود کرد. جلوی دستورات پرریسک گرفته می‌شود و هر دستور لاگ می‌شود.',
    ],
    linesEn: [
      'The device management popup has four tabs: operations, shells, execution history and device terminal; each tab has its own save button.',
      'In operations, you pick the shell of that device for initial creation, block, limit, unblock, unlimit and the service teardown shell; the teardown shell runs when a service is ended.',
      'Shell names must be English and commands must be English and written line under line (multi-line); a single line is not accepted. Only interface-submode commands are allowed and high-risk commands such as reload are forbidden: while typing, forbidden text turns red, the error "High-risk commands are not allowed" is shown, and saving is impossible.',
      'Shell variables: %interface_name%, %interface_mode%, %ipaddress% (comma-separated service IP list with CIDR prefixes, e.g. 172.16.1.29/30; on the device it runs as address plus netmask, e.g. ip address 172.16.1.29 255.255.255.252, and from the second IP on "secondary" is appended), %shape%, %description%, %vlanid% and %customername% (customer name).',
      'Execution is line by line; on any line error, that error is logged and execution stops. Execution history shows log id, time, start, finish and status, and the full terminal output opens in a separate popup.',
      'The device terminal is a small web terminal shown only when enabled under Settings, Security; it can be limited to specific devices. High-risk commands are blocked and every command is logged.',
    ],
  },
  {
    id: 'monitors', icon: 'monitor', mock: 'chart',
    titleFa: 'پایشگر ترافیک (NfSen)', titleEn: 'Traffic monitor (NfSen)',
    linesFa: [
      'سرورهای NfSen از طریق API ترافیک NfSen وصل می‌شوند. افزودن با پاپ‌آپ: نام دستگاه در سرور NfSen، آی‌پی سرور، دامنه سرور، کلید وب‌سرویس NfSen و زمان جمع‌آوری اطلاعات (دقیقه، مثلاً هر 5 دقیقه).',
      'بعد از ذخیره تست اتصال انجام می‌شود؛ اگر موفق بود پیام موفقیت می‌آید و سرور به لیست اضافه می‌شود، و اگر ناموفق بود خطا نمایش داده می‌شود، در همان صفحه می‌مانید و ورودی مقصر قرمز می‌شود.',
      'عملیات: تست اتصال (با تأیید قبل از تست)، جمع‌آوری اجباری برای گرفتن همین لحظه ترافیک از سرور NfSen و دیدن نتیجه و تعداد سرویس‌های به‌روزشده، ویرایش و حذف با وارد کردن دوباره نام سرور. آخرین تست و آخرین جمع‌آوری هم در جدول دیده می‌شود و جمع‌آوری دوره‌ای دقیقاً با همان بازه دقیقه‌ای واردشده انجام می‌شود.',
    ],
    linesEn: [
      'NfSen servers connect through the NfSen Traffic API. Adding uses a popup: device name on the NfSen server, server IP, server domain, NfSen web-service key, and collection interval in minutes (for example every 5 minutes).',
      'After saving, a connection test runs; on success you get a success message and the server joins the list, and on failure the error is shown, you stay on the form, and the faulty field turns red.',
      'Actions: test connection (with confirmation before testing), force collect to fetch traffic from the NfSen server right now and see the result and updated-service count, edit, and delete by retyping the server name. The table also shows the last test and last collection, and periodic collection runs exactly at the entered minute interval.',
    ],
  },
  {
    id: 'monitor-control', icon: 'monitor-control', mock: 'device',
    titleFa: 'کنترل پایشگر', titleEn: 'Monitor control',
    linesFa: [
      'در صفحه کنترل پایشگر، زیر پایشگر ترافیک، اول سرور پایشگر از دراپ‌داون انتخاب می‌شود و بعد لیست اینترفیس‌های همان سرور NfSen در جدول زیر آن بارگذاری می‌شود؛ کلید وب‌سرویس سرور هرگز به مرورگر نمی‌آید و همه درخواست‌ها از بک‌اند پنل رد می‌شوند.',
      'افزودن اینترفیس با پاپ‌آپ است: ifIndex، نام اینترفیس، نام روتر و توضیحات؛ ویرایش هم با پاپ‌آپ پیش‌پر شده انجام می‌شود و حذف با وارد کردن دوباره نام اینترفیس تأیید می‌شود. ifIndex یا نام تکراری با خطای سرور رد می‌شود.',
      'روی جدول جستجوی آزاد، فیلتر روتر و توضیحات، بازه ifIndex، مرتب‌سازی ستون‌ها و صفحه‌بندی با انتخاب تعداد در صفحه هست. هر افزودن، ویرایش و حذف و خطای آن‌ها با نام پرسنل در تاریخچه کارهای ادمین‌ها ثبت می‌شود.',
    ],
    linesEn: [
      'On the monitor control page, under traffic monitor, you first select the monitor server from the dropdown and then the interface list of that NfSen server loads in the table below it; the server web-service key never reaches the browser and every request goes through the panel backend.',
      'Adding an interface uses a popup: ifIndex, interface name, router name and description; editing also uses a prefilled popup, and deletion is confirmed by retyping the interface name. A duplicate ifIndex or name is rejected with the server error.',
      'The table has free-text search, router and description filters, an ifIndex range, column sorting, and pagination with a per-page choice. Every add, edit and delete and their errors are recorded with the staff name in the admin activity history.',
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
      'در مدیریت اعلان‌های ترافیک درصد مصرف (مثلاً 80٪ یا 100٪) تعیین می‌شود و کارها مشخص‌اند: عملیات محدودسازی یا مسدودسازی روی دستگاه یا بدون عملیات دستگاه، ارسال ایمیل با قالب انتخابی و ارسال پیامک با ارائه‌دهنده و قالب تنظیمات.',
      'قالب‌های ایمیل نام انگلیسی و موضوع دارند و متن آن‌ها با ویرایشگر HTML نوشته می‌شود و پیش‌نمایش زنده دارد. متغیرها: %servername% و %percentage% و %clientname%؛ همین متغیرها برای قالب پیامک هم هستند.',
    ],
    linesEn: [
      'In traffic alert management you set a usage percent (for example 80% or 100%) and the actions: limit or block operation on the device or no device action, email with a chosen template, and SMS with the provider and template from Settings.',
      'Email templates have English names and subjects, and their HTML bodies are written in a dedicated editor with a live preview. Variables: %servername%, %percentage% and %clientname%; the same variables apply to the SMS template.',
    ],
  },
  {
    id: 'customers', icon: 'customers', mock: 'device',
    titleFa: 'مدیریت مشتریان', titleEn: 'Customer management',
    linesFa: [
      'مشتریان: شناسه مشتری (ورودی شما)، نام و نام خانوادگی (نام انگلیسی آن هنگام تایپ پیش‌نمایش داده می‌شود)، نام شرکت (حقوقی)، ایمیل و شماره همراه. افزودن و ویرایش با پاپ‌آپ و حذف با تأیید شناسه مشتری.',
      'کنترل مشتریان گزارش اکسل، فایل تکست و PDF فارسی و انگلیسی اداری می‌دهد؛ با فیلتر مشتریان دارای سرویس فعال و بازه زمانی.',
      'ترافیک مشتری نمودار دقیق مصرف هر مشتری را با انتخاب مشتری نشان می‌دهد.',
    ],
    linesEn: [
      'Customers: customer code (entered by you), full name (its English name is previewed while typing), company name (legal), email and phone. Add and edit use popups; delete confirms by retyping the customer code.',
      'Customer control exports Excel, text and formal Persian and English PDF reports, filtered by customers with an active service and by time range.',
      'Customer traffic shows an exact consumption chart per selected customer.',
    ],
  },
  {
    id: 'services', icon: 'services', mock: 'chart',
    titleFa: 'مدیریت سرویس‌ها', titleEn: 'Service management',
    linesFa: [
      'سرویس‌ها: شناسه سرویس، نام سرور اختصاصی (حتماً انگلیسی)، مشتری، آی‌پی‌های سرویس (با کاما جدا)، نوع اینترفیس (Port-channel یا vlan یا Ethernet)، نام اینترفیس، پهنای باند مگابیت (با حرف m کوچک در انتها نمایش داده می‌شود)، کل ترافیک ماهیانه بر حسب GiB، نوع محاسبه ترافیک (دانلود، آپلود یا هر دو)، انتخاب دستگاه و پایشگر، دوره ریست ترافیک از فهرست کشویی و شروع و پایان سرویس با تقویم پنل و ساعت.',
      'دوره ریست سه حالت دارد: دوره ماهانه شمسی (ریست در یکم ماه شمسی)، دوره پرداخت مشتری (فقط در این حالت شروع و پایان سرویس الزامی است و ریست دقیقاً سر ساعت پایان سرویس انجام می‌شود) و بدون ریست. در دو حالت ماهانه شمسی و بدون ریست، پایان سرویس (ends_at) اختیاری است و می‌تواند خالی بماند؛ اگر خالی باشد مسدودی خودکار پایان دوره وجود ندارد. اگر پایان سرویس ثبت شده باشد، در هر سه حالت اگر تا پایان سرویس تمدیدی ثبت نشده باشد سیستم خودش سرویس را مسدود می‌کند.',
      'با دکمه تمدید، شروع و پایان دوره بعد با تقویم پنل و ساعت ثبت می‌شود. تمدیدِ از پیش ثبت‌شده موعد ریست یا مسدودی دوره جاری را عقب نمی‌اندازد و جلوی آن را نمی‌گیرد؛ سر پایان سرویس، اول همان لحظه از پایشگر جمع‌آوری، بعد ترافیک دوره پرداخت ریست و دوره جدید اعمال می‌شود. اگر سرویس به‌خاطر پایان دوره مسدود شده باشد، تمدید همان لحظه ترافیک را ریست و سرویس را رفع مسدودی می‌کند و روزهای مسدودی در مصرف دوره جدید حساب نمی‌شود؛ مسدودی دستی خودکار برنمی‌گردد. شرط تمدید دقیقاً همین است: تمدید اگر و فقط اگر اعمال‌شده (applied) است که ends_at خالی باشد یا ends_at <= now باشد یا expiry_blocked=true باشد؛ در غیر این صورت، یعنی وقتی ends_at در آینده است و expiry_blocked درست نیست، تمدید در انتظار (pending) است و تمدیدِ در انتظار سر ends_at اعمال می‌شود.',
      'همگام‌سازی با WHMCS: اگر مدیر در WHMCS تاریخ سررسید/پایان سرویس (nextduedate) را عوض کند، ماژول WHMCS همان لحظه با متد PATCH /api/v1/services/{service_code}/period/ و دسترسی services.write تاریخ پایان دوره (ends_at) را در FlowDS اصلاح می‌کند؛ موعد ریست و مسدودی دوره جاری همان لحظه جابه‌جا می‌شود و اگر سرویس به‌خاطر پایان دوره مسدود بوده و تاریخ جدید در آینده باشد، رفع مسدودی می‌شود.',
      'وضعیت‌ها: فعال، محدود شده، مسدود شده، غیرفعال، پایان‌یافته و پاک‌شده. مصرف در دو خط برچسب‌دار مصرف‌شده و باقی‌مانده دیده می‌شود و شروع و پایان سرویس هم در جدول هست. پاک‌شده‌ها در لیست پیش‌فرض نیستند و با فیلتر وضعیت دیده می‌شوند. برای سرویس مسدود، پایان‌یافته و پاک‌شده ترافیک جمع‌آوری نمی‌شود؛ سرویس محدود جمع‌آوری می‌شود.',
      'هنگام ایجاد سرویس، عملیات ایجاد اولیه روی دستگاه اجرا می‌شود. عملیات هر ردیف: اضافه کردن ترافیک، ویرایش در پاپ‌آپ، حذف با تأیید نام سرور اختصاصی، ریست دستی، تمدید و پایان‌یافته. ریست دستی با پاپ‌آپ تأیید اول همان لحظه از پایشگر جمع‌آوری می‌کند، بعد مصرف را صفر، ترافیک اضافه خریداری‌شده را پاک و محدودیت را برمی‌دارد و تاریخ‌ها و تمدید ثبت‌شده دست نمی‌خورند؛ اگر پایشگر جواب ندهد ریست انجام نمی‌شود و خطای collect_failed می‌آید. پایان‌یافته فقط دستی یا با وب‌سرویس است و شل جمع‌آوری سرویس را اجرا می‌کند؛ در صورت موفقیت وضعیت پاک‌شده می‌شود و در صورت خطا پایان‌یافته می‌ماند تا با تلاش دوباره انجام شود.',
      'کنترل سرویس‌ها گزارش اکسل، تکست و PDF فارسی و انگلیسی می‌دهد و ترافیک سرویس نمودار هر سرویس را نشان می‌دهد.',
    ],
    linesEn: [
      'Services: service code, dedicated server name (must be English), customer, service IPs (comma-separated), interface type (Port-channel, vlan or Ethernet), interface name, bandwidth in megabits (shown with a small m suffix), total monthly traffic in GiB, traffic calculation type (download, upload or both), device and monitor selection, the traffic reset period from a dropdown, and service start and end with the panel calendar picker and time.',
      'The reset period has three modes: Jalali monthly period (reset on the 1st of the Jalali month), customer billing period (only in this mode are the service start and end required, and the reset happens exactly at the service end time), and no reset. In the Jalali monthly and no-reset modes, the service end (ends_at) is optional and may be left empty; when it is empty there is no automatic end-of-period block. If the service end is set, then in all three modes, if no renewal is registered by the service end, the system blocks the service itself.',
      'The Renew button registers the next period start and end with the panel calendar picker and time. A renewal registered ahead never postpones or prevents the current period due reset or block; at the service end, traffic is collected from the monitor at that moment first, then billing-period traffic resets and the new period applies. If the service was blocked because its period ended, renewal resets traffic and unblocks it immediately and the blocked days do not count toward the new period usage; a manual block is never restored automatically. The renewal condition is exact: a renewal is applied if and only if ends_at is empty, or ends_at <= now, or expiry_blocked=true; otherwise, when ends_at is in the future and expiry_blocked is not true, the renewal is pending, and the pending renewal is applied at ends_at.',
      'WHMCS sync: when an admin edits a service next due date (nextduedate) in WHMCS, the WHMCS module immediately corrects the period end date (ends_at) in FlowDS through PATCH /api/v1/services/{service_code}/period/ with the services.write permission; the current due reset and block moment moves right away, and an expiry-blocked service with a future new date is unblocked.',
      'Statuses: active, limited, blocked, inactive, ended and deleted. Usage is shown as two labeled lines, used and remaining, and the service start and end are in the table too. Deleted services are not in the default list and are shown with the status filter. No traffic is collected for blocked, ended or deleted services; limited services still collect.',
      'When a service is created, the initial operation runs on the device. Row actions: add traffic, edit in a popup, delete by confirming the dedicated server name, manual reset, renew and end service. Manual reset, after its confirmation popup, collects from the monitor at that moment first, then zeroes usage, clears purchased extra traffic and lifts any limit, leaving the dates and any registered renewal untouched; if the monitor does not answer, nothing resets and a collect_failed error is shown. Ending is manual or via the web service only and runs the service teardown shell; on success the status becomes deleted, and on failure it stays ended so it can be retried.',
      'Service control exports Excel, text and Persian and English PDF reports, and service traffic shows each service chart.',
    ],
  },
  {
    id: 'api', icon: 'api-keys', mock: 'terminal',
    titleFa: 'مدیریت وب‌سرویس و توکن Bearer', titleEn: 'Web service management and Bearer token',
    linesFa: [
      'در مدیریت کلیدها نام کلید (انگلیسی)، کلید وب‌سرویس قابل کپی، وضعیت جاودانه یا دارای تاریخ انقضا، نقش وب‌سرویس و آخرین استفاده دیده می‌شود. افزودن با نام کلید، نقش و تاریخ انقضای اختیاری انجام می‌شود (خالی یعنی جاودانه) و خود کلید توسط سیستم ساخته می‌شود.',
      'نقش‌های وب‌سرویس دسترسی‌ها را مشخص می‌کنند: مشاهده و ایجاد و ویرایش مشتریان و سرویس‌ها، افزودن ترافیک، محدودسازی و مسدودسازی و رفع محدودی و رفع مسدودی و پایان‌یافته کردن سرویس، و مشاهده نمودارها و خریدها. ویرایش و حذف نقش با تأیید نام نقش است.',
      'توکن وب‌سرویس عمومی حتماً Bearer است و در هدر Authorization فرستاده می‌شود: Authorization: Bearer <token>. توکن را در آدرس نفرستید و در لاگ ثبت نکنید.',
      'FlowDS همان autods-api است: همان سیستم و همان وب‌سرویس. آدرس پایه، دامنه پنل به‌علاوه /api/v1/ است (مثلاً https://autods.mirrorservice.ir/api/v1/) و استفاده‌کننده‌های وب‌سرویس، مثل ماژول WHMCS، باید آدرس پایه وب‌سرویس را به‌صورت یک فیلد در تنظیمات نگه دارند، نه به‌صورت ثابت در کد.',
      'وب‌سرویس عمومی: لیست فقط‌خواندنی دستگاه‌ها و پایشگرهای ترافیک، افزودن و ویرایش و لیست مشتریان و سرویس‌ها (با دوره ریست و شروع و پایان سرویس)، اضافه کردن ترافیک بر حسب GiB به سرویس (هر فراخوانی یعنی یک خرید جدید)، محدودسازی، مسدودسازی، رفع محدودی و رفع مسدودی دستی، تمدید و پایان‌یافته کردن سرویس، داده نمودار و خریدهای هر سرویس و مشتری.',
      'لیست مشتریان در وب‌سرویس با جستجو و صفحه‌بندی گرفته می‌شود و برای بررسی وجود مشتری، متد بررسی وجود مشتری با دقیقاً یکی از شناسه مشتری، ایمیل یا شماره همراه صدا زده می‌شود؛ پاسخ فقط هست یا نیست بودن مشتری و در صورت وجود، شناسه عددی، شناسه مشتری و نام و نام خانوادگی اوست و ایمیل و شماره همراه برگردانده نمی‌شود. هر دو متد با دسترسی مشاهده مشتریان کار می‌کنند. هنگام ایجاد مشتری، شماره همراه دقیقاً همان‌طور که داده شده ذخیره می‌شود و هنگام ذخیره هیچ نرمال‌سازی نمی‌شود؛ بررسی وجود، هم شماره ذخیره‌شده و هم شماره پرسیده‌شده را نرمال می‌کند (رقم‌های فارسی و عربی به رقم لاتین تبدیل و فاصله‌ها حذف می‌شوند) و بعد آن‌ها را دقیقاً مقایسه می‌کند.',
      'شناسه عددی دستگاه و پایشگر برای ساخت سرویس از لیست دستگاه‌ها و لیست پایشگرهای ترافیک وب‌سرویس گرفته می‌شود؛ هر دو لیست فقط‌خواندنی‌اند، با دسترسی مشاهده سرویس‌ها کار می‌کنند و هیچ اطلاعات اتصال یا رازی برنمی‌گردانند. در POST /api/v1/services/ فیلد customer شناسه عددی داخلی مشتری است (شناسه‌ای که از GET /api/v1/customers/ یا از بررسی وجود مشتری می‌آید)، نه customer_code؛ شناسه customer_code در آدرس‌ها، فیلترها، بررسی وجود و نمودارها به کار می‌رود. فیلد customer اختیاری است و می‌تواند null باشد، ولی device و monitor الزامی‌اند و شناسه عددی آن‌ها از GET /api/v1/devices/ و GET /api/v1/monitors/ گرفته می‌شود. پایشگر در مدل داده به دستگاه وصل نیست: فیلد device_name آن فقط برچسب نام منبع NfSen است و پایشگر برای هر سرویس جدا و مستقل از دستگاه انتخاب می‌شود، پس پایشگری را انتخاب کنید که device_name آن با نام منبع NfSen روتر یکی باشد.',
      'تمدید دو نتیجه دارد: اگر ends_at هنوز در آینده باشد و سرویس مسدودی پایان دوره نداشته باشد، نتیجه pending است (فقط ثبت می‌شود، سر ends_at اعمال می‌شود و موعد دوره جاری تغییر نمی‌کند) و اگر ends_at خالی یا گذشته باشد یا سرویس مسدودی پایان دوره داشته باشد، نتیجه applied است (اول جمع‌آوری، بعد ریست همان لحظه، رفع مسدودی پایان دوره و ماندن مسدودی دستی). در تمدید pending فیلد next_ends_at الزامی است و باید بعد از next_starts_at باشد؛ در تمدید applied فیلد next_ends_at اختیاری است. شرط تمدید دقیقاً همین است: تمدید اگر و فقط اگر اعمال‌شده (applied) است که ends_at خالی باشد یا ends_at <= now باشد یا expiry_blocked=true باشد؛ در غیر این صورت، یعنی وقتی ends_at در آینده است و expiry_blocked درست نیست، تمدید در انتظار (pending) است و تمدیدِ در انتظار سر ends_at اعمال می‌شود.',
      'در افزودن ترافیک، gb می‌تواند عدد اعشاری باشد، ولی bytes فقط عدد صحیح مثبت است؛ مقدار اعشاری bytes با خطای traffic_amount_invalid رد می‌شود. اگر gb و bytes هر دو با هم فرستاده شوند، برای فرستادن هر دو هیچ خطایی برگردانده نمی‌شود: gb برنده است و bytes به‌طور کامل نادیده گرفته می‌شود و هرگز اعتبارسنجی نمی‌شود، حتی اگر bytes اعشاری یا به هر شکل دیگری نامعتبر باشد.',
      'در داده نمودار، پارامترهای service و customer (مقدار customer همان customer_code است) با هم و به‌صورت AND ترکیب می‌شوند و هیچ‌کدام بر دیگری اولویت ندارد؛ شناسه ناشناخته سرویس یا مشتری نمودار خالی برمی‌گرداند. با kind=monitor برای هر پایشگر یک سری روزانه جدا برگردانده می‌شود که نام آن همان device_name پایشگر است و با فیلترهای service و customer به‌صورت AND ترکیب می‌شود؛ kind=total یک سری روزانه واحد (مجموع همه سرویس‌های فیلترشده در هر روز) و kind=daily به‌صورت روزانه است.',
      'مقدار مصرف هر سرویس در وب‌سرویس با متد مصرف سرویس و دسترسی مشاهده سرویس‌ها گرفته می‌شود (حجم دوره، ترافیک اضافه، مجموع، مصرف‌شده و باقی‌مانده بر حسب بایت و GiB و درصد مصرف) و داده نموداری همان سرویس با متد نمودار و شناسه سرویس و دسترسی مشاهده داده نمودارها؛ هر دو دسترسی در فرم نقش وب‌سرویس قابل انتخاب‌اند. متد GET /api/v1/services/{service_code}/usage/ فقط دسترسی services.read را لازم دارد؛ دسترسی charts.read فقط برای GET /api/v1/charts/ است و برای مصرف لازم نیست.',
      'مستندات وب‌سرویس کامل است با نمونه کد به زبان‌های مختلف، دانلود PDF فارسی و انگلیسی و دانلود فایل Postman.',
    ],
    linesEn: [
      'Key management shows the key name (English), the copyable web-service key, forever or expiry status, the web-service role and last use. Adding takes a key name, a role and an optional expiry date (empty means forever); the key itself is generated by the system.',
      'Web-service roles define permissions: read, create and edit customers and services, add traffic, manually limit, block, unlimit, unblock and end services, and read charts and purchases. Editing and deleting a role confirm by role name.',
      'The public web-service token is always a Bearer token sent in the Authorization header: Authorization: Bearer <token>. Never send the token in the URL or write it to logs.',
      'FlowDS is autods-api: the same system and the same API. The base address is the panel domain plus /api/v1/ (for example https://autods.mirrorservice.ir/api/v1/), and clients such as the WHMCS module must keep the API base address as a settings field, never hard-coded.',
      'The public web service supports read-only device and traffic monitor lists, creating, editing and listing customers and services (with reset period and service start and end), adding traffic in GiB to a service (every call is a new purchase), manual limit, block, unlimit and unblock, renewing and ending a service, chart data, and purchases per service and customer. Manual reset is panel-only and has no web-service method.',
      'The customer list is fetched through the web service with search and pagination, and to check whether a customer exists you call the customer-exists method with exactly one of the customer code, email or phone; the response is only whether the customer exists and, when present, the numeric id, customer code and full name, and the email and phone are never returned. Both methods use the read-customers permission. When a customer is created, the phone is stored exactly as given, with no normalization on save; the exists check normalizes both the stored and the queried phone (Persian and Arabic digits become Latin digits and spaces are removed) and then compares them exactly.',
      'The numeric device and monitor ids needed to create a service come from the web-service device list and traffic monitor list; both lists are read-only, use the read-services permission, and return no connection details or secrets. In POST /api/v1/services/, customer is the numeric internal customer id (the id from GET /api/v1/customers/ or from the exists check), never the customer_code; customer_code is used in URLs, filters, the exists check and charts. The customer field is optional and may be null, while device and monitor are required numeric ids from GET /api/v1/devices/ and GET /api/v1/monitors/. A monitor is not linked to a device in the data model: its device_name is only the NfSen source name label, and the monitor is selected separately for each service, independently of the device, so pick the monitor whose device_name matches the router NfSen source name.',
      'Renewal has two outcomes: pending when ends_at is still in the future and the service is not expiry-blocked (only registered, applied at ends_at, current due moment unchanged), and applied when ends_at is empty or already passed or the service is expiry-blocked (collect first, reset immediately, expiry block lifted, manual block stays). A pending renewal requires next_ends_at after next_starts_at; for an applied renewal, next_ends_at is optional. The renewal condition is exact: a renewal is applied if and only if ends_at is empty, or ends_at <= now, or expiry_blocked=true; otherwise, when ends_at is in the future and expiry_blocked is not true, the renewal is pending, and the pending renewal is applied at ends_at.',
      'In add-traffic, gb may be a decimal number, but bytes must be a positive integer only; a decimal bytes value is rejected with traffic_amount_invalid. If both gb and bytes are sent together, no error is returned for sending both: gb wins and bytes is ignored entirely and is never validated, even if bytes is decimal or otherwise invalid.',
      'In chart data, the service and customer parameters (customer is the customer_code) combine with AND and neither has priority over the other; an unknown service or customer code returns empty chart data. With kind=monitor there is one per-day series per monitor, named by its device_name, and it combines with AND with the service and customer filters; kind=total is a single per-day series summed over all filtered services and kind=daily is per-day.',
      'One service usage is fetched through the web service with the service-usage method under the read-services permission (period quota, extra traffic, total, used and remaining in bytes and GiB, plus percent used), and the same service chart data with the charts method, the service code and the read-chart-data permission; both permissions are selectable in the web-service role form. GET /api/v1/services/{service_code}/usage/ requires only the services.read permission; charts.read is only for GET /api/v1/charts/ and is not required for usage.',
      'The web-service documentation is complete with code samples in many languages, Persian and English PDF downloads, and a Postman file download.',
    ],
  },
  {
    id: 'logs', icon: 'logs', mock: 'device',
    titleFa: 'تاریخچه‌ها', titleEn: 'Histories',
    linesFa: [
      'شش تاریخچه وجود دارد: لاگ‌های کلی سیستم، لاگ‌های ترمینال دستگاه‌ها، لاگ‌های وب‌سرویس، لاگ‌های کارهای ادمین‌ها، لاگ ارسال ایمیل و لاگ ارسال پیامک. در لاگ ایمیل و پیامک، گیرنده، نتیجه ارسال و علت خطا ثبت می‌شود؛ متن پیام و کد تأیید هرگز در لاگ ذخیره نمی‌شود.',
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
      'لیست پرسنل: نام کاربری، نام و نام خانوادگی، ایمیل، شماره همراه، نقش‌های دسترسی و وضعیت. افزودن دستی با دکمه و پاپ‌آپ (با نام، نام خانوادگی، عکس کاربری و رمز عبور)، ویرایش در پاپ‌آپ و حذف با تأیید نام کاربری.',
      'نقش‌های دسترسی پرسنل ریز و دقیق تعریف می‌شوند؛ افزودن و ویرایش با پاپ‌آپ، جستجو و فیلتر و حذف با تأیید نام دسترسی.',
      'هر پرسنل پروفایل و رمز عبور خود و تأیید دو مرحله‌ای را از صفحه پروفایل مدیریت می‌کند.',
    ],
    linesEn: [
      'Staff list: username, full name, email, phone, access roles and status. Manual adding via button and popup (with first name, last name, profile photo and password), editing in a popup, and deletion confirmed by username.',
      'Staff access roles are defined fine-grained; add and edit via popup, with search, filters, and deletion confirmed by role name.',
      'Each staff member manages their own profile, password and two-factor authentication from the Profile page.',
    ],
  },
  {
    id: 'settings', icon: 'settings', mock: 'settings',
    titleFa: 'تنظیمات', titleEn: 'Settings',
    linesFa: [
      'تنظیمات کاشی‌های پاپ‌آپی دارد: عمومی (نام پنل و زبان)، کپچا، پیامک، اتصال‌ها (ورود با گوگل و تلگرام)، تم، نشست (مدت نشست پرسنل به ساعت)، زبان‌ها (ویرایش ترجمه‌ها) و امنیت (ترمینال دستگاه‌ها).',
      'کپچای گوگل (کلید سایت و کلید محرمانه) و کپچای سفارشی از تنظیمات روشن و خاموش می‌شوند و هر دو می‌توانند هم‌زمان روشن باشند؛ در کپچای سفارشی رقم‌های فارسی هم قبول است و کلیدهای محرمانه فقط نوشتنی‌اند و دوباره نمایش داده نمی‌شوند. ارائه‌دهنده پیامک ملی پیامک یا IPPanel است و قالب پیامک با متغیرهای %servername% و %percentage% و %clientname% نوشته می‌شود.',
      'پنل 8 زبان دارد: فارسی، انگلیسی، چینی، ژاپنی، کره‌ای، عربی، روسی و فرانسوی و ترجمه هر متن از بخش زبان‌ها ویرایش می‌شود. تم پنل از میان 40 تم با حالت روشن، تیره یا خودکار انتخاب می‌شود و منوی کناری جمع‌شونده است.',
    ],
    linesEn: [
      'Settings has popup tiles: General (panel name and language), Captcha, SMS, Connections (Google and Telegram sign-in), Theme, Session (staff session duration in hours), Languages (edit translations) and Security (device terminal).',
      'Google captcha (site key and secret key) and the custom captcha are toggled in Settings and both can be on at the same time; Persian digits are also accepted in the custom captcha, and secret keys are write-only and are never shown again. The SMS provider is Melipayamak or IPPanel, and the SMS template uses the %servername%, %percentage% and %clientname% variables.',
      'The panel has 8 languages: Persian, English, Chinese, Japanese, Korean, Arabic, Russian and French, and every text translation can be edited under Languages. The panel theme is chosen from 40 themes with light, dark or auto mode, and the side menu is collapsible.',
    ],
  },
  {
    id: 'faq', icon: 'help', mock: 'none',
    titleFa: 'نکته‌های مهم', titleEn: 'Important notes',
    linesFa: [
      'حذف‌ها همیشه با وارد کردن دوباره نام یا شناسه تأیید می‌شوند تا حذف اشتباهی رخ ندهد.',
      'حجم ترافیک در وب‌سرویس بر حسب GiB است و هر فراخوانی افزودن ترافیک بدون کلید یکتایی یک خرید جدید ثبت می‌کند؛ با فرستادن idempotency_key ثابت، تکرار همان درخواست خرید قبلی را با وضعیت 200 برمی‌گرداند و چیزی اضافه نمی‌کند تا درخواست تایم‌اوت‌خورده را بتوان امن دوباره فرستاد و استفاده از همان کلید برای سرویس یا مقدار دیگر خطای 409 idempotency_conflict می‌دهد. محاسبه و ذخیره داخلی با بایت خام و بدون گرد کردن انجام می‌شود.',
      'اگر تست اتصال دستگاه یا پایشگر ناموفق بود، خطا همان‌جا نمایش داده می‌شود و ورودی مقصر مشخص است؛ اطلاعات را اصلاح و دوباره تلاش کنید.',
      'توکن وب‌سرویس و رمزهای دستگاه و پایشگر را مثل رمز عبور نگه دارید؛ آن‌ها در لاگ‌ها ثبت نمی‌شوند.',
    ],
    linesEn: [
      'Deletions always require retyping the name or code, so nothing is deleted by mistake.',
      'Traffic volume in the web service is in GiB, and every add-traffic call without an idempotency key records a new purchase; sending a stable idempotency_key makes a repeated request return the original purchase with status 200 and add nothing, so a timed-out request can be retried safely, and reusing the key for a different service or amount returns 409 idempotency_conflict. Internal calculation and storage use exact raw bytes with no rounding.',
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
        {{ i18n.t('سامانه مدیریت ترافیک و سرویس‌های شبکه؛ دستگاه‌ها و شل‌های روتر، پایشگرهای NfSen، مشتریان و سرویس‌ها با دوره و تمدید و ریست دستی، اعلان‌های ترافیک و وب‌سرویس عمومی با توکن Bearer، همه در یک پنل 8 زبانه با 40 تم.',
                   'A network traffic and service management system: router devices and shells, NfSen monitors, customers and services with periods, renewal and manual reset, traffic alerts, and a public web service with Bearer tokens — all in one 8-language panel with 40 themes.') }}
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
    { icon: 'customers', titleFa: 'مشتریان و سرویس‌ها', titleEn: 'Customers and services', descFa: 'مدیریت مشتری و سرویس، دوره ریست و تمدید، ریست دستی، خرید ترافیک و گزارش‌های اداری فارسی و انگلیسی.', descEn: 'Customer and service management, reset periods and renewal, manual reset, traffic purchases and formal Persian and English reports.' },
    { icon: 'alerts', titleFa: 'اعلان‌های ترافیک', titleEn: 'Traffic alerts', descFa: 'محدودسازی یا مسدودسازی خودکار و ایمیل و پیامک بر اساس درصد مصرف.', descEn: 'Automatic limiting or blocking plus email and SMS by usage percent.' },
    { icon: 'api-keys', titleFa: 'وب‌سرویس عمومی', titleEn: 'Public web service', descFa: 'API کامل با توکن Bearer، نقش‌های دسترسی، مستندات و فایل Postman.', descEn: 'A complete API with Bearer tokens, access roles, documentation and a Postman file.' },
    { icon: 'logs', titleFa: 'تاریخچه‌ها', titleEn: 'Histories', descFa: 'لاگ سیستم، ترمینال، وب‌سرویس، کارهای ادمین‌ها، ارسال ایمیل و ارسال پیامک با جستجو و فیلتر.', descEn: 'System, terminal, web-service, admin, email-send and SMS-send logs with search and filters.' },
    { icon: 'staff-roles', titleFa: 'پرسنل و دسترسی‌ها', titleEn: 'Staff and permissions', descFa: 'نقش‌های ریز و دقیق، تأیید دو مرحله‌ای و ورود با گوگل، تلگرام و شماره همراه.', descEn: 'Fine-grained roles, two-factor authentication, and Google, Telegram and phone sign-in.' },
    { icon: 'palette', titleFa: '40 تم و 8 زبان', titleEn: '40 themes and 8 languages', descFa: 'ظاهر کاملاً ریسپانسیو با منوی جمع‌شونده و حالت روشن، تیره و خودکار.', descEn: 'A fully responsive look with a collapsible menu and light, dark and auto modes.' },
  ];
}
