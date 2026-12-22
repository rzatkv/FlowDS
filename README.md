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

نصب‌کننده خودش همه وابستگی‌ها را چک و نصب می‌کند: Python 3.12+، Node.js 24، MySQL 9، Redis، Nginx، git و ابزارهای بیلد؛ منطقه زمانی سرور را Asia/Tehran می‌کند و همگام‌سازی NTP را فعال می‌کند. خروجی ترمینال نصب‌کننده فقط انگلیسی و به‌صورت مرحله‌های تیک‌خورنده است و خروجی بسته‌ها (apt/dnf/npm/pip و…) در فایل لاگ `/var/log/flowds-install.log` می‌رود، نه در ترمینال. در پایان، آدرس پنل و نام کاربری و رمز ادمین اولیه (فقط همان یک بار) نمایش داده می‌شود.
راهنمای کامل قدم‌به‌قدم: [INSTALL.fa.md](INSTALL.fa.md)

به‌روزرسانی / تعمیر (دیتابیس، تنظیمات و فایل‌های آپلودی حفظ می‌شوند؛ همیشه تازه‌ترین نصب‌کننده را بگیرید):

```bash
curl -fsSL https://raw.githubusercontent.com/rzatkv/FlowDS/main/installation/install.sh -o /tmp/flowds-install.sh && sudo bash /tmp/flowds-install.sh --repair
```

## امکانات | Features

- **داشبورد** مثل LMP: چهار کارت آماری گرادیانی در یک ردیف (سرویس‌های فعال، مشتریان، دستگاه‌ها، پایشگرهای ترافیک) و ویجت‌های قابل جابه‌جایی و بزرگ/کوچک‌کردن با ماوس و شخصی‌سازی (نمایش/پنهان‌کردن هر ویجت)؛ تقویم شمسی با مناسبت‌ها و صفحه رویدادها (رویداد، تعطیلات و مبدل تاریخ شمسی/میلادی/قمری) کنار زنگوله.
- **دستگاه‌ها**: افزودن/ویرایش/حذف (با تأیید نام) دستگاه سیسکو، تست اتصال SSH در پاپ‌آپ، خواندن خودکار مدل/هاست‌نیم/نسخه سیستم‌عامل از `show version`.
  - **عملیات‌ها**: ایجاد اولیه، مسدودسازی، محدودسازی، رفع مسدودی، رفع محدودی و شل جمع‌آوری سرویس — هر کدام با شل انتخابی از دراپ‌داون؛ شل جمع‌آوری هنگام پایان‌یافته کردن سرویس اجرا می‌شود.
  - **شل‌ها**: نام و متن انگلیسی، چندخطی، فقط دستورات زیر اینترفیس؛ دستور پرریسک (reload، shutdown، ip route و…) زنده قرمز و ذخیره‌اش ممنوع؛ اجرا خط‌به‌خط و توقف روی اولین خطا؛ متغیرهای `%interface_name%`، `%interface_mode%`، `%ipaddress%` (از آی‌پی دوم `secondary`)، `%shape%`، `%description%`، `%vlanid%`، `%customername%` (نام مشتری).
  - **تاریخچه اجرا** با خروجی کامل ترمینال هر اجرا و **ترمینال دستگاه** تحت وب با جلوگیری از دستورات پرریسک و لاگ همه دستورها.
- **پایشگر ترافیک**: سرورهای NfSen از طریق [nfsen-traffic-api](https://github.com/rzatkv/nfsen-traffic-api)، زمان جمع‌آوری قابل تنظیم (دقیقه) و دقیقاً با همان بازه، تست اتصال هنگام ذخیره با مشخص‌کردن ورودی اشتباه، دکمه جمع‌آوری اجباری با نتیجه و تعداد سرویس‌های به‌روزشده، آخرین تست و آخرین جمع‌آوری در جدول. پایشگر در مدل هیچ پیوندی به دستگاه ندارد و `device_name` فقط برچسب نام منبع NfSen است؛ پایشگر برای هر سرویس همیشه جدا و مستقل از دستگاه انتخاب می‌شود و باید پایشگری انتخاب شود که منبع NfSen آن، یعنی `device_name`، با روتر موردنظر یکی باشد.
- **گزارش خرید ترافیک**، کارت‌های بیشترین/کمترین مصرف‌کننده و بیشترین خریدار، نمودارهای زیبا در حد گرافانا با انتخاب بازه و نوع گراف.
- **مدیریت اعلان‌های ترافیک**: درصد مصرف ← محدودسازی/مسدودسازی روی دستگاه یا بدون عملیات دستگاه + ایمیل با قالب + پیامک.
- **قالب‌های ایمیل** با ویرایشگر HTML و متغیرهای `%servername%`، `%percentage%`، `%clientname%` (برای قالب پیامک هم).
- **مدیریت مشتریان**: مشتریان، کنترل مشتریان (گزارش Excel/TXT/PDF فارسی و انگلیسی)، نمودار ترافیک مشتری.
- **مدیریت سرویس‌ها**: سرویس‌ها با همه فیلدهای لازم (اجرای عملیات ایجاد اولیه هنگام ساخت)، مشتری، شروع و پایان سرویس با تقویم پنل و ساعت، اضافه‌کردن ترافیک، کنترل سرویس‌ها (گزارش‌ها)، نمودار ترافیک سرویس. مصرف در دو خط برچسب‌دار مصرف‌شده/باقی‌مانده دیده می‌شود.
  - **دوره ریست ترافیک** از دراپ‌داون: دوره ماهانه شمسی (ریست یکم ماه شمسی)، دوره پرداخت مشتری (شروع و پایان الزامی؛ ریست دقیقاً سر ساعت پایان سرویس، با جمع‌آوری همان لحظه از پایشگر پیش از ریست) و بدون ریست. فقط در دوره پرداخت مشتری شروع و پایان الزامی‌اند؛ در دوره ماهانه شمسی و بدون ریست، تاریخ پایان می‌تواند خالی باشد و آن‌وقت مسدودی خودکار پایان دوره وجود ندارد، ولی اگر تاریخ پایان در هر یک از سه حالت پر شده باشد و تا پایان سرویس تمدیدی ثبت نشده باشد، سیستم خودش سرویس را مسدود می‌کند.
  - **تمدید**: شروع و پایان دوره بعد ثبت می‌شود و تمدیدِ از پیش ثبت‌شده موعد ریست/مسدودی دوره جاری را عقب نمی‌اندازد و جلوی آن را نمی‌گیرد؛ سر پایان سرویس ترافیک دوره پرداخت ریست و دوره جدید اعمال می‌شود. پاسخ تمدید `pending` فقط وقتی است که `ends_at` جاری در آینده باشد و سرویس به‌خاطر پایان دوره مسدود نشده باشد (`expiry_blocked` نباشد): آن‌وقت فقط دوره بعدی ثبت می‌شود، سر `ends_at` اعمال می‌شود، موعد ریست و مسدودی دوره جاری تغییر نمی‌کند و `next_ends_at` الزامی و باید بعد از شروع دوره بعدی باشد. پاسخ `applied` وقتی است که `ends_at` خالی باشد یا گذشته باشد یا سرویس `expiry_blocked` باشد: آن‌وقت تمدید همان لحظه با جمع‌آوری اول از NfSen، ریست ترافیک و رفع مسدودی پایان دوره اعمال می‌شود، روزهای مسدودی در مصرف دوره جدید حساب نمی‌شود، مسدودی دستی خودکار برنمی‌گردد و `next_ends_at` اختیاری است. شرط تمدید دقیقاً همین است: تمدید اگر و فقط اگر اعمال‌شده (applied) است که ends_at خالی باشد یا ends_at <= now باشد یا expiry_blocked=true باشد؛ در غیر این صورت، یعنی وقتی ends_at در آینده است و expiry_blocked درست نیست، تمدید در انتظار (pending) است و تمدیدِ در انتظار سر ends_at اعمال می‌شود.
  - **ریست دستی** در عملیات هر ردیف با پاپ‌آپ تأیید: اول همان لحظه از پایشگر جمع‌آوری، بعد مصرف صفر، ترافیک اضافه خریداری‌شده پاک و محدودیت برداشته می‌شود؛ تاریخ‌ها و تمدید ثبت‌شده دست نمی‌خورند و اگر پایشگر جواب ندهد ریست انجام نمی‌شود و خطای `collect_failed` می‌آید.
  - **وضعیت‌ها**: فعال، محدود شده، مسدود شده، غیرفعال، پایان‌یافته و پاک‌شده. پایان‌یافته فقط دستی یا با وب‌سرویس است و شل جمع‌آوری سرویس را اجرا می‌کند؛ موفقیت یعنی پاک‌شده و خطا یعنی ماندن در پایان‌یافته برای تلاش دوباره. پاک‌شده‌ها در لیست پیش‌فرض نیستند و با فیلتر وضعیت دیده می‌شوند. برای سرویس مسدود/پایان‌یافته/پاک‌شده ترافیک جمع‌آوری نمی‌شود؛ سرویس محدود جمع‌آوری می‌شود.
- **مدیریت وب‌سرویس**: کلیدها (جاودانه/دارای تاریخ انقضای اختیاری، با آخرین استفاده)، نقش‌ها و دسترسی‌ها، مستندات کامل با نمونه کد به زبان‌های مختلف + PDF فارسی/انگلیسی + فایل Postman. وب‌سرویس عمومی علاوه بر لیست فقط‌خواندنی دستگاه‌ها (`GET /api/v1/devices/`) و پایشگرهای ترافیک (`GET /api/v1/monitors/`) (شناسه عددی `device` و `monitor` برای ساخت سرویس از همین دو لیست گرفته می‌شود)، مشتری/سرویس و افزودن ترافیک بر حسب GiB، محدودسازی/مسدودسازی/رفع محدودی/رفع مسدودی دستی، تمدید و پایان‌یافته کردن سرویس را هم دارد.
- **تاریخچه‌ها**: لاگ کلی سیستم، لاگ ترمینال دستگاه‌ها، لاگ وب‌سرویس، لاگ کارهای ادمین‌ها.
- **مدیریت پرسنل**: پرسنل و نقش‌های دسترسی ریز و دقیق.
- ورود پرسنل با نام کاربری/رمز، شماره همراه، گوگل و تلگرام؛ تأیید دو مرحله‌ای؛ بازیابی رمز با کد ایمیل/پیامک؛ کپچای گوگل و سفارشی در تنظیمات (هر دو می‌توانند هم‌زمان روشن باشند و کپچای سفارشی رقم فارسی هم قبول می‌کند)؛ کاشی‌های تنظیمات: عمومی، کپچا، پیامک، اتصال‌ها، تم، نشست، زبان‌ها و امنیت؛ پیامک ملی پیامک و IPPanel؛ هشت زبان فارسی/انگلیسی/چینی/ژاپنی/کره‌ای/عربی/روسی/فرانسوی با ترجمه دقیق و ویرایش ترجمه، تاریخ‌های شمسی و تقویم شمسی با رویدادها، تنظیم سشن پرسنل، عکس کاربری و نام و نام خانوادگی ادمین‌ها؛ راهنمای استفاده تصویری و درباره ما.
- ظاهر پنل و لاگین مثل LMP با همان ۴۰ تم و دارک/لایت/اتوماتیک و لوگوی FlowDS، منوی کناری جمع‌شونده، کاملاً ریسپانسیو، Ajax و PWA.

## معماری | Architecture

| بخش | فناوری |
|---|---|
| بک‌اند | Python + Django (آخرین نسخه)، Gunicorn روی `127.0.0.1:8001` |
| دیتابیس | MySQL 9 یا بالاتر |
| کش و صف | Redis (کش + Celery broker) |
| کارهای پس‌زمینه | Celery worker + beat با صف و اولویت جدا (scheduler بالاترین اولویت، collect پایین‌تر) |
| فرانت‌اند | Angular (آخرین نسخه) + Tailwind + ngx-echarts/Apache ECharts + Angular Material + GridStack + CodeMirror + Lucide + xterm.js، PWA |
| وب‌سرور | Nginx (فرانت استاتیک + پروکسی `/api/`)؛ اطلاعات سرور/سیستم‌عامل مخفی |

مسیرها روی سرور: کد `/opt/flowds/app`، خروجی فرانت `/opt/flowds/www`، تنظیمات و رازها `/etc/flowds/flowds.env`، فایل‌های آپلودی `/var/lib/flowds/media`، لاگ‌ها با `journalctl -u flowds-web`.

## وب‌سرویس عمومی | Public API

FlowDS همان autods-api است: همان سیستم و همان وب‌سرویس. آدرس پایه، دامنه پنل به‌علاوه `/api/v1/` است (مثلاً https://autods.mirrorservice.ir/api/v1/) و استفاده‌کننده‌های وب‌سرویس، مثل ماژول WHMCS، باید آدرس پایه وب‌سرویس را به‌صورت یک فیلد در تنظیمات نگه دارند، نه به‌صورت ثابت در کد.

FlowDS is autods-api: the same system and the same API. The base address is the panel domain plus /api/v1/ (for example https://autods.mirrorservice.ir/api/v1/), and clients such as the WHMCS module must keep the API base address as a settings field, never hard-coded.

احراز هویت وب‌سرویس عمومی با **Bearer Token** است:

```http
Authorization: Bearer <token>
```

توکن‌ها از داخل پنل (مدیریت وب‌سرویس ← مدیریت کلیدها) ساخته می‌شوند و هر کلید یک نقش با دسترسی‌های مشخص دارد. وب‌سرویس عمومی لیست فقط‌خواندنی دستگاه‌ها (`GET /api/v1/devices/`) و پایشگرهای ترافیک (`GET /api/v1/monitors/`) را با دسترسی `services.read` و فقط با فیلدهای امن می‌دهد تا شناسه عددی `device` و `monitor` برای ساخت سرویس از آن‌ها گرفته شود؛ وجود مشتری را با `GET /api/v1/customers/exists/` و دسترسی `customers.read` بررسی می‌کند (دقیقاً یکی از `customer_code` یا `email` یا `phone`، با تطبیق دقیق؛ پاسخ فقط `exists` و در صورت وجود `id` و `customer_code` و `full_name` است و ایمیل، شماره همراه و نام شرکت برگردانده نمی‌شود)، مشتری و سرویس (با دوره ریست و شروع/پایان) را ایجاد/ویرایش/لیست می‌کند، ترافیک بر حسب GiB اضافه می‌کند (هر فراخوانی یک خرید جدید)، سرویس را دستی محدود/مسدود/رفع محدودی/رفع مسدودی، تمدید و پایان‌یافته می‌کند و داده نمودار و خریدها را می‌دهد. مقدار مصرف هر سرویس با `GET /api/v1/services/{service_code}/usage/` و دسترسی `services.read` و داده نموداری آن با `GET /api/v1/charts/?service={service_code}` و دسترسی `charts.read` گرفته می‌شود. متد GET /api/v1/services/{service_code}/usage/ فقط دسترسی services.read را لازم دارد؛ دسترسی charts.read فقط برای GET /api/v1/charts/ است و برای مصرف لازم نیست. وب‌سرویس عمومی در مجموع 19 متد دارد. مستندات کامل داخل خود پنل است (مستندات وب‌سرویس) و دانلود PDF فارسی/انگلیسی و فایل Postman هم همان‌جا هست. دسترسی‌های قابل انتخاب برای نقش وب‌سرویس در پنل همان هشت دسترسی لازم متدهای عمومی است و محدودسازی، مسدودسازی، رفع محدودی، رفع مسدودی و پایان‌یافته کردن سرویس با دسترسی `services.control` انجام می‌شود؛ `traffic.read` دسترسی قدیمی و بلااستفاده است، هیچ متدی آن را لازم ندارد و برای نقش‌های جدید در پنل قابل انتخاب نیست، ولی نقش‌ها و کلیدهای موجودی که آن را دارند همچنان معتبر و قابل ویرایش‌اند.

نکته‌های دقیق وب‌سرویس عمومی:

- در ساخت سرویس (`POST /api/v1/services/`)، `device` و `monitor` هر دو الزامی و شناسه عددی‌اند و از لیست دستگاه‌ها و پایشگرها گرفته می‌شوند؛ `customer` اختیاری است و می‌تواند `null` باشد و اگر فرستاده شود باید شناسه عددی داخلی مشتری، یعنی `id` از لیست مشتریان یا پاسخ بررسی وجود مشتری، باشد، نه `customer_code`. مقدار `customer_code` در آدرس‌ها، فیلترها، بررسی وجود مشتری و نمودارها به کار می‌رود.
- پایشگر در مدل هیچ پیوندی به دستگاه ندارد و `device_name` فقط برچسب نام منبع NfSen است؛ پایشگر برای هر سرویس همیشه جدا و مستقل از دستگاه انتخاب می‌شود و باید پایشگری انتخاب شود که منبع NfSen آن، یعنی `device_name`، با روتر موردنظر یکی باشد.
- ساخت مشتری شماره همراه را دقیقاً همان‌طور که داده شده ذخیره می‌کند و هنگام ذخیره یکسان‌سازی نمی‌کند؛ بررسی وجود مشتری هر دو مقدار ذخیره‌شده و فرستاده‌شده را با تبدیل رقم‌های فارسی و عربی به لاتین و حذف فاصله‌ها یکسان و بعد دقیق مقایسه می‌کند.
- در اضافه کردن ترافیک، `gb` می‌تواند اعشاری باشد، `bytes` باید عدد صحیح مثبت باشد و `bytes` اعشاری با خطای `traffic_amount_invalid` رد می‌شود. اگر gb و bytes هر دو با هم فرستاده شوند، برای فرستادن هر دو هیچ خطایی برگردانده نمی‌شود: gb برنده است و bytes به‌طور کامل نادیده گرفته می‌شود و هرگز اعتبارسنجی نمی‌شود، حتی اگر bytes اعشاری یا به هر شکل دیگری نامعتبر باشد.
- در نمودارها و خریدها، اگر `service` و `customer` هر دو فرستاده شوند هر دو فیلتر با منطق AND ترکیب می‌شوند و هیچ‌کدام اولویت ندارد و شناسه سرویس یا مشتری ناشناخته نتیجه خالی می‌دهد. با kind=monitor برای هر پایشگر یک سری تجمعی جدا برگردانده می‌شود که نام آن همان device_name پایشگر است و با فیلترهای service و customer به‌صورت AND ترکیب می‌شود؛ kind=total یک سری تجمعی واحد و kind=daily به‌صورت روزانه است.

Public API notes in English: on `POST /api/v1/services/`, `device` and `monitor` are both required numeric ids from the device and monitor lists, while `customer` is optional and may be `null`; when sent, `customer` must be the numeric internal customer id (the `id` from `GET /api/v1/customers/` or the exists response), not `customer_code`, which is used in URLs, filters, the exists check and charts. A monitor has no link to a device in the model — `device_name` is only its NfSen source-name label — so the monitor is always selected separately per service, independently of the device; pick the monitor whose NfSen source (`device_name`) matches the router. Renewal returns `pending` only when the current `ends_at` is in the future and the service is not expiry-blocked (next period registered only, applied at `ends_at`, due reset/block unchanged, `next_ends_at` required after the next start), and `applied` when `ends_at` is empty, already passed, or the service is expiry-blocked (immediate: collect first, traffic reset, expiry unblock, manual block stays, `next_ends_at` optional). Customer creation stores `phone` exactly as given with no normalization on save; the exists check normalizes both stored and queried values (Persian/Arabic digits to Latin, spaces removed) before the exact comparison. In add-traffic, `gb` may be decimal, `bytes` must be a positive integer and decimal `bytes` are rejected (`traffic_amount_invalid`). Add-traffic is retry-safe with a stable `idempotency_key` (body or `Idempotency-Key` header): the same key with the same service and amount returns the original purchase with status 200 and adds nothing, reusing it for a different service or amount returns 409 `idempotency_conflict`, and an invalid key returns 400 `idempotency_key_invalid`; without a key every call records a new purchase. If both gb and bytes are sent together, no error is returned for sending both: gb wins and bytes is ignored entirely and is never validated, even if bytes is decimal or otherwise invalid. The renewal condition is exact: a renewal is applied if and only if ends_at is empty, or ends_at <= now, or expiry_blocked=true; otherwise, when ends_at is in the future and expiry_blocked is not true, the renewal is pending, and the pending renewal is applied at ends_at. GET /api/v1/services/{service_code}/usage/ requires only the services.read permission; charts.read is only for GET /api/v1/charts/ and is not required for usage. In charts and purchases, `service` and `customer` filters combine with AND, neither takes priority, and an unknown code returns an empty result. With kind=monitor there is one cumulative series per monitor, named by its device_name, and it combines with AND with the service and customer filters; kind=total is a single cumulative series and kind=daily is per-day.

## متغیرهای محیطی | Environment variables

همه در `/etc/flowds/flowds.env` (دسترسی 0640) نگه داشته می‌شوند؛ نصب‌کننده آن‌ها را می‌سازد، به‌جز مقادیر SMTP که برای ایمیل دستی گذاشته می‌شوند:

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
| `FLOWDS_TIME_ZONE` | منطقه زمانی پنل و دیتابیس (`Asia/Tehran`) |
| `FLOWDS_DOMAIN` | دامنه پنل (اگر با `--domain` نصب شده باشد) |
| `FLOWDS_EMAIL_HOST` / `FLOWDS_EMAIL_PORT` / `FLOWDS_EMAIL_USER` / `FLOWDS_EMAIL_PASSWORD` / `FLOWDS_EMAIL_FROM` | SMTP برای ایمیل (بازیابی رمز و اعلان‌ها) |

## امنیت | Security

- امنیت اولویت اول است: رازها فقط روی سرور و در فایل 0640 می‌مانند و چاپ نمی‌شوند؛ رمز SSH دستگاه‌ها، کلید NfSen و اعتبار پیامک/کپچا در دیتابیس رمزنگاری‌شده‌اند.
- Gunicorn فقط روی localhost و با `--no-server-header`؛ Nginx با `server_tokens off` و هدرهای امنیتی؛ نام/نسخه وب‌سرور و سیستم‌عامل نمایش داده نمی‌شود.
- Redis فقط localhost با رمز؛ MySQL کاربر جدا فقط برای دیتابیس FlowDS.
- سرویس‌ها با کاربر سیستمی بدون لاگین `flowds` و سخت‌گیری systemd اجرا می‌شوند.
- توکن وب‌سرویس عمومی Bearer است و هر کلید نقش و دسترسی محدود خودش را دارد؛ کلید قابل انقضاست.
