"""Structured public web-service documentation + Postman collection."""

ENDPOINTS = [
    {"method": "POST", "path": "/api/public/v1/customers/", "permission": "customers.write",
     "title_fa": "افزودن مشتری", "title_en": "Create customer",
     "request": {"customer_code": "C100", "full_name": "Ali Rezaei", "company_name": "",
                 "email": "ali@example.com", "phone": "09120000000"},
     "response": {"id": 1, "customer_code": "C100", "full_name": "Ali Rezaei"}},
    {"method": "GET", "path": "/api/public/v1/customers/", "permission": "customers.read",
     "title_fa": "لیست مشتریان", "title_en": "List customers", "request": None,
     "response": {"count": 1, "next": None, "previous": None, "results": []}},
    {"method": "PATCH", "path": "/api/public/v1/customers/{customer_code}/", "permission": "customers.write",
     "title_fa": "ویرایش مشتری", "title_en": "Update customer",
     "request": {"email": "new@example.com"}, "response": {"customer_code": "C100"}},
    {"method": "POST", "path": "/api/public/v1/services/", "permission": "services.write",
     "title_fa": "افزودن سرویس", "title_en": "Create service",
     "request": {"service_code": "S100", "server_name": "srv-100", "ip_addresses": "192.168.1.1/24",
                 "interface_type": "Port-channel", "interface_name": "2.1351", "bandwidth_mbps": 100,
                 "monthly_traffic_gb": 1024, "traffic_calc": "both",
                 "device": 1, "monitor": 1, "customer": 1, "reset_monthly": True},
     "response": {"id": 1, "service_code": "S100", "status": "active"}},
    {"method": "GET", "path": "/api/public/v1/services/", "permission": "services.read",
     "title_fa": "لیست سرویس‌ها", "title_en": "List services", "request": None,
     "response": {"count": 1, "next": None, "previous": None, "results": []}},
    {"method": "PATCH", "path": "/api/public/v1/services/{service_code}/", "permission": "services.write",
     "title_fa": "ویرایش سرویس", "title_en": "Update service",
     "request": {"bandwidth_mbps": 200}, "response": {"service_code": "S100"}},
    {"method": "POST", "path": "/api/public/v1/services/{service_code}/add-traffic/",
     "permission": "services.add_traffic", "title_fa": "اضافه کردن ترافیک (خرید جدید)",
     "title_en": "Add traffic (new purchase)", "request": {"gb": 100},
     "response": {"id": 1, "gb": 100, "display": {"value": 100, "unit": "GB"}, "source": "api"}},
    {"method": "POST", "path": "/api/public/v1/services/{service_code}/limit/",
     "permission": "services.control", "title_fa": "محدودسازی دستی سرویس",
     "title_en": "Manually limit service", "request": {},
     "response": {"service_code": "S100", "status": "limited", "execution_status": "success"}},
    {"method": "POST", "path": "/api/public/v1/services/{service_code}/block/",
     "permission": "services.control", "title_fa": "مسدودسازی دستی سرویس",
     "title_en": "Manually block service", "request": {},
     "response": {"service_code": "S100", "status": "blocked", "execution_status": "success"}},
    {"method": "POST", "path": "/api/public/v1/services/{service_code}/unlimit/",
     "permission": "services.control", "title_fa": "رفع محدودی دستی سرویس",
     "title_en": "Manually unlimit service", "request": {},
     "response": {"service_code": "S100", "status": "active", "execution_status": "success"}},
    {"method": "POST", "path": "/api/public/v1/services/{service_code}/unblock/",
     "permission": "services.control", "title_fa": "رفع مسدودی دستی سرویس",
     "title_en": "Manually unblock service", "request": {},
     "response": {"service_code": "S100", "status": "active", "execution_status": "success"}},
    {"method": "GET", "path": "/api/public/v1/charts/?service=&customer=&range=30d",
     "permission": "charts.read", "title_fa": "داده نمودار", "title_en": "Chart data",
     "request": None, "response": {"labels": [], "series": [{"name": "total", "data": [], "data_gb": [], "display_data": [], "unit": "GB"}]}},
    {"method": "GET", "path": "/api/public/v1/purchases/?service=&customer=",
     "permission": "purchases.read", "title_fa": "ترافیک‌های خریداری‌شده",
     "title_en": "Purchased traffic", "request": None,
     "response": {"count": 0, "next": None, "previous": None, "results": []}},
]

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
        "base_url": "/api/public/v1/",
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
