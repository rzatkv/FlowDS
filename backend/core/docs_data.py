"""Structured public web-service documentation + Postman collection."""

ENDPOINTS = [
    {"method": "POST", "path": "/api/v1/customers/", "permission": "customers.write",
     "title_fa": "افزودن مشتری", "desc_fa": "یک مشتری جدید از راه دور ایجاد می‌کند. شناسه مشتری توسط شما تعیین می‌شود و باید یکتا باشد.", "desc_en": "Creates a new customer remotely. The customer code is chosen by you and must be unique.", "title_en": "Create customer",
     "request": {"customer_code": "C100", "full_name": "Ali Rezaei", "company_name": "",
                 "email": "ali@example.com", "phone": "09120000000"},
     "response": {"id": 1, "customer_code": "C100", "full_name": "Ali Rezaei"}},
    {"method": "GET", "path": "/api/v1/customers/", "permission": "customers.read",
     "title_fa": "لیست مشتریان", "desc_fa": "لیست مشتریان با جستجو و صفحه‌بندی. پارامترهای search و page و page_size و ordering پشتیبانی می‌شوند.", "desc_en": "Lists customers with search and pagination. Supports search, page, page_size and ordering.", "title_en": "List customers", "request": None,
     "response": {"count": 1, "next": None, "previous": None, "results": []}},
    {"method": "PATCH", "path": "/api/v1/customers/{customer_code}/", "permission": "customers.write",
     "title_fa": "ویرایش مشتری", "desc_fa": "اطلاعات مشتری را با شناسه مشتری ویرایش می‌کند. فقط فیلدهای ارسالی تغییر می‌کنند.", "desc_en": "Edits a customer by customer code. Only the fields you send are changed.", "title_en": "Update customer",
     "request": {"email": "new@example.com"}, "response": {"customer_code": "C100"}},
    {"method": "POST", "path": "/api/v1/services/", "permission": "services.write",
     "title_fa": "افزودن سرویس", "desc_fa": "سرویس جدید ایجاد می‌کند و عملیات ایجاد اولیه روی دستگاه اجرا می‌شود. نام سرور اختصاصی حتماً انگلیسی است. reset_mode یکی از jalali_monthly (دوره ماهانه شمسی)، billing (دوره پرداخت مشتری از starts_at تا ends_at) یا none (بدون ریست) است؛ در billing هر دو تاریخ الزامی‌اند. سر ends_at اگر تمدید ثبت نشده باشد سرویس خودکار مسدود می‌شود.", "desc_en": "Creates a new service and runs the initial operation on the device. The dedicated server name must be English. reset_mode is jalali_monthly (Jalali calendar month), billing (customer billing period starts_at..ends_at) or none (never reset); billing requires both dates. At ends_at with no registered renewal the service is blocked automatically.", "title_en": "Create service",
     "request": {"service_code": "S100", "server_name": "srv-100", "ip_addresses": "192.168.1.1/24",
                 "interface_type": "Port-channel", "interface_name": "2.1351", "bandwidth_mbps": 100,
                 "monthly_traffic_gb": 1024, "traffic_calc": "both",
                 "device": 1, "monitor": 1, "customer": 1, "reset_mode": "billing",
                 "starts_at": "2026-12-22T10:00:00+03:30", "ends_at": "2027-01-21T10:00:00+03:30"},
     "response": {"id": 1, "service_code": "S100", "status": "active"}},
    {"method": "GET", "path": "/api/v1/services/", "permission": "services.read",
     "title_fa": "لیست سرویس‌ها", "desc_fa": "لیست سرویس‌ها با جستجو و صفحه‌بندی و فیلترها. وضعیت سرویس فعال، محدود شده، مسدود شده، پایان‌یافته یا پاک‌شده است؛ پاک‌شده‌ها در لیست پیش‌فرض نیستند و با فیلتر status=deleted دیده می‌شوند.", "desc_en": "Lists services with search, pagination and filters. Service status is active, limited, blocked, ended or deleted; deleted services are excluded by default and reachable with status=deleted.", "title_en": "List services", "request": None,
     "response": {"count": 1, "next": None, "previous": None, "results": []}},
    {"method": "PATCH", "path": "/api/v1/services/{service_code}/", "permission": "services.write",
     "title_fa": "ویرایش سرویس", "desc_fa": "سرویس را با شناسه سرویس ویرایش می‌کند. فقط فیلدهای ارسالی تغییر می‌کنند.", "desc_en": "Edits a service by service code. Only the fields you send are changed.", "title_en": "Update service",
     "request": {"bandwidth_mbps": 200}, "response": {"service_code": "S100"}},
    {"method": "POST", "path": "/api/v1/services/{service_code}/add-traffic/",
     "permission": "services.add_traffic", "title_fa": "اضافه کردن ترافیک (خرید جدید)", "desc_fa": "ترافیک بر حسب GiB به سرویس اضافه می‌شود و هر فراخوانی یک خرید جدید ثبت می‌کند. سرویس مسدود ترافیک نمی‌گیرد؛ سرویس محدود بعد از اضافه شدن با شل رفع محدودی همان دستگاه فعال می‌شود.", "desc_en": "Adds traffic in GiB; every call records a new purchase. A blocked service receives no traffic; a limited service is reactivated with its device unlimit shell right after the add.",
     "title_en": "Add traffic (new purchase)", "request": {"gb": 100},
     "response": {"id": 1, "gb": 100, "display": {"value": 100, "unit": "GiB"}, "source": "api"}},
    {"method": "POST", "path": "/api/v1/services/{service_code}/limit/",
     "permission": "services.control", "title_fa": "محدودسازی دستی سرویس", "desc_fa": "سرویس را دستی محدود می‌کند و شل محدودسازی همان دستگاه اجرا می‌شود.", "desc_en": "Manually limits the service and runs that device's limit shell.",
     "title_en": "Manually limit service", "request": {},
     "response": {"service_code": "S100", "status": "limited", "execution_status": "success"}},
    {"method": "POST", "path": "/api/v1/services/{service_code}/block/",
     "permission": "services.control", "title_fa": "مسدودسازی دستی سرویس", "desc_fa": "سرویس را دستی مسدود می‌کند و شل مسدودسازی همان دستگاه اجرا می‌شود.", "desc_en": "Manually blocks the service and runs that device's block shell.",
     "title_en": "Manually block service", "request": {},
     "response": {"service_code": "S100", "status": "blocked", "execution_status": "success"}},
    {"method": "POST", "path": "/api/v1/services/{service_code}/unlimit/",
     "permission": "services.control", "title_fa": "رفع محدودی دستی سرویس", "desc_fa": "رفع محدودی دستی با اجرای شل رفع محدودی همان دستگاه؛ اگر ترافیک تمام شده باشد خطا می‌دهد.", "desc_en": "Manually unlimits with that device's unlimit shell; errors when traffic is exhausted.",
     "title_en": "Manually unlimit service", "request": {},
     "response": {"service_code": "S100", "status": "active", "execution_status": "success"}},
    {"method": "POST", "path": "/api/v1/services/{service_code}/unblock/",
     "permission": "services.control", "title_fa": "رفع مسدودی دستی سرویس", "desc_fa": "رفع مسدودی دستی با اجرای شل رفع مسدودی همان دستگاه؛ اگر ترافیک تمام شده باشد خطا می‌دهد.", "desc_en": "Manually unblocks with that device's unblock shell; errors when traffic is exhausted.",
     "title_en": "Manually unblock service", "request": {},
     "response": {"service_code": "S100", "status": "active", "execution_status": "success"}},
    {"method": "POST", "path": "/api/v1/services/{service_code}/renew/",
     "permission": "services.write", "title_fa": "تمدید سرویس",
     "desc_fa": "دوره بعدی را با next_starts_at و next_ends_at ثبت می‌کند. تمدید موعد ریست یا مسدودی دوره جاری را جابه‌جا نمی‌کند؛ سر ends_at ترافیک دوره پرداخت ریست و دوره جدید اعمال می‌شود. اگر سرویس به‌خاطر پایان دوره مسدود شده باشد، تمدید همان لحظه ترافیک را ریست و سرویس را رفع مسدودی می‌کند.",
     "desc_en": "Registers the next period with next_starts_at and next_ends_at. A renewal never moves the current due reset/block; at ends_at billing traffic resets and the new period applies. If the service was expiry-blocked, renewal resets traffic and unblocks immediately.",
     "title_en": "Renew service",
     "request": {"next_starts_at": "2027-01-21T10:00:00+03:30", "next_ends_at": "2027-02-20T10:00:00+03:30"},
     "response": {"service_code": "S100", "status": "active", "renewal": "pending"}},
    {"method": "POST", "path": "/api/v1/services/{service_code}/end/",
     "permission": "services.control", "title_fa": "پایان‌یافته کردن سرویس",
     "desc_fa": "سرویس را پایان‌یافته می‌کند و شل جمع‌آوری سرویس همان دستگاه اجرا می‌شود؛ در صورت موفقیت وضعیت پاک‌شده می‌شود و در صورت خطا پایان‌یافته می‌ماند تا دوباره تلاش شود. برای سرویس مسدود، پایان‌یافته و پاک‌شده ترافیک جمع‌آوری نمی‌شود؛ سرویس محدود جمع‌آوری می‌شود.",
     "desc_en": "Ends the service and runs the device teardown shell; on success the status becomes deleted, on failure it stays ended for retry. No traffic is collected for blocked, ended or deleted services; limited services still collect.",
     "title_en": "End service", "request": {},
     "response": {"service_code": "S100", "status": "deleted", "execution_status": "success"}},
    {"method": "GET", "path": "/api/v1/charts/?service=&customer=&range=30d",
     "permission": "charts.read", "title_fa": "داده نمودار", "desc_fa": "داده نمودار ترافیک برای یک سرویس یا مشتری در بازه زمانی.", "desc_en": "Traffic chart data for a service or customer over a time range.", "desc_fa": "داده نمودار ترافیک برای یک سرویس یا مشتری در بازه زمانی.", "desc_en": "Traffic chart data for a service or customer over a time range.", "title_en": "Chart data",
     "request": None, "response": {"labels": [], "series": [{"name": "total", "data": [], "data_gb": [], "display_data": [], "unit": "GiB"}]}},
    {"method": "GET", "path": "/api/v1/purchases/?service=&customer=",
     "permission": "purchases.read", "title_fa": "ترافیک‌های خریداری‌شده", "desc_fa": "ترافیک‌های خریداری‌شده هر سرویس یا هر مشتری، با فیلتر service و customer.", "desc_en": "Purchased traffic per service or customer, filtered by service and customer.", "desc_fa": "ترافیک‌های خریداری‌شده هر سرویس یا هر مشتری، با فیلتر service و customer.", "desc_en": "Purchased traffic per service or customer, filtered by service and customer.",
     "title_en": "Purchased traffic", "request": None,
     "response": {"count": 0, "next": None, "previous": None, "results": []}},
]

INTRO = {
    "fa": "مستندات کامل وب‌سرویس عمومی FlowDS با نمونه کد به زبان‌های مختلف. با این وب‌سرویس می‌توانید مشتری و سرویس بسازید و ویرایش کنید، ترافیک اضافه کنید، سرویس را دستی محدود یا مسدود کنید و داده نمودار و خریدها را بگیرید.",
    "en": "Complete FlowDS public web-service documentation with code samples in many languages. Use it to create and edit customers and services, add traffic, manually limit or block a service, and read chart and purchase data.",
}
AUTH = {
    "fa": "همه درخواست‌ها به وب‌سرویس عمومی باید توکن را به‌صورت Bearer در هدر Authorization بفرستند. توکن همان کلیدی است که در صفحه مدیریت کلیدها ساخته می‌شود و دسترسی آن با نقش وب‌سرویس مشخص می‌شود. توکن را هرگز در آدرس (URL) نفرستید و آن را در لاگ‌ها ثبت نکنید.",
    "en": "Every request to the public web service must send the token as a Bearer token in the Authorization header. The token is the key created on the Key Management page, and its access is defined by the web-service role. Never send the token in the URL and never write it to logs.",
}
PERMISSIONS = [
    ("customers.read", "مشاهده مشتریان", "Read customers"),
    ("customers.write", "ایجاد و ویرایش مشتریان", "Create and edit customers"),
    ("services.read", "مشاهده سرویس‌ها", "Read services"),
    ("services.write", "ایجاد و ویرایش سرویس‌ها", "Create and edit services"),
    ("services.add_traffic", "افزودن ترافیک به سرویس", "Add traffic to a service"),
    ("services.control", "محدودسازی و مسدودسازی دستی سرویس", "Manually limit and block services"),
    ("traffic.read", "مشاهده ترافیک", "Read traffic"),
    ("charts.read", "مشاهده داده نمودارها", "Read chart data"),
    ("purchases.read", "مشاهده خریدهای ترافیک", "Read traffic purchases"),
]
ERRORS = [
    ("400", "درخواست نامعتبر است؛ فیلدهای خطا در پاسخ مشخص می‌شوند.", "Invalid request; error fields are named in the response."),
    ("401", "توکن ارسال نشده یا معتبر نیست.", "Token missing or invalid."),
    ("403", "نقش وب‌سرویس دسترسی این متد را ندارد.", "The web-service role lacks this method permission."),
    ("404", "مشتری یا سرویس با این شناسه پیدا نشد.", "Customer or service code not found."),
    ("429", "درخواست‌ها بیش از حد مجاز است؛ کمی بعد دوباره تلاش کنید.", "Too many requests; retry later."),
]
NOTES = {
    "fa": "پاسخ خطا به شکل {detail, fields} برمی‌گردد و لیست‌ها صفحه‌بندی‌شده‌اند: {count, next, previous, results}. واحد نمایش ترافیک دقیقاً مثل NetFlow است: B، KiB، MiB، GiB و TiB و دقیقاً 1024 GiB برابر 1 TiB است؛ محاسبه و ذخیره با بایت خام و بدون گرد کردن انجام می‌شود.",
    "en": "Errors are returned as {detail, fields} and lists are paginated: {count, next, previous, results}. Traffic display units match NetFlow exactly: B/KiB/MiB/GiB/TiB and exactly 1024 GiB equals 1 TiB; storage and calculation use exact raw bytes with no rounding.",
}

LANGUAGES = ["curl", "Python", "JavaScript", "TypeScript", "PHP", "Java", "C#", "Go", "Ruby",
             "Rust", "Kotlin", "Swift", "Dart", "Perl", "Scala", "Elixir", "Haskell", "Lua",
             "PowerShell", "R", "Julia", "C", "C++", "Objective-C", "Groovy", "Clojure"]


def code_sample(language, endpoint):
    method, path = endpoint["method"], endpoint["path"]
    url = "{{base_url}}" + path
    if language == "curl":
        return (f"curl -X {method} \"{url}\" \\\n  -H \"Authorization: Bearer YOUR_TOKEN\" \\\n"
                f"  -H \"Content-Type: application/json\"")
    if language == "Python":
        return (f"import requests\nr = requests.request(\"{method}\", \"{url}\",\n"
                f"    headers={{\"Authorization\": \"Bearer YOUR_TOKEN\"}})\nprint(r.json())")
    if language in ("JavaScript", "TypeScript"):
        return (f"const r = await fetch(\"{url}\", {{method: \"{method}\",\n"
                f"  headers: {{\"Authorization\": \"Bearer YOUR_TOKEN\"}}}});\nconsole.log(await r.json());")
    if language == "PHP":
        return (f"$ch = curl_init(\"{url}\");\ncurl_setopt_array($ch, [CURLOPT_CUSTOMREQUEST => \"{method}\",\n"
                f"  CURLOPT_HTTPHEADER => [\"Authorization: Bearer YOUR_TOKEN\"], CURLOPT_RETURNTRANSFER => true]);\n"
                f"echo curl_exec($ch);")
    if language == "Go":
        return (f"req, _ := http.NewRequest(\"{method}\", \"{url}\", nil)\n"
                f"req.Header.Set(\"Authorization\", \"Bearer YOUR_TOKEN\")\nresp, _ := http.DefaultClient.Do(req)")
    if language == "Java":
        return (f"var req = HttpRequest.newBuilder(URI.create(\"{url}\"))\n"
                f"    .header(\"Authorization\", \"Bearer YOUR_TOKEN\").method(\"{method}\", HttpRequest.BodyPublishers.noBody()).build();")
    if language == "C#":
        return (f"var client = new HttpClient();\nclient.DefaultRequestHeaders.Add(\"Authorization\", \"Bearer YOUR_TOKEN\");\n"
                f"var resp = await client.SendAsync(new HttpRequestMessage(HttpMethod.{method.title()}, \"{url}\"));")
    return (f"// {language}: send {method} {url} with header Authorization: Bearer YOUR_TOKEN")


def docs_payload():
    return {
        "title": "FlowDS Web Service API",
        "base_url": "/api/v1/",
        "intro": INTRO, "auth_text": AUTH, "permissions": PERMISSIONS,
        "errors": ERRORS, "notes": NOTES,
        "auth": {"header": "Authorization", "description_fa": "توکن وب‌سرویس با هدر Authorization: Bearer <token> ارسال شود",
                 "description_en": "Send the web-service token as Authorization: Bearer <token>"},
        "languages": LANGUAGES,
        "endpoints": [{**e, "samples": {lang: code_sample(lang, e) for lang in LANGUAGES}}
                      for e in ENDPOINTS],
    }


def postman_collection():
    items = []
    for e in ENDPOINTS:
        items.append({
            "name": e["title_en"],
            "request": {"method": e["method"],
                        "header": [{"key": "Authorization", "value": "Bearer {{api_token}}"},
                                   {"key": "Content-Type", "value": "application/json"}],
                        "url": {"raw": "{{base_url}}" + e["path"]},
                        "body": {"mode": "raw", "raw": __import__("json").dumps(e["request"] or {})}},
        })
    return {"info": {"name": "FlowDS Web Service API",
                     "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json"},
            "variable": [{"key": "base_url", "value": "https://example.com"},
                         {"key": "api_token", "value": "YOUR_TOKEN"}],
            "item": items}
