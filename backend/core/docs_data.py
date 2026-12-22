"""Structured public web-service documentation + Postman collection.

Content mirrors the live code (views_public.py, serializers.py,
periods.py): service periods (starts_at/ends_at, reset_mode, renewal),
ended/deleted lifecycle, collect-first resets and the exact error
codes the API returns. Persian text is fully Persian and English text
fully English; only field names, codes, units and brand names stay in
Latin script in both.
"""

_SERVICE_RESPONSE = {
    "id": 1, "service_code": "S100", "server_name": "srv-100",
    "ip_addresses": "192.168.1.1/24", "interface_type": "Port-channel",
    "interface_name": "2.1351", "bandwidth_mbps": 100,
    "bandwidth_display": "100m", "monthly_traffic_bytes": 1099511627776,
    "monthly_traffic_gb": 1024, "extra_traffic_bytes": 0, "used_bytes": 0,
    "used_gb": 0, "total_bytes": 1099511627776,
    "remaining_bytes": 1099511627776, "remaining_gb": 1024,
    "monthly_display": {"value": 1, "unit": "TiB"},
    "used_display": {"value": 0, "unit": "B"},
    "remaining_display": {"value": 1, "unit": "TiB"},
    "percent_used": 0, "traffic_calc": "both", "device": 1, "monitor": 1,
    "customer": 1, "reset_monthly": False, "reset_mode": "billing",
    "starts_at": "2026-12-22T10:00:00+03:30",
    "ends_at": "2027-01-21T10:00:00+03:30",
    "next_starts_at": None, "next_ends_at": None,
    "expiry_blocked": False, "status": "active",
    "period_start": "2026-12-22",
    "created_at": "2026-12-22T10:00:00+03:30",
    "updated_at": "2026-12-22T10:00:00+03:30",
}

ENDPOINTS = [
    {"method": "GET", "path": "/api/v1/devices/", "permission": "services.read",
     "title_fa": "لیست دستگاه‌ها", "title_en": "List devices",
     "desc_fa": "لیست دستگاه‌ها به‌صورت فقط‌خواندنی و صفحه‌بندی‌شده (page و page_size؛ پیش‌فرض 20 و حداکثر 200 در هر صفحه) و پارامتر search روی نام، مدل و نام میزبان جستجو می‌کند. شناسه عددی دستگاه برای فیلد device در افزودن سرویس از همین لیست گرفته می‌شود. هر ردیف فقط id و name و model و hostname و os_version دارد؛ آی‌پی، پورت و نام کاربری SSH و رمز دستگاه هرگز در وب‌سرویس عمومی برگردانده نمی‌شود. دسترسی لازم services.read است.",
     "desc_en": "Lists devices read-only and paginated (page and page_size; 20 per page by default, 200 at most); the search parameter matches the name, model and hostname. The numeric device id for the device field of create-service comes from this list. Every row carries only id, name, model, hostname and os_version; the device IP, SSH port and username and the device password are never returned by the public web service. The required permission is services.read.",
     "request": None,
     "response": {"count": 1, "next": None, "previous": None,
                  "results": [{"id": 1, "name": "core1", "model": "CISCO7606",
                               "hostname": "Router1",
                               "os_version": "IOS 15.2(4)S7"}]}},
    {"method": "GET", "path": "/api/v1/monitors/", "permission": "services.read",
     "title_fa": "لیست پایشگرهای ترافیک", "title_en": "List traffic monitors",
     "desc_fa": "لیست پایشگرهای ترافیک به‌صورت فقط‌خواندنی و صفحه‌بندی‌شده (page و page_size؛ پیش‌فرض 20 و حداکثر 200 در هر صفحه) و پارامتر search روی نام دستگاه پایشگر جستجو می‌کند. شناسه عددی پایشگر برای فیلد monitor در افزودن سرویس از همین لیست گرفته می‌شود. پایشگر در مدل هیچ پیوندی به دستگاه ندارد و device_name فقط برچسب نام منبع NfSen است؛ پایشگر برای هر سرویس همیشه جدا و مستقل از دستگاه انتخاب می‌شود، پس پایشگری را انتخاب کنید که منبع NfSen آن، یعنی device_name، با روتر موردنظر یکی باشد. هر ردیف فقط id و device_name و collect_interval_minutes و last_test_ok و last_collected_at دارد؛ آی‌پی و دامنه سرور NfSen و کلید وب‌سرویس آن هرگز در وب‌سرویس عمومی برگردانده نمی‌شود. دسترسی لازم services.read است.",
     "desc_en": "Lists traffic monitors read-only and paginated (page and page_size; 20 per page by default, 200 at most); the search parameter matches the monitor device name. The numeric monitor id for the monitor field of create-service comes from this list. A monitor has no link to a device in the model and device_name is only the label of its NfSen source name; the monitor is always selected separately for each service, independently of the device, so pick the monitor whose NfSen source, that is its device_name, matches the router in question. Every row carries only id, device_name, collect_interval_minutes, last_test_ok and last_collected_at; the NfSen server IP and domain and its web-service key are never returned by the public web service. The required permission is services.read.",
     "request": None,
     "response": {"count": 1, "next": None, "previous": None,
                  "results": [{"id": 1, "device_name": "Cisco7606",
                               "collect_interval_minutes": 5,
                               "last_test_ok": True,
                               "last_collected_at": "2026-12-22T10:00:00+03:30"}]}},
    {"method": "POST", "path": "/api/v1/customers/", "permission": "customers.write",
     "title_fa": "افزودن مشتری", "title_en": "Create customer",
     "desc_fa": "یک مشتری جدید از راه دور ایجاد می‌کند. شناسه مشتری (customer_code) توسط شما تعیین می‌شود، باید یکتا باشد و بعداً قابل تغییر نیست. نام و نام خانوادگی همیشه به انگلیسی ذخیره می‌شود؛ نام فارسی خودکار به انگلیسی برگردانده می‌شود. نام شرکت، ایمیل و شماره همراه اختیاری‌اند. شماره همراه دقیقاً همان‌طور که فرستاده می‌شود ذخیره می‌شود و هنگام ساخت مشتری هیچ یکسان‌سازی روی آن انجام نمی‌شود. شناسه عددی داخلی مشتری که در پاسخ با نام id برمی‌گردد همان مقداری است که در ساخت سرویس در فیلد customer فرستاده می‌شود، نه customer_code؛ customer_code در آدرس‌ها، فیلترها، بررسی وجود مشتری و نمودارها به کار می‌رود.",
     "desc_en": "Creates a new customer remotely. The customer code (customer_code) is chosen by you, must be unique and cannot be changed later. The full name is always stored in English; a Persian name is transliterated automatically. Company name, email and phone are optional. The phone is stored exactly as given, with no normalization when the customer is created. The numeric internal customer id returned as id is the value sent in the customer field when creating a service, not customer_code; customer_code is used in URLs, filters, the customer-existence check and charts.",
     "request": {"customer_code": "C100", "full_name": "Ali Rezaei", "company_name": "",
                 "email": "ali@example.com", "phone": "09120000000"},
     "response": {"id": 1, "customer_code": "C100", "full_name": "Ali Rezaei",
                  "company_name": "", "email": "ali@example.com",
                  "phone": "09120000000",
                  "created_at": "2026-12-22T10:00:00+03:30",
                  "updated_at": "2026-12-22T10:00:00+03:30"}},
    {"method": "GET", "path": "/api/v1/customers/", "permission": "customers.read",
     "title_fa": "لیست مشتریان", "title_en": "List customers",
     "desc_fa": "لیست مشتریان، تازه‌ترین‌ها اول. پارامتر search روی نام و شناسه مشتری جستجو می‌کند و page و page_size صفحه‌بندی را مشخص می‌کنند (پیش‌فرض 20 و حداکثر 200 در هر صفحه). شناسه عددی داخلی هر مشتری در فیلد id همان مقداری است که در ساخت سرویس در customer فرستاده می‌شود، نه customer_code؛ customer_code برای آدرس‌ها، فیلترها، بررسی وجود مشتری و نمودارها است.",
     "desc_en": "Lists customers, newest first. The search parameter matches the name and the customer code; page and page_size control pagination (20 per page by default, 200 at most). Each customer's numeric internal id in the id field is the value sent as customer when creating a service, not customer_code; customer_code is for URLs, filters, the customer-existence check and charts.",
     "request": None,
     "response": {"count": 1, "next": None, "previous": None, "results": []}},
    {"method": "GET", "path": "/api/v1/customers/exists/?customer_code=C100",
     "permission": "customers.read",
     "title_fa": "بررسی وجود مشتری", "title_en": "Check whether a customer exists",
     "desc_fa": "وجود مشتری در سیستم را بررسی می‌کند. دقیقاً یکی از سه پارامتر customer_code (شناسه مشتری)، email (ایمیل) یا phone (شماره همراه) باید در آدرس فرستاده شود؛ فرستادن هیچ‌کدام، بیشتر از یکی یا مقدار خالی خطای customer_lookup_invalid با کد 400 می‌دهد. تطبیق دقیق است: شناسه مشتری عیناً، ایمیل بدون حساسیت به بزرگی و کوچکی حروف و بدون فاصله‌های ابتدا و انتها و شماره همراه بعد از تبدیل رقم‌های فارسی و عربی به رقم‌های لاتین و حذف فاصله‌ها در هر دو طرف مقایسه می‌شود. ساخت مشتری شماره همراه را دقیقاً همان‌طور که داده شده ذخیره می‌کند و هنگام ذخیره هیچ یکسان‌سازی انجام نمی‌شود؛ فقط همین بررسی وجود مشتری است که هر دو مقدار ذخیره‌شده و فرستاده‌شده را پیش از مقایسه دقیق یکسان می‌کند: رقم‌های فارسی و عربی به رقم‌های لاتین تبدیل و فاصله‌ها حذف می‌شوند. شناسه عددی id در پاسخ همان مقداری است که در ساخت سرویس در customer فرستاده می‌شود، نه customer_code. اگر مشتری باشد پاسخ exists برابر true و customer فقط با id و customer_code و full_name برمی‌گردد و ایمیل، شماره همراه و نام شرکت هرگز برگردانده نمی‌شود؛ اگر نباشد exists برابر false و customer برابر null است و خطای 404 داده نمی‌شود. دسترسی لازم customers.read است.",
     "desc_en": "Checks whether a customer exists in the system. Exactly one of the three query parameters customer_code, email or phone must be sent; sending none of them, more than one, or an empty value returns a 400 customer_lookup_invalid error. Matching is exact: the customer code as-is, the email case-insensitively with surrounding spaces stripped, and the phone after Persian and Arabic digits are converted to Latin digits and spaces are removed on both sides. Customer creation stores the phone exactly as given and does no normalization on save; only this existence check normalizes both the stored value and the queried value before the exact comparison: Persian and Arabic digits become Latin digits and spaces are removed. The numeric id in the response is the value sent as customer when creating a service, not customer_code. When the customer exists the response has exists true and a customer object with only id, customer_code and full_name; email, phone and company name are never returned. When the customer does not exist, exists is false and customer is null, with no 404 error. The required permission is customers.read.",
     "request": None,
     "response": {"exists": True,
                  "customer": {"id": 1, "customer_code": "C100",
                               "full_name": "Ali Rezaei"}}},
    {"method": "PATCH", "path": "/api/v1/customers/{customer_code}/", "permission": "customers.write",
     "title_fa": "ویرایش مشتری", "title_en": "Update customer",
     "desc_fa": "اطلاعات مشتری را با شناسه مشتری ویرایش می‌کند. فقط فیلدهای ارسالی تغییر می‌کنند و خود شناسه مشتری قابل تغییر نیست.",
     "desc_en": "Edits a customer by customer code. Only the fields you send are changed, and the customer code itself cannot be changed.",
     "request": {"email": "new@example.com"},
     "response": {"id": 1, "customer_code": "C100", "full_name": "Ali Rezaei",
                  "email": "new@example.com"}},
    {"method": "POST", "path": "/api/v1/services/", "permission": "services.write",
     "title_fa": "افزودن سرویس", "title_en": "Create service",
     "desc_fa": "سرویس جدید ایجاد می‌کند و عملیات ایجاد اولیه روی دستگاه اجرا می‌شود؛ اگر آن عملیات خطا بدهد سرویس ساخته نمی‌شود و پاسخ خطای initial_operation_failed با جزئیات اجرا برمی‌گردد. نام سرور اختصاصی حتماً انگلیسی است و شناسه سرویس (service_code) یکتا و تغییرناپذیر است. interface_type یکی از Port-channel و vlan و Ethernet و traffic_calc یکی از download و upload و both است. حجم ترافیک دوره با monthly_traffic_gb بر حسب GiB یا monthly_traffic_bytes بر حسب بایت داده می‌شود و device و monitor هر دو الزامی‌اند و شناسه عددی دستگاه و پایشگرند که از لیست دستگاه‌ها (GET /api/v1/devices/) و لیست پایشگرهای ترافیک (GET /api/v1/monitors/) گرفته می‌شوند. پایشگر در مدل هیچ پیوندی به دستگاه ندارد و device_name فقط برچسب نام منبع NfSen است؛ پایشگر برای هر سرویس همیشه جدا و مستقل از دستگاه انتخاب می‌شود، پس پایشگری را انتخاب کنید که منبع NfSen آن، یعنی device_name، با روتر موردنظر یکی باشد. customer اختیاری است و می‌تواند null باشد؛ اگر فرستاده شود باید شناسه عددی داخلی مشتری باشد، یعنی همان id در لیست مشتریان (GET /api/v1/customers/) یا پاسخ بررسی وجود مشتری، نه customer_code. customer_code در آدرس‌ها، فیلترها، بررسی وجود مشتری و نمودارها به کار می‌رود، نه در فیلد customer ساخت سرویس. reset_mode یکی از jalali_monthly (ریست در روز اول ماه شمسی)، billing (ریست دقیقاً سر ends_at دوره پرداخت مشتری، با هر طول دوره‌ای) یا none (بدون ریست خودکار) است؛ فقط در billing هر دو تاریخ starts_at و ends_at الزامی‌اند و پایان باید بعد از شروع باشد؛ در jalali_monthly و none هر دو تاریخ اختیاری‌اند و ends_at می‌تواند خالی باشد و در این صورت مسدودی خودکار پایان دوره وجود ندارد. اگر ends_at در هر یک از سه حالت پر شده باشد، سر ends_at و بدون تمدید ثبت‌شده سرویس خودکار مسدود می‌شود. پاسخ، سرویس کامل به همراه initial_execution است.",
     "desc_en": "Creates a new service and runs the initial operation on the device; if that operation fails the service is not created and the response is an initial_operation_failed error with the execution detail. The dedicated server name must be English and the service code (service_code) is unique and immutable. interface_type is Port-channel, vlan or Ethernet, and traffic_calc is download, upload or both. The period traffic quota is given as monthly_traffic_gb in GiB or monthly_traffic_bytes in bytes; device and monitor are both required and are the numeric device and monitor ids taken from the device list (GET /api/v1/devices/) and the traffic monitor list (GET /api/v1/monitors/). A monitor has no link to a device in the model and device_name is only the label of its NfSen source name; the monitor is always selected separately for each service, independently of the device, so pick the monitor whose NfSen source, that is its device_name, matches the router in question. customer is optional and may be null; when sent it must be the numeric internal customer id, that is the id from the customer list (GET /api/v1/customers/) or from the customer-existence response, not customer_code. customer_code is used in URLs, filters, the customer-existence check and charts, not in the customer field of create-service. reset_mode is jalali_monthly (reset on the 1st of the Jalali month), billing (reset exactly at the billing period ends_at, whatever the period length) or none (never auto-reset); only billing requires both starts_at and ends_at, with the end after the start; in jalali_monthly and none both dates are optional and ends_at may be empty, and an empty ends_at means no automatic expiry block. If ends_at is set in any of the three modes, the service is blocked automatically at ends_at when no renewal is registered. The response is the full service plus initial_execution.",
     "request": {"service_code": "S100", "server_name": "srv-100", "ip_addresses": "192.168.1.1/24",
                 "interface_type": "Port-channel", "interface_name": "2.1351", "bandwidth_mbps": 100,
                 "monthly_traffic_gb": 1024, "traffic_calc": "both",
                 "device": 1, "monitor": 1, "customer": 1, "reset_mode": "billing",
                 "starts_at": "2026-12-22T10:00:00+03:30", "ends_at": "2027-01-21T10:00:00+03:30"},
     "response": {**_SERVICE_RESPONSE,
                  "initial_execution": {"id": 1, "operation": "initial",
                                        "status": "success"}}},
    {"method": "GET", "path": "/api/v1/services/", "permission": "services.read",
     "title_fa": "لیست سرویس‌ها", "title_en": "List services",
     "desc_fa": "لیست سرویس‌ها، تازه‌ترین‌ها اول، با صفحه‌بندی page و page_size (پیش‌فرض 20 و حداکثر 200). فیلتر customer مقدار customer_code است، نه شناسه عددی داخلی مشتری، و فیلتر status یکی از وضعیت‌هاست: active (فعال)، limited (محدود شده)، blocked (مسدود شده)، inactive (غیرفعال)، ended (پایان‌یافته) و deleted (پاک‌شده). سرویس‌های پاک‌شده در لیست پیش‌فرض نیستند و فقط با status=deleted دیده می‌شوند. هر سرویس مصرف و باقی‌مانده را جدا دارد: used_bytes و used_display برای مصرف و remaining_bytes و remaining_display برای باقی‌مانده، به همراه percent_used و تاریخ‌های دوره و تمدید بعدی.",
     "desc_en": "Lists services, newest first, with page and page_size pagination (20 by default, 200 at most). The customer filter takes the customer_code, not the numeric internal customer id, and the status filter takes one of active, limited, blocked, inactive, ended or deleted. Deleted services are excluded from the default list and are reachable only with status=deleted. Every service carries used and remaining traffic separately (used_bytes and used_display, remaining_bytes and remaining_display) plus percent_used, the period dates and the pending next period.",
     "request": None,
     "response": {"count": 1, "next": None, "previous": None,
                  "results": [_SERVICE_RESPONSE]}},
    {"method": "PATCH", "path": "/api/v1/services/{service_code}/", "permission": "services.write",
     "title_fa": "ویرایش سرویس", "title_en": "Update service",
     "desc_fa": "سرویس را با شناسه سرویس ویرایش می‌کند و فقط فیلدهای ارسالی تغییر می‌کنند. ویرایش ends_at دوره جاری، موعد ریست و مسدودی را جابه‌جا می‌کند. فیلدهای status و next_starts_at و next_ends_at و expiry_blocked و used_bytes و extra_traffic_bytes فقط‌خواندنی‌اند؛ وضعیت فقط با متدهای کنترل و پایان‌یافته کردن عوض می‌شود و دوره بعدی فقط با متد تمدید ثبت می‌شود. در حالت billing هر دو تاریخ شروع و پایان لازم‌اند.",
     "desc_en": "Edits a service by service code; only the fields you send are changed. Editing the current ends_at moves the due reset and block moment. The status, next_starts_at, next_ends_at, expiry_blocked, used_bytes and extra_traffic_bytes fields are read-only: status changes only through the control and end methods, and the next period is registered only through the renew method. Billing mode requires both the start and end dates.",
     "request": {"bandwidth_mbps": 200, "ends_at": "2027-01-25T10:00:00+03:30"},
     "response": {**_SERVICE_RESPONSE, "bandwidth_mbps": 200,
                  "bandwidth_display": "200m",
                  "ends_at": "2027-01-25T10:00:00+03:30"}},
    {"method": "GET", "path": "/api/v1/services/{service_code}/usage/",
     "permission": "services.read",
     "title_fa": "مصرف سرویس", "title_en": "Service usage",
     "desc_fa": "مقدار مصرف یک سرویس را به‌صورت متمرکز برمی‌گرداند: وضعیت و نوع محاسبه ترافیک، حجم دوره و ترافیک اضافه خریداری‌شده و مجموع و مصرف‌شده و باقی‌مانده (هر کدام بر حسب بایت و GiB و نمایش واحددار، با واحد دودویی و بدون گرد کردن)، درصد مصرف، حالت ریست و تاریخ‌های دوره و آخرین جمع‌آوری پایشگر. دسترسی لازم services.read است. شناسه ناشناخته خطای 404 می‌دهد و سرویس پاک‌شده هم آخرین مصرفش را برمی‌گرداند. داده نموداری همین سرویس با متد نمودار و پارامتر service برابر شناسه سرویس گرفته می‌شود و دسترسی charts.read می‌خواهد. متد GET /api/v1/services/{service_code}/usage/ فقط دسترسی services.read را لازم دارد؛ دسترسی charts.read فقط برای GET /api/v1/charts/ است و برای مصرف لازم نیست.",
     "desc_en": "Returns one service usage as a focused object: status and traffic calculation type, period quota, purchased extra traffic, total, used and remaining (each in bytes, GiB and unit display, binary units with no rounding), percent used, reset mode, period dates and the monitor last collection time. The required permission is services.read. An unknown service code returns 404, and a deleted service still returns its last usage. Chart data for this service comes from the charts method with the service parameter set to the service code and requires the charts.read permission. GET /api/v1/services/{service_code}/usage/ requires only the services.read permission; charts.read is only for GET /api/v1/charts/ and is not required for usage.",
     "request": None,
     "response": {"service_code": "S100", "status": "active", "traffic_calc": "both",
                  "monthly_traffic_bytes": 1099511627776, "monthly_traffic_gb": 1024,
                  "monthly_display": {"value": 1, "unit": "TiB"},
                  "extra_traffic_bytes": 0, "extra_traffic_gb": 0,
                  "extra_display": {"value": 0, "unit": "B"},
                  "total_bytes": 1099511627776, "total_gb": 1024,
                  "total_display": {"value": 1, "unit": "TiB"},
                  "used_bytes": 0, "used_gb": 0,
                  "used_display": {"value": 0, "unit": "B"},
                  "remaining_bytes": 1099511627776, "remaining_gb": 1024,
                  "remaining_display": {"value": 1, "unit": "TiB"},
                  "percent_used": 0, "reset_mode": "billing",
                  "starts_at": "2026-12-22T10:00:00+03:30",
                  "ends_at": "2027-01-21T10:00:00+03:30",
                  "period_start": None, "monitor_last_collected_at": None,
                  "updated_at": "2026-12-22T10:00:00+03:30"}},
    {"method": "POST", "path": "/api/v1/services/{service_code}/add-traffic/",
     "permission": "services.add_traffic",
     "title_fa": "اضافه کردن ترافیک (خرید جدید)", "title_en": "Add traffic (new purchase)",
     "desc_fa": "ترافیک به سرویس اضافه می‌شود و هر فراخوانی بدون کلید یکتایی یک خرید جدید ثبت می‌کند. مقدار با gb بر حسب GiB داده می‌شود و gb می‌تواند عدد اعشاری مثبت باشد، یا با bytes بر حسب بایت داده می‌شود و bytes باید عدد صحیح مثبت باشد و bytes اعشاری رد می‌شود و خطای traffic_amount_invalid می‌دهد. اگر gb و bytes هر دو با هم فرستاده شوند، برای فرستادن هر دو هیچ خطایی برگردانده نمی‌شود: gb برنده است و bytes به‌طور کامل نادیده گرفته می‌شود و هرگز اعتبارسنجی نمی‌شود، حتی اگر bytes اعشاری یا به هر شکل دیگری نامعتبر باشد. note اختیاری است؛ هر مقدار نامعتبر دیگر هم خطای traffic_amount_invalid می‌دهد. سرویس مسدود، پایان‌یافته و پاک‌شده ترافیک نمی‌گیرد و خطای service_blocked برمی‌گردد. سرویس محدود بعد از اضافه شدن، اگر ترافیک در دسترس باشد، با شل رفع محدودی همان دستگاه فعال می‌شود. برای تلاش مجدد امن می‌توان idempotency_key ثابت فرستاد (یا هدر Idempotency-Key)؛ تکرار همان کلید با همان سرویس و مقدار، خرید قبلی را با وضعیت 200 برمی‌گرداند و چیزی اضافه نمی‌کند، پس درخواستی که تایم‌اوت خورده را می‌توان بدون خطر دوباره فرستاد. استفاده از همان کلید برای سرویس یا مقدار دیگر خطای 409 با کد idempotency_conflict می‌دهد و کلید نامعتبر خطای 400 با کد idempotency_key_invalid. بدون کلید، هر فراخوانی مثل قبل یک خرید جدید ثبت می‌کند.",
     "desc_en": "Adds traffic to the service; every call without an idempotency key records a new purchase. The amount is gb in GiB, and gb may be a positive decimal number, or bytes in raw bytes, and bytes must be a positive integer: decimal bytes are rejected with a traffic_amount_invalid error. If both gb and bytes are sent together, no error is returned for sending both: gb wins and bytes is ignored entirely and is never validated, even if bytes is decimal or otherwise invalid. note is optional; any other invalid amount also returns a traffic_amount_invalid error. A blocked, ended or deleted service receives no traffic and returns a service_blocked error. A limited service is reactivated with its device unlimit shell right after the add, when traffic is available. For a safe retry, send a stable idempotency_key (or the Idempotency-Key header); repeating the same key with the same service and amount returns the original purchase with status 200 and adds nothing, so a timed-out request can be retried safely. Reusing the key for a different service or amount returns 409 idempotency_conflict, and an invalid key returns 400 idempotency_key_invalid. Without a key, every call records a new purchase as before.",
     "request": {"gb": 100, "idempotency_key": "whmcs-addon-1480"},
     "response": {"id": 1, "service": 1, "service_code": "S100",
                  "server_name": "srv-100", "customer": 1,
                  "bytes": 107374182400, "gb": 100,
                  "display": {"value": 100, "unit": "GiB"}, "note": "",
                  "added_by": "api-key-name", "source": "api",
                  "idempotency_key": "whmcs-addon-1480",
                  "created_at": "2026-12-22T10:00:00+03:30",
                  "applied_at": "2026-12-22T10:00:00+03:30"}},
    {"method": "POST", "path": "/api/v1/services/{service_code}/limit/",
     "permission": "services.control",
     "title_fa": "محدودسازی دستی سرویس", "title_en": "Manually limit service",
     "desc_fa": "سرویس را دستی محدود می‌کند و شل محدودسازی همان دستگاه اجرا می‌شود. وضعیت فقط وقتی limited می‌شود که شل موفق باشد؛ اگر شل خطا بدهد وضعیت قبلی می‌ماند و execution_status برابر failed برمی‌گردد.",
     "desc_en": "Manually limits the service and runs that device's limit shell. The status becomes limited only when the shell succeeds; if the shell fails the previous status stays and execution_status is failed.",
     "request": {},
     "response": {"service_code": "S100", "status": "limited", "execution_status": "success"}},
    {"method": "POST", "path": "/api/v1/services/{service_code}/block/",
     "permission": "services.control",
     "title_fa": "مسدودسازی دستی سرویس", "title_en": "Manually block service",
     "desc_fa": "سرویس را دستی مسدود می‌کند و شل مسدودسازی همان دستگاه اجرا می‌شود. وضعیت فقط وقتی blocked می‌شود که شل موفق باشد. مسدودی دستی با تمدید یا ریست دستی خودکار رفع نمی‌شود، هرچند ریست ترافیک روی آن اعمال می‌شود؛ رفع آن فقط با متد رفع مسدودی است.",
     "desc_en": "Manually blocks the service and runs that device's block shell. The status becomes blocked only when the shell succeeds. A manual block is never lifted automatically by a renewal or a manual reset, although the traffic reset still applies to it; only the unblock method lifts it.",
     "request": {},
     "response": {"service_code": "S100", "status": "blocked", "execution_status": "success"}},
    {"method": "POST", "path": "/api/v1/services/{service_code}/unlimit/",
     "permission": "services.control",
     "title_fa": "رفع محدودی دستی سرویس", "title_en": "Manually unlimit service",
     "desc_fa": "رفع محدودی دستی با اجرای شل رفع محدودی همان دستگاه؛ فقط برای سرویس limited است. اگر سرویس از قبل active باشد execution_status برابر skipped برمی‌گردد، اگر وضعیت دیگری داشته باشد خطای validation_error و اگر ترافیک تمام شده باشد خطای traffic_exhausted می‌دهد.",
     "desc_en": "Manually unlimits with that device's unlimit shell; it applies only to a limited service. An already active service returns execution_status skipped, any other status returns a validation_error, and exhausted traffic returns a traffic_exhausted error.",
     "request": {},
     "response": {"service_code": "S100", "status": "active", "execution_status": "success"}},
    {"method": "POST", "path": "/api/v1/services/{service_code}/unblock/",
     "permission": "services.control",
     "title_fa": "رفع مسدودی دستی سرویس", "title_en": "Manually unblock service",
     "desc_fa": "رفع مسدودی دستی با اجرای شل رفع مسدودی همان دستگاه؛ فقط برای سرویس blocked است. اگر سرویس از قبل active باشد execution_status برابر skipped برمی‌گردد، اگر وضعیت دیگری داشته باشد خطای validation_error و اگر ترافیک تمام شده باشد خطای traffic_exhausted می‌دهد.",
     "desc_en": "Manually unblocks with that device's unblock shell; it applies only to a blocked service. An already active service returns execution_status skipped, any other status returns a validation_error, and exhausted traffic returns a traffic_exhausted error.",
     "request": {},
     "response": {"service_code": "S100", "status": "active", "execution_status": "success"}},
    {"method": "POST", "path": "/api/v1/services/{service_code}/renew/",
     "permission": "services.write", "title_fa": "تمدید سرویس", "title_en": "Renew service",
     "desc_fa": "دوره بعدی را با next_starts_at و next_ends_at ثبت می‌کند و پاسخ، سرویس کامل به همراه renewal است: pending فقط وقتی است که ends_at جاری در آینده باشد و سرویس به‌خاطر پایان دوره مسدود نشده باشد (expiry_blocked نباشد): در این حالت فقط دوره بعدی ثبت می‌شود، سر ends_at اعمال می‌شود و موعد ریست و مسدودی دوره جاری هیچ تغییری نمی‌کند. applied وقتی است که ends_at خالی باشد یا همین حالا گذشته باشد یا سرویس expiry_blocked باشد: در این حالت تمدید همان لحظه اعمال می‌شود. ثبت تمدید هرگز موعد ریست یا مسدودی دوره جاری را جابه‌جا یا خنثی نمی‌کند؛ سر ends_at در حالت billing ترافیک ریست و دوره جدید اعمال می‌شود و اگر تمدیدی ثبت نشده باشد سرویس خودکار مسدود می‌شود. next_starts_at اختیاری است و پیش‌فرض آن ends_at جاری است؛ در حالت pending مقدار next_ends_at الزامی است و باید بعد از شروع دوره بعدی باشد؛ در حالت applied مقدار next_ends_at اختیاری است و اگر فرستاده شود باید بعد از شروع دوره بعدی باشد. اگر دوره جاری تمام شده باشد، یا ends_at خالی باشد، یا سرویس به‌خاطر پایان دوره مسدود شده باشد، تمدید همان لحظه اعمال می‌شود: اول از NfSen جمع‌آوری می‌شود، بعد ترافیک ریست و سرویس رفع مسدودی می‌شود و دوره جدید از لحظه تمدید شروع می‌شود و روزهای مسدودی شمرده نمی‌شوند. مسدودی دستی با تمدید رفع نمی‌شود ولی ریست ترافیک اعمال می‌شود. برای سرویس ended و deleted خطای validation_error، برای تاریخ نامعتبر خطای invalid_date و اگر NfSen در لحظه تمدید فوری پاسخ ندهد خطای collect_failed با کد 502 برمی‌گردد و تمدید اعمال نمی‌شود. شرط تمدید دقیقاً همین است: تمدید اگر و فقط اگر اعمال‌شده (applied) است که ends_at خالی باشد یا ends_at <= now باشد یا expiry_blocked=true باشد؛ در غیر این صورت، یعنی وقتی ends_at در آینده است و expiry_blocked درست نیست، تمدید در انتظار (pending) است و تمدیدِ در انتظار سر ends_at اعمال می‌شود.",
     "desc_en": "Registers the next period with next_starts_at and next_ends_at; the response is the full service plus renewal: pending applies only when the current ends_at is in the future and the service is not expiry-blocked: the next period is then only registered, it is applied at ends_at, and the current due reset and block are unchanged. applied applies when ends_at is empty, or has already passed, or the service is expiry_blocked: the renewal then takes effect immediately. Registering a renewal never moves or prevents the current due reset or block; at ends_at billing traffic resets and the new period applies, and with no registered renewal the service is blocked automatically. next_starts_at is optional and defaults to the current ends_at; For a pending renewal next_ends_at is required and must be after the next period start; for an applied renewal next_ends_at is optional and, when sent, must be after the next period start. If the current period has already ended, ends_at is empty, or the service was expiry-blocked, the renewal applies immediately: traffic is collected from NfSen first, then reset, the service is unblocked, and the new period starts at the renewal moment with the blocked days not counted. A manual block is not lifted by a renewal, although the traffic reset still applies. An ended or deleted service returns a validation_error, an invalid date returns invalid_date, and if NfSen does not answer at the immediate-renewal moment the response is a 502 collect_failed error and the renewal is not applied. The renewal condition is exact: a renewal is applied if and only if ends_at is empty, or ends_at <= now, or expiry_blocked=true; otherwise, when ends_at is in the future and expiry_blocked is not true, the renewal is pending, and the pending renewal is applied at ends_at.",
     "request": {"next_starts_at": "2027-01-21T10:00:00+03:30", "next_ends_at": "2027-02-20T10:00:00+03:30"},
     "response": {**_SERVICE_RESPONSE,
                  "next_starts_at": "2027-01-21T10:00:00+03:30",
                  "next_ends_at": "2027-02-20T10:00:00+03:30",
                  "renewal": "pending"}},
    {"method": "PATCH", "path": "/api/v1/services/{service_code}/period/",
     "permission": "services.write", "title_fa": "اصلاح تاریخ پایان دوره سرویس", "title_en": "Update service period end date",
     "desc_fa": "تاریخ پایان دوره جاری (ends_at) را با فرستادن ends_at همان لحظه اصلاح می‌کند؛ این متد برای همگام‌سازی ویرایش تاریخ سررسید/پایان سرویس در WHMCS (nextduedate) با FlowDS است و برخلاف تمدید، موعد ریست و مسدودی دوره جاری را همان لحظه جابه‌جا می‌کند، حتی اگر تاریخ جدید گذشته باشد (در آن صورت مسدودی یا اعمال تمدید ثبت‌شده در بررسی بعدی سیستم انجام می‌شود). تمدید ثبت‌شده‌ای که پایانش قبل از یا برابر ends_at جدید باشد حذف می‌شود و تمدید دیرتر از آن سر جایش می‌ماند. اگر سرویس به‌خاطر پایان دوره مسدود شده باشد و ends_at جدید در آینده باشد، شل رفع مسدودی اجرا و سرویس فعال می‌شود، مگر ترافیک تمام شده باشد یا شل خطا بدهد. پاسخ سرویس کامل به همراه pending_renewal_cleared و unblocked است. برای سرویس ended و deleted خطای validation_error و برای تاریخ نامعتبر یا خالی خطای invalid_date برمی‌گردد. دسترسی لازم services.write است.",
     "desc_en": "Corrects the current period end date (ends_at) immediately by sending ends_at; this method syncs a WHMCS next due date edit (nextduedate) into FlowDS and, unlike renew, moves the current due reset and block moment right away, even into the past (the expiry block or a still-pending renewal then applies on the next system tick). A registered renewal ending at or before the new ends_at is cleared; a later renewal stays. If the service was expiry-blocked and the new ends_at is in the future, the unblock shell runs and the service reactivates, unless traffic is exhausted or the shell fails. The response is the full service plus pending_renewal_cleared and unblocked. An ended or deleted service returns validation_error and an invalid or empty date returns invalid_date. The required permission is services.write.",
     "request": {"ends_at": "2027-03-01T00:00:00+03:30"},
     "response": {**_SERVICE_RESPONSE,
                  "ends_at": "2027-03-01T00:00:00+03:30",
                  "pending_renewal_cleared": False, "unblocked": False}},
    {"method": "POST", "path": "/api/v1/services/{service_code}/end/",
     "permission": "services.control",
     "title_fa": "پایان‌یافته کردن سرویس", "title_en": "End service",
     "desc_fa": "سرویس را پایان‌یافته می‌کند و شل جمع‌آوری سرویس همان دستگاه اجرا می‌شود. وضعیت ended فقط دستی یا با همین متد ساخته می‌شود. در صورت موفقیت شل، وضعیت deleted می‌شود؛ در صورت خطا سرویس ended می‌ماند، پاسخ با کد 400 و جزئیات خطا برمی‌گردد و می‌توان همین متد را دوباره صدا زد. برای سرویس deleted خطای validation_error برمی‌گردد. برای سرویس blocked و ended و deleted و inactive ترافیک جمع‌آوری نمی‌شود؛ سرویس limited جمع‌آوری می‌شود.",
     "desc_en": "Ends the service and runs the device teardown shell. The ended status is created only manually or through this method. On shell success the status becomes deleted; on failure the service stays ended, the response is a 400 with the error detail, and this method can simply be called again. A deleted service returns a validation_error. No traffic is collected for blocked, ended, deleted or inactive services; limited services still collect.",
     "request": {},
     "response": {"service_code": "S100", "status": "deleted", "execution_status": "success"}},
    {"method": "GET", "path": "/api/v1/charts/?service=&customer=&range=30d&kind=total",
     "permission": "charts.read", "title_fa": "داده نمودار", "title_en": "Chart data",
     "desc_fa": "داده نمودار ترافیک برای یک سرویس یا مشتری. پارامتر service شناسه سرویس و customer شناسه مشتری است؛ range یکی از 24h و 7d و month (ماه شمسی جاری) و 30d (پیش‌فرض) و kind یکی از total (تجمیعی، پیش‌فرض) و daily (روزانه) و monitor است؛ با kind=monitor برای هر پایشگر یک سری روزانه جدا برگردانده می‌شود که نام آن همان device_name پایشگر است و با فیلترهای service و customer به‌صورت AND ترکیب می‌شود، kind=total یک سری روزانه واحد (مجموع همه سرویس‌های فیلترشده در هر روز) و kind=daily به‌صورت روزانه است. هر سری data بر حسب بایت، data_gb بر حسب GiB و display_data با واحد unit دارد. اگر service و customer هر دو فرستاده شوند هر دو فیلتر با منطق AND با هم ترکیب می‌شوند و هیچ‌کدام بر دیگری اولویت ندارد؛ یعنی فقط سرویس‌هایی می‌مانند که هر دو شرط را داشته باشند. اگر شناسه سرویس یا شناسه مشتری ناشناخته باشد نتیجه خالی برمی‌گردد. متد GET /api/v1/services/{service_code}/usage/ فقط دسترسی services.read را لازم دارد؛ دسترسی charts.read فقط برای GET /api/v1/charts/ است و برای مصرف لازم نیست.",
     "desc_en": "Traffic chart data for a service or a customer. The service parameter takes a service code and customer a customer code; range is 24h, 7d, month (the current Jalali month) or 30d (the default), and kind is total (per-day, the default), daily or monitor. With kind=monitor there is one per-day series per monitor, named by its device_name, and it combines with AND with the service and customer filters; kind=total is a single per-day series summed over all filtered services and kind=daily is per-day. Each series carries data in bytes, data_gb in GiB and display_data in the given unit. If both service and customer are sent, the two filters combine with AND and neither takes priority: only services matching both conditions remain. An unknown service code or customer code returns an empty result. GET /api/v1/services/{service_code}/usage/ requires only the services.read permission; charts.read is only for GET /api/v1/charts/ and is not required for usage.",
     "request": None,
     "response": {"labels": ["2026-12-22"],
                  "series": [{"name": "total", "data": [0], "data_gb": [0],
                              "display_data": [0], "unit": "B"}]}},
    {"method": "GET", "path": "/api/v1/purchases/?service=&customer=",
     "permission": "purchases.read",
     "title_fa": "ترافیک‌های خریداری‌شده", "title_en": "Purchased traffic",
     "desc_fa": "ترافیک‌های خریداری‌شده، تازه‌ترین‌ها اول و صفحه‌بندی‌شده. فیلتر service شناسه سرویس و customer شناسه مشتری است و هر خرید bytes و gb و display و source (api یا admin) دارد. اگر service و customer هر دو فرستاده شوند هر دو فیلتر با منطق AND با هم ترکیب می‌شوند و هیچ‌کدام بر دیگری اولویت ندارد؛ یعنی فقط خریدهایی می‌مانند که هر دو شرط را داشته باشند. اگر شناسه سرویس یا شناسه مشتری ناشناخته باشد نتیجه خالی برمی‌گردد.",
     "desc_en": "Purchased traffic, newest first and paginated. The service filter takes a service code and customer a customer code; every purchase carries bytes, gb, display and source (api or admin). If both service and customer are sent, the two filters combine with AND and neither takes priority: only purchases matching both conditions remain. An unknown service code or customer code returns an empty result.",
     "request": None,
     "response": {"count": 0, "next": None, "previous": None, "results": []}},
]

INTRO = {
    "fa": "FlowDS همان autods-api است: همان سیستم و همان وب‌سرویس. آدرس پایه، دامنه پنل به‌علاوه /api/v1/ است (مثلاً https://autods.mirrorservice.ir/api/v1/) و استفاده‌کننده‌های وب‌سرویس، مثل ماژول WHMCS، باید آدرس پایه وب‌سرویس را به‌صورت یک فیلد در تنظیمات نگه دارند، نه به‌صورت ثابت در کد. مستندات کامل وب‌سرویس عمومی FlowDS با نمونه کد به زبان‌های مختلف. با این وب‌سرویس می‌توانید لیست دستگاه‌ها (GET /api/v1/devices/) و پایشگرهای ترافیک (GET /api/v1/monitors/) را بگیرید تا شناسه عددی device و monitor را برای ساخت سرویس از همین دو لیست پیدا کنید، وجود مشتری را بررسی کنید، مشتری و سرویس بسازید و ویرایش کنید، ترافیک اضافه کنید، سرویس را تمدید کنید، آن را دستی محدود، مسدود یا پایان‌یافته کنید و داده نمودار و خریدها را بگیرید.",
    "en": "FlowDS is autods-api: the same system and the same API. The base address is the panel domain plus /api/v1/ (for example https://autods.mirrorservice.ir/api/v1/), and clients such as the WHMCS module must keep the API base address as a settings field, never hard-coded. Complete FlowDS public web-service documentation with code samples in many languages. Use it to list devices (GET /api/v1/devices/) and traffic monitors (GET /api/v1/monitors/) and find the numeric device and monitor ids needed to create a service from those two lists, check whether a customer exists, create and edit customers and services, add traffic, renew a service, manually limit, block or end it, and read chart and purchase data.",
}
AUTH = {
    "fa": "همه درخواست‌ها به وب‌سرویس عمومی باید توکن را به‌صورت Bearer در هدر Authorization بفرستند. توکن همان کلیدی است که در صفحه مدیریت کلیدها ساخته می‌شود و دسترسی آن با نقش وب‌سرویس مشخص می‌شود؛ هر متد دسترسی لازم خودش را دارد. توکن را هرگز در آدرس (URL) نفرستید و آن را در لاگ‌ها ثبت نکنید.",
    "en": "Every request to the public web service must send the token as a Bearer token in the Authorization header. The token is the key created on the Key Management page, its access is defined by the web-service role, and every method names the permission it needs. Never send the token in the URL and never write it to logs.",
}
LIFECYCLE = {
    "fa": "شناسه عددی دستگاه و پایشگر که در ساخت سرویس لازم است از لیست دستگاه‌ها (GET /api/v1/devices/) و لیست پایشگرهای ترافیک (GET /api/v1/monitors/) با دسترسی services.read گرفته می‌شود؛ این دو لیست فقط‌خواندنی‌اند و هیچ اطلاعات اتصال یا رازی برنمی‌گردانند. هر سرویس starts_at و ends_at دارد و reset_mode یکی از jalali_monthly (ریست روز اول ماه شمسی)، billing (ریست دقیقاً سر ends_at، با هر طول دوره‌ای) یا none (بدون ریست خودکار) است. فقط در billing هر دو تاریخ starts_at و ends_at الزامی‌اند؛ در jalali_monthly و none هر دو تاریخ اختیاری‌اند و ends_at می‌تواند خالی باشد و آن‌وقت مسدودی خودکار پایان دوره وجود ندارد، ولی اگر ends_at در هر یک از سه حالت پر شده باشد مسدودی خودکار سر ends_at اعمال می‌شود. تمدید با next_starts_at و next_ends_at دوره بعدی را ثبت می‌کند و موعد ریست یا مسدودی دوره جاری را جابه‌جا نمی‌کند؛ ویرایش ends_at جاری آن موعد را جابه‌جا می‌کند. متد PATCH /api/v1/services/{service_code}/period/ با بدنه {ends_at} و دسترسی services.write دقیقاً همین کار را همان لحظه انجام می‌دهد؛ ماژول WHMCS هنگام ویرایش تاریخ سررسید سرویس در WHMCS آن را صدا می‌زند تا ends_at در FlowDS همگام بماند، تمدید ثبت‌شده‌ای که پایانش قبل از یا برابر ends_at جدید باشد حذف می‌شود و سرویس مسدودشده به‌خاطر پایان دوره با ends_at آینده رفع مسدودی می‌شود. سر ends_at بدون تمدید ثبت‌شده، سیستم خودش سرویس را در هر سه حالت مسدود می‌کند (expiry_blocked) و تمدید بعد از آن، با جمع‌آوری اول از NfSen، ترافیک را ریست و سرویس را رفع مسدودی می‌کند و دوره جدید از لحظه تمدید شروع می‌شود. مسدودی دستی هرگز با تمدید یا ریست دستی خودکار رفع نمی‌شود، ولی ریست ترافیک روی آن اعمال می‌شود. ریست دستی فقط از داخل پنل مدیریت انجام می‌شود و متد وب‌سرویسی ندارد. وضعیت‌ها active و limited و blocked و inactive و ended و deleted هستند؛ ended فقط دستی یا با متد پایان‌یافته کردن ساخته می‌شود، شل جمع‌آوری سرویس را اجرا می‌کند و فقط با موفقیت آن deleted می‌شود و در خطا ended می‌ماند تا دوباره تلاش شود. پاک‌شده‌ها در لیست پیش‌فرض نیستند و با فیلتر status=deleted دیده می‌شوند. جمع‌آوری ترافیک برای blocked و ended و deleted و inactive انجام نمی‌شود و برای limited انجام می‌شود. در لحظه هر ریست، اول از NfSen جمع‌آوری و مبنا ثبت می‌شود و بعد ریست اعمال می‌شود؛ اگر NfSen پاسخ ندهد یا ردیفی نباشد ریست به نوبت بعدی موکول می‌شود، تمدید ثبت‌شده در انتظار می‌ماند و هیچ مبنای حدسی ساخته نمی‌شود. مصرف و باقی‌مانده جدا گزارش می‌شوند: used_bytes و used_display برای مصرف و remaining_bytes و remaining_display برای باقی‌مانده. فیلد reset_monthly فقط نام قدیمی سازگاری است و همیشه با reset_mode همگام است؛ در درخواست‌های جدید فقط reset_mode بفرستید. مقدار مصرف هر سرویس با GET /api/v1/services/{service_code}/usage/ و دسترسی services.read گرفته می‌شود (حجم دوره، اضافه، مجموع، مصرف‌شده و باقی‌مانده بر حسب بایت و GiB و درصد مصرف) و داده نموداری آن با GET /api/v1/charts/?service={service_code} و دسترسی charts.read؛ هر دو دسترسی در پنل برای نقش وب‌سرویس قابل انتخاب‌اند. متد GET /api/v1/services/{service_code}/usage/ فقط دسترسی services.read را لازم دارد؛ دسترسی charts.read فقط برای GET /api/v1/charts/ است و برای مصرف لازم نیست. در ساخت سرویس، device و monitor هر دو الزامی و شناسه عددی‌اند و customer اختیاری است و می‌تواند null باشد؛ اگر customer فرستاده شود باید شناسه عددی داخلی مشتری، یعنی id از لیست مشتریان یا پاسخ بررسی وجود مشتری، باشد، نه customer_code، و customer_code در آدرس‌ها، فیلترها، بررسی وجود مشتری و نمودارها به کار می‌رود. پایشگر در مدل هیچ پیوندی به دستگاه ندارد و device_name فقط برچسب نام منبع NfSen است؛ پایشگر برای هر سرویس همیشه جدا و مستقل از دستگاه انتخاب می‌شود و باید پایشگری انتخاب شود که منبع NfSen آن، یعنی device_name، با روتر موردنظر یکی باشد. شرط تمدید دقیقاً همین است: تمدید اگر و فقط اگر اعمال‌شده (applied) است که ends_at خالی باشد یا ends_at <= now باشد یا expiry_blocked=true باشد؛ در غیر این صورت، یعنی وقتی ends_at در آینده است و expiry_blocked درست نیست، تمدید در انتظار (pending) است و تمدیدِ در انتظار سر ends_at اعمال می‌شود. در حالت pending فقط دوره بعدی ثبت می‌شود و موعد ریست و مسدودی جاری تغییر نمی‌کند و next_ends_at الزامی و بعد از شروع دوره بعدی است؛ در حالت applied تمدید همان لحظه با جمع‌آوری اول از NfSen، ریست ترافیک و رفع مسدودی پایان دوره اعمال می‌شود، مسدودی دستی می‌ماند و next_ends_at اختیاری است. ساخت مشتری شماره همراه را دقیقاً همان‌طور که داده شده ذخیره می‌کند و هنگام ذخیره یکسان‌سازی نمی‌کند؛ بررسی وجود مشتری هر دو مقدار ذخیره‌شده و فرستاده‌شده را با تبدیل رقم‌های فارسی و عربی به لاتین و حذف فاصله‌ها یکسان و بعد دقیق مقایسه می‌کند. در اضافه کردن ترافیک، gb می‌تواند اعشاری باشد، bytes باید عدد صحیح مثبت باشد و bytes اعشاری با خطای traffic_amount_invalid رد می‌شود. اگر gb و bytes هر دو با هم فرستاده شوند، برای فرستادن هر دو هیچ خطایی برگردانده نمی‌شود: gb برنده است و bytes به‌طور کامل نادیده گرفته می‌شود و هرگز اعتبارسنجی نمی‌شود، حتی اگر bytes اعشاری یا به هر شکل دیگری نامعتبر باشد. در نمودارها و خریدها، فیلترهای service و customer با منطق AND ترکیب می‌شوند و هیچ‌کدام اولویت ندارد و شناسه ناشناخته نتیجه خالی می‌دهد. با kind=monitor برای هر پایشگر یک سری روزانه جدا برگردانده می‌شود که نام آن همان device_name پایشگر است و با فیلترهای service و customer به‌صورت AND ترکیب می‌شود؛ kind=total یک سری روزانه واحد (مجموع همه سرویس‌های فیلترشده در هر روز) و kind=daily به‌صورت روزانه است.",
    "en": "The numeric device and monitor ids needed to create a service come from the device list (GET /api/v1/devices/) and the traffic monitor list (GET /api/v1/monitors/) with the services.read permission; both lists are read-only and return no connection details or secrets. Every service has starts_at and ends_at, and reset_mode is jalali_monthly (reset on the 1st of the Jalali month), billing (reset exactly at ends_at, whatever the period length) or none (never auto-reset). Only billing requires both starts_at and ends_at; in jalali_monthly and none both dates are optional and ends_at may be empty, in which case there is no automatic expiry block, but if ends_at is set in any of the three modes the automatic block at ends_at applies. A renewal registers the next period with next_starts_at and next_ends_at and never moves the current due reset or block; editing the current ends_at does move that due moment, and PATCH /api/v1/services/{service_code}/period/ with {ends_at} under the services.write permission does exactly that immediately (the WHMCS module calls it when an admin edits the WHMCS next due date, so FlowDS ends_at stays in sync; a pending renewal ending at or before the new ends_at is cleared and an expiry-blocked service with a future ends_at is unblocked). At ends_at with no registered renewal the system itself blocks the service in all three modes (expiry_blocked), and a renewal after that collects from NfSen first, resets the traffic, unblocks the service and starts the new period at the renewal moment. A manual block is never lifted automatically by a renewal or a manual reset, although the traffic reset still applies to it. Manual reset is available only inside the admin panel; the web service has no method for it. The statuses are active, limited, blocked, inactive, ended and deleted; ended is created only manually or through the end method, runs the teardown shell, and becomes deleted only on shell success, staying ended on failure so it can be retried. Deleted services are excluded from the default list and reachable with status=deleted. Traffic is not collected for blocked, ended, deleted or inactive services, and limited services do collect. At every reset moment the system collects from NfSen and records the baseline first and only then resets; if NfSen does not answer or has no row, the reset is postponed to the next tick, a registered renewal stays pending, and no baseline is ever guessed. Used and remaining traffic are reported separately: used_bytes and used_display for usage, remaining_bytes and remaining_display for what is left. The reset_monthly field is only a legacy compatibility alias kept in sync with reset_mode; send only reset_mode in new requests. One service usage is fetched with GET /api/v1/services/{service_code}/usage/ under the services.read permission (period quota, extra, total, used and remaining in bytes and GiB plus percent used), and its chart data with GET /api/v1/charts/?service={service_code} under the charts.read permission; both permissions are selectable for a web-service role in the panel. GET /api/v1/services/{service_code}/usage/ requires only the services.read permission; charts.read is only for GET /api/v1/charts/ and is not required for usage. When creating a service, device and monitor are both required numeric ids and customer is optional and may be null; when customer is sent it must be the numeric internal customer id, that is the id from the customer list or the customer-existence response, not customer_code, and customer_code is used in URLs, filters, the customer-existence check and charts. A monitor has no link to a device in the model and device_name is only the label of its NfSen source name; the monitor is always selected separately for each service, independently of the device, and the monitor whose NfSen source, that is its device_name, matches the router in question must be picked. The renewal condition is exact: a renewal is applied if and only if ends_at is empty, or ends_at <= now, or expiry_blocked=true; otherwise, when ends_at is in the future and expiry_blocked is not true, the renewal is pending, and the pending renewal is applied at ends_at. In the pending case the next period is only registered, the current due reset and block are unchanged, and next_ends_at is required and after the next period start; in the applied case the renewal takes effect immediately with collection from NfSen first, a traffic reset and lifting of the expiry block, a manual block stays, and next_ends_at is optional. Customer creation stores the phone exactly as given with no normalization on save; the customer-existence check normalizes both the stored and the queried value, converting Persian and Arabic digits to Latin and removing spaces, and then compares exactly. When adding traffic, gb may be decimal, bytes must be a positive integer and decimal bytes are rejected with a traffic_amount_invalid error. If both gb and bytes are sent together, no error is returned for sending both: gb wins and bytes is ignored entirely and is never validated, even if bytes is decimal or otherwise invalid. In charts and purchases, the service and customer filters combine with AND, neither takes priority, and an unknown code returns an empty result. With kind=monitor there is one per-day series per monitor, named by its device_name, and it combines with AND with the service and customer filters; kind=total is a single per-day series summed over all filtered services and kind=daily is per-day.",
}
PERMISSIONS = [
    ("customers.read", "مشاهده مشتریان و بررسی وجود مشتری", "Read customers and check whether a customer exists"),
    ("customers.write", "ایجاد و ویرایش مشتریان", "Create and edit customers"),
    ("services.read", "مشاهده سرویس‌ها، مصرف سرویس و لیست دستگاه‌ها و پایشگرهای ترافیک", "Read services, service usage and list devices and traffic monitors"),
    ("services.write", "ایجاد و ویرایش سرویس‌ها، تمدید و اصلاح تاریخ پایان دوره", "Create and edit services, renew and update the period end date"),
    ("services.add_traffic", "افزودن ترافیک به سرویس", "Add traffic to a service"),
    ("services.control", "محدودسازی، مسدودسازی، رفع محدودی، رفع مسدودی و پایان‌یافته کردن سرویس", "Limit, block, unlimit, unblock and end services"),
    ("traffic.read", "مشاهده ترافیک (دسترسی قدیمی و بلااستفاده؛ هیچ متدی آن را لازم ندارد، برای نقش‌های جدید در پنل قابل انتخاب نیست و فقط در اعتبارسنجی بک‌اند نگه داشته شده است تا کلیدها و نقش‌های موجودی که آن را دارند همچنان معتبر بمانند و قابل ویرایش باشند)", "Read traffic (legacy and unused; no method requires it, it is not selectable in the panel for new roles, and it is kept only in backend validation so existing keys and roles holding it still validate and can be edited)"),
    ("charts.read", "مشاهده داده نمودارها (فقط برای GET /api/v1/charts/؛ برای مصرف سرویس لازم نیست)", "Read chart data (only for GET /api/v1/charts/; not required for service usage)"),
    ("purchases.read", "مشاهده خریدهای ترافیک", "Read traffic purchases"),
]
ERRORS = [
    ("400", "درخواست نامعتبر است؛ فیلدهای خطا در fields مشخص می‌شوند.", "Invalid request; the error fields are named in fields."),
    ("400 validation_error", "مقدار یا وضعیت سرویس برای این متد معتبر نیست؛ مثلاً تمدید یا پایان‌یافته کردن سرویس پاک‌شده.", "The value or the service status is not valid for this method, for example renewing an ended or deleted service."),
    ("400 customer_lookup_invalid", "برای بررسی وجود مشتری دقیقاً یکی از شناسه مشتری، ایمیل یا شماره همراه باید فرستاده شود و مقدار آن نباید خالی باشد.", "Checking whether a customer exists requires exactly one of customer_code, email or phone, with a non-empty value."),
    ("400 invalid_date", "تاریخ ارسالی خوانا نیست؛ فیلد خطا در fields مشخص می‌شود.", "The date sent cannot be parsed; the error field is named in fields."),
    ("400 traffic_amount_invalid", "مقدار ترافیک افزودنی باید با gb عدد اعشاری مثبت بر حسب GiB یا با bytes عدد صحیح مثبت بر حسب بایت باشد؛ bytes اعشاری رد می‌شود و اگر gb و bytes هر دو فرستاده شوند هیچ خطایی داده نمی‌شود، gb برنده است و bytes هرگز اعتبارسنجی نمی‌شود، حتی اگر اعشاری یا نامعتبر باشد.", "The added traffic amount must be a positive decimal gb in GiB or a positive integer bytes; decimal bytes are rejected, and if both gb and bytes are sent no error is returned, gb wins and bytes is never validated, even if decimal or otherwise invalid."),
    ("400 service_blocked", "سرویس مسدود، پایان‌یافته یا پاک‌شده است و ترافیک به آن اضافه نمی‌شود.", "The service is blocked, ended or deleted and receives no traffic."),
    ("400 traffic_exhausted", "ترافیک سرویس تمام شده است و رفع محدودی یا رفع مسدودی ممکن نیست.", "The service traffic is exhausted, so it cannot be unlimited or unblocked."),
    ("400 initial_operation_failed", "عملیات ایجاد اولیه روی دستگاه خطا داد و سرویس ساخته نشد؛ جزئیات اجرا در پاسخ است.", "The initial operation on the device failed and the service was not created; the execution detail is in the response."),
    ("401", "توکن ارسال نشده، نامعتبر است یا منقضی شده است.", "Token missing, invalid or expired."),
    ("403", "نقش وب‌سرویس دسترسی این متد را ندارد.", "The web-service role lacks this method permission."),
    ("404", "مشتری یا سرویس با این شناسه پیدا نشد.", "Customer or service code not found."),
    ("405", "این متد روی این آدرس پشتیبانی نمی‌شود.", "This method is not supported on this address."),
    ("429", "درخواست‌ها بیش از حد مجاز است؛ کمی بعد دوباره تلاش کنید.", "Too many requests; retry later."),
    ("502 collect_failed", "جمع‌آوری ترافیک از NfSen در لحظه ریست یا تمدید ناموفق بود؛ ریست انجام نشد و مبنای حدسی ساخته نمی‌شود، دوباره تلاش کنید.", "Collecting traffic from NfSen at the reset or renewal moment failed; nothing was reset and no baseline is guessed, so retry."),
]
NOTES = {
    "fa": "پاسخ خطا به شکل {detail, code, fields} برمی‌گردد و گاهی diagnostic هم دارد؛ متن detail با هدر Accept-Language به زبان درخواست برمی‌گردد و code همیشه ثابت است. لیست‌ها صفحه‌بندی‌شده‌اند: {count, next, previous, results}. تاریخ‌ها ISO 8601 با منطقه زمانی فرستاده می‌شوند، مثل 2027-01-21T10:00:00+03:30. واحد نمایش ترافیک دقیقاً مثل NetFlow است: B و MiB و GiB و TiB (زیر 1 GiB مگابایت و زیر 1 MiB بایت) و دقیقاً 1024 GiB برابر 1 TiB است؛ محاسبه و ذخیره با بایت خام و بدون گرد کردن انجام می‌شود و فیلدهای *_gb هم بر حسب GiB هستند.",
    "en": "Errors are returned as {detail, code, fields}, sometimes with a diagnostic; the detail text follows the Accept-Language header while code is always stable. Lists are paginated: {count, next, previous, results}. Dates are sent as ISO 8601 with a timezone, for example 2027-01-21T10:00:00+03:30. Traffic display units match NetFlow exactly: B, MiB, GiB and TiB (below 1 GiB MiB, below 1 MiB bytes), and exactly 1024 GiB equals 1 TiB; storage and calculation use exact raw bytes with no rounding, and the *_gb fields are GiB values too.",
}

LANGUAGES = ["curl", "Python", "JavaScript", "TypeScript", "PHP", "Java", "C#", "Go", "Ruby",
             "Rust", "Kotlin", "Swift", "Dart", "Perl", "Scala", "Elixir", "Haskell", "Lua",
             "PowerShell", "R", "Julia", "C", "C++", "Objective-C", "Groovy", "Clojure"]


def code_sample(language, endpoint):
    import json as _json
    method, path = endpoint["method"], endpoint["path"]
    url = "{{base_url}}" + path
    body = _json.dumps(endpoint["request"]) if endpoint.get("request") else None
    pretty = (_json.dumps(endpoint["request"], ensure_ascii=False, indent=2)
              if endpoint.get("request") else None)
    if language == "curl":
        sample = (f"curl -X {method} \"{url}\" \\\n  -H \"Authorization: Bearer YOUR_TOKEN\" \\\n"
                  f"  -H \"Content-Type: application/json\"")
        if body:
            sample += f" \\\n  -d '{pretty}'"
        return sample
    if language == "Python":
        sample = (f"import requests\nr = requests.request(\"{method}\", \"{url}\",\n"
                  f"    headers={{\"Authorization\": \"Bearer YOUR_TOKEN\"}}")
        sample += f",\n    json={pretty})" if body else ")"
        return sample + "\nprint(r.json())"
    if language in ("JavaScript", "TypeScript"):
        sample = (f"const r = await fetch(\"{url}\", {{method: \"{method}\",\n"
                  f"  headers: {{\"Authorization\": \"Bearer YOUR_TOKEN\", "
                  f"\"Content-Type\": \"application/json\"}}")
        sample += f",\n  body: JSON.stringify({pretty})}});" if body else "});"
        return sample + "\nconsole.log(await r.json());"
    if language == "PHP":
        sample = (f"$ch = curl_init(\"{url}\");\ncurl_setopt_array($ch, [CURLOPT_CUSTOMREQUEST => \"{method}\",\n"
                  f"  CURLOPT_HTTPHEADER => [\"Authorization: Bearer YOUR_TOKEN\", \"Content-Type: application/json\"],\n"
                  f"  CURLOPT_RETURNTRANSFER => true")
        sample += f", CURLOPT_POSTFIELDS => '{pretty}']);" if body else "]);"
        return sample + "\necho curl_exec($ch);"
    if language == "Go":
        payload = f"strings.NewReader(`{pretty}`)" if body else "nil"
        return (f"req, _ := http.NewRequest(\"{method}\", \"{url}\", {payload})\n"
                f"req.Header.Set(\"Authorization\", \"Bearer YOUR_TOKEN\")\n"
                f"req.Header.Set(\"Content-Type\", \"application/json\")\n"
                f"resp, _ := http.DefaultClient.Do(req)")
    if language == "Java":
        publisher = (f"HttpRequest.BodyPublishers.ofString(\"{body.replace(chr(34), chr(92) + chr(34))}\")"
                     if body else "HttpRequest.BodyPublishers.noBody()")
        return (f"var req = HttpRequest.newBuilder(URI.create(\"{url}\"))\n"
                f"    .header(\"Authorization\", \"Bearer YOUR_TOKEN\")\n"
                f"    .header(\"Content-Type\", \"application/json\")\n"
                f"    .method(\"{method}\", {publisher}).build();")
    if language == "C#":
        sample = (f"var client = new HttpClient();\nclient.DefaultRequestHeaders.Add(\"Authorization\", \"Bearer YOUR_TOKEN\");\n"
                  f"var request = new HttpRequestMessage(HttpMethod.{method.title()}, \"{url}\");")
        if body:
            sample += (f"\nrequest.Content = new StringContent(\"{body.replace(chr(34), chr(92) + chr(34))}\", "
                       f"Encoding.UTF8, \"application/json\");")
        return sample + "\nvar resp = await client.SendAsync(request);"
    return (f"// {language}: send {method} {url} with header Authorization: Bearer YOUR_TOKEN"
            + (f" and JSON body {body}" if body else ""))


def docs_payload():
    return {
        "title": "FlowDS Web Service API",
        "base_url": "/api/v1/",
        "intro": INTRO, "auth_text": AUTH, "lifecycle": LIFECYCLE,
        "permissions": PERMISSIONS,
        "errors": ERRORS, "notes": NOTES,
        "auth": {"header": "Authorization", "description_fa": "توکن وب‌سرویس با هدر Authorization: Bearer <token> ارسال شود",
                 "description_en": "Send the web-service token as Authorization: Bearer <token>"},
        "languages": LANGUAGES,
        "endpoints": [{**e, "samples": {lang: code_sample(lang, e) for lang in LANGUAGES}}
                      for e in ENDPOINTS],
    }


def postman_collection():
    import json as _json
    items = []
    for e in ENDPOINTS:
        request = {"method": e["method"],
                   "header": [{"key": "Authorization", "value": "Bearer {{api_token}}"},
                              {"key": "Content-Type", "value": "application/json"}],
                   "url": {"raw": "{{base_url}}" + e["path"]},
                   "description": e["desc_en"]}
        if e.get("request") is not None:
            request["body"] = {"mode": "raw",
                               "raw": _json.dumps(e["request"], ensure_ascii=False, indent=2),
                               "options": {"raw": {"language": "json"}}}
        items.append({"name": e["title_en"], "request": request})
    return {"info": {"name": "FlowDS Web Service API",
                     "description": INTRO["en"] + "\n\n" + LIFECYCLE["en"],
                     "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json"},
            "variable": [{"key": "base_url", "value": "https://example.com"},
                         {"key": "api_token", "value": "YOUR_TOKEN"}],
            "item": items}
