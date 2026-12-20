# FlowDS

سامانه مدیریت ترافیک متصل به **NfSen Traffic API** — مدیریت دستگاه‌های سیسکو و شل‌ها، پایش مصرف ترافیک سرویس‌ها، مشتریان، اعلان‌های ترافیک و وب‌سرویس عمومی.
Traffic management system connected to the **NfSen Traffic API** — Cisco device & shell management, service traffic monitoring, customers, traffic alerts and a public web-service API.

## دمو | Demo

**https://rzatkv.github.io/FlowDS/** — نسخه نمایشی با داده نمونه؛ نام کاربری و رمز عبور از پیش وارد شده‌اند، فقط «ورود» را بزنید.
Live demo with seeded sample data; username and password are prefilled — just press Sign in.

## نصب سریع | Quick install

روی یک سرور تازه Debian/Ubuntu یا خانواده RHEL (AlmaLinux/Rocky/CentOS)، با root:

```bash
curl -fsSL https://raw.githubusercontent.com/rzatkv/FlowDS/main/installation/install.sh | sudo bash
```

با دامنه و گواهی رایگان Let's Encrypt:

```bash
curl -fsSL https://raw.githubusercontent.com/rzatkv/FlowDS/main/installation/install.sh | sudo bash -s -- --domain flowds.example.com --email admin@example.com --ssl
```

نصب‌کننده خودش همه وابستگی‌ها را چک و نصب می‌کند: Python 3.12+، Node.js 24، MySQL 9، Redis، Nginx، git و ابزارهای بیلد. در پایان، آدرس پنل و رمز ادمین اولیه (فقط همان یک بار) نمایش داده می‌شود.
راهنمای کامل قدم‌به‌قدم: [INSTALL.fa.md](INSTALL.fa.md)

به‌روزرسانی / تعمیر (دیتابیس، تنظیمات و فایل‌های آپلودی حفظ می‌شوند):

```bash
sudo bash /opt/flowds/app/installation/install.sh --repair
```

## امکانات | Features

- **داشبورد** مثل LMP: چهار کارت آماری گرادیانی در یک ردیف و ویجت‌های ویجت‌های قابل جابه‌جایی و بزرگ/کوچک‌کردن با ماوس و شخصی‌سازی، کارت‌ها و نمودارهای لازم.
- **دستگاه‌ها**: افزودن/ویرایش/حذف (با تأیید نام) دستگاه سیسکو، تست اتصال SSH در پاپ‌آپ، خواندن خودکار مدل/هاست‌نیم/نسخه سیستم‌عامل از `show version`.
  - **عملیات‌ها**: ایجاد اولیه، مسدودسازی، محدودسازی، رفع مسدودی، رفع محدودی — هر کدام با شل انتخابی از دراپ‌داون.
  - **شل‌ها**: نام و متن انگلیسی، چندخطی، فقط دستورات زیر اینترفیس؛ دستور پرریسک (reload، shutdown، ip route و…) زنده قرمز و ذخیره‌اش ممنوع؛ اجرا خط‌به‌خط و توقف روی اولین خطا؛ متغیرهای `%interface_name%`، `%interface_mode%`، `%ipaddress%` (از آی‌پی دوم `secondary`)، `%shape%`، `%description%`، `%vlanid%`.
  - **تاریخچه اجرا** با خروجی کامل ترمینال هر اجرا و **ترمینال دستگاه** تحت وب با جلوگیری از دستورات پرریسک و لاگ همه دستورها.
- **پایشگر ترافیک**: سرورهای NfSen از طریق [nfsen-traffic-api](https://github.com/rzatkv/nfsen-traffic-api)، زمان جمع‌آوری قابل تنظیم (دقیقه)، تست اتصال هنگام ذخیره با مشخص‌کردن ورودی اشتباه.
- **گزارش خرید ترافیک**، کارت‌های بیشترین/کمترین مصرف‌کننده و بیشترین خریدار، نمودارهای زیبا در حد گرافانا با انتخاب بازه و نوع گراف.
- **مدیریت اعلان‌های ترافیک**: درصد مصرف ← محدودسازی/مسدودسازی روی دستگاه + ایمیل با قالب + پیامک.
- **قالب‌های ایمیل** با ویرایشگر HTML و متغیرهای `%servername%`، `%percentage%`، `%clientname%` (برای قالب پیامک هم).
- **مدیریت مشتریان**: مشتریان، کنترل مشتریان (گزارش Excel/TXT/PDF فارسی و انگلیسی)، نمودار ترافیک مشتری.
- **مدیریت سرویس‌ها**: سرویس‌ها با همه فیلدهای لازم (اجرای عملیات ایجاد اولیه هنگام ساخت)، اضافه‌کردن ترافیک، کنترل سرویس‌ها (گزارش‌ها)، نمودار ترافیک سرویس.
- **مدیریت وب‌سرویس**: کلیدها (جاودانه/دارای انقضا)، نقش‌ها و دسترسی‌ها، مستندات کامل با نمونه کد به زبان‌های مختلف + PDF فارسی/انگلیسی + فایل Postman.
- **تاریخچه‌ها**: لاگ کلی سیستم، لاگ ترمینال دستگاه‌ها، لاگ وب‌سرویس، لاگ کارهای ادمین‌ها.
- **مدیریت پرسنل**: پرسنل و نقش‌های دسترسی ریز و دقیق.
- ورود پرسنل با نام کاربری/رمز، شماره همراه، گوگل و تلگرام؛ تأیید دو مرحله‌ای؛ بازیابی رمز با کد ایمیل/پیامک؛ کپچای گوگل و سفارشی در تنظیمات؛ پیامک ملی پیامک و IPPanel؛ هشت زبان فارسی/انگلیسی/چینی/ژاپنی/کره‌ای/عربی/روسی/فرانسوی با ترجمه دقیق و ویرایش ترجمه، تاریخ‌های شمسی و تقویم شمسی با رویدادها، تنظیم سشن پرسنل، عکس کاربری و نام و نام خانوادگی ادمین‌ها؛ راهنمای استفاده تصویری و درباره ما.
- ظاهر پنل و لاگین مثل LMP با همان ۴۰ تم و دارک/لایت/اتوماتیک و لوگوی FlowDS، منوی کناری جمع‌شونده، کاملاً ریسپانسیو، Ajax و PWA.

## معماری | Architecture

| بخش | فناوری |
|---|---|
| بک‌اند | Python + Django (آخرین نسخه)، Gunicorn روی `127.0.0.1:8001` |
| دیتابیس | MySQL 9 یا بالاتر |
| کش و صف | Redis (کش + Celery broker) |
| کارهای پس‌زمینه | Celery worker + beat با صف و اولویت جدا (scheduler بالاترین اولویت، collect پایین‌تر) |
| فرانت‌اند | Angular (آخرین نسخه) + Tailwind + ngx-echarts/Apache ECharts + Angular Material + GridStack + CodeMirror + Lucide + Three.js + xterm.js، PWA |
| وب‌سرور | Nginx (فرانت استاتیک + پروکسی `/api/`)؛ اطلاعات سرور/سیستم‌عامل مخفی |

مسیرها روی سرور: کد `/opt/flowds/app`، خروجی فرانت `/opt/flowds/www`، تنظیمات و رازها `/etc/flowds/flowds.env`، فایل‌های آپلودی `/var/lib/flowds/media`، لاگ‌ها با `journalctl -u flowds-web`.

## وب‌سرویس عمومی | Public API

احراز هویت وب‌سرویس عمومی با **Bearer Token** است:

```http
Authorization: Bearer <token>
```

توکن‌ها از داخل پنل (مدیریت وب‌سرویس ← مدیریت کلیدها) ساخته می‌شوند و هر کلید یک نقش با دسترسی‌های مشخص دارد. مستندات کامل داخل خود پنل است (مستندات وب‌سرویس) و دانلود PDF فارسی/انگلیسی و فایل Postman هم همان‌جا هست.

## متغیرهای محیطی | Environment variables

همه در `/etc/flowds/flowds.env` (دسترسی 0640) نگه داشته می‌شوند و نصب‌کننده آن‌ها را می‌سازد:

| متغیر | توضیح |
|---|---|
| `FLOWDS_SECRET_KEY` | کلید محرمانه Django (تولید خودکار) |
| `FLOWDS_DEBUG` | در تولید همیشه `0` |
| `FLOWDS_ALLOWED_HOSTS` | دامنه‌ها با کاما |
| `FLOWDS_DB_NAME` / `FLOWDS_DB_USER` / `FLOWDS_DB_PASSWORD` / `FLOWDS_DB_HOST` / `FLOWDS_DB_PORT` | اتصال MySQL |
| `FLOWDS_REDIS_URL` | Redis برای کش |
| `FLOWDS_CELERY_BROKER_URL` / `FLOWDS_CELERY_RESULT_BACKEND` | Redis برای Celery |
| `FLOWDS_STATIC_ROOT` / `FLOWDS_MEDIA_ROOT` | مسیر فایل‌های استاتیک و آپلودی |
| `FLOWDS_COOKIE_SECURE` / `FLOWDS_HSTS_SECONDS` | با فعال‌شدن SSL خودکار تنظیم می‌شوند |
| `FLOWDS_EMAIL_HOST` / `FLOWDS_EMAIL_PORT` / `FLOWDS_EMAIL_USER` / `FLOWDS_EMAIL_PASSWORD` / `FLOWDS_EMAIL_FROM` | SMTP برای ایمیل (بازیابی رمز و اعلان‌ها) |

## امنیت | Security

- امنیت اولویت اول است: رازها فقط روی سرور و در فایل 0640 می‌مانند و چاپ نمی‌شوند؛ رمز SSH دستگاه‌ها، کلید NfSen و اعتبار پیامک/کپچا در دیتابیس رمزنگاری‌شده‌اند.
- Gunicorn فقط روی localhost و با `--no-server-header`؛ Nginx با `server_tokens off` و هدرهای امنیتی؛ نام/نسخه وب‌سرور و سیستم‌عامل نمایش داده نمی‌شود.
- Redis فقط localhost با رمز؛ MySQL کاربر جدا فقط برای دیتابیس FlowDS.
- سرویس‌ها با کاربر سیستمی بدون لاگین `flowds` و سخت‌گیری systemd اجرا می‌شوند.
- توکن وب‌سرویس عمومی Bearer است و هر کلید نقش و دسترسی محدود خودش را دارد؛ کلید قابل انقضاست.
