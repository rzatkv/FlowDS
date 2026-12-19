# FlowDS Backend

Django + DRF + MySQL 9 + Redis + Celery. Staff API `/api/v1/`, public web-service API
`/api/public/v1/` with `Authorization: Bearer <token>`.

Traffic is in **gigabytes** (1 GB = 1024³ bytes): services accept
`monthly_traffic_gb` (fractional allowed) and expose `monthly_traffic_gb`,
`used_gb`, `remaining_gb` plus `monthly_display`/`used_display`/`remaining_display`
`{value, unit}` with unit `MB` under 1 GB, else `GB`. Add-traffic (staff and
public) accepts `{"gb": <number>}`; purchase logs expose `gb` + `display`.
Stats cards/charts carry `gb`/`data_gb` + unit hints; reports show GB, MB when
under 1 GB. Bytes fields remain for compatibility; NfSen collection and storage
stay in bytes internally.

## Local run (SQLite for development only)
```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
FLOWDS_DB_ENGINE=sqlite FLOWDS_REDIS_CACHE=0 .venv/bin/python manage.py migrate
FLOWDS_DB_ENGINE=sqlite FLOWDS_REDIS_CACHE=0 .venv/bin/python manage.py createsuperuser
FLOWDS_DB_ENGINE=sqlite FLOWDS_REDIS_CACHE=0 .venv/bin/python manage.py runserver
```

## Production
Set env from `.env.example` (MySQL 9, Redis, SECRET_KEY, allowed hosts), then:
```bash
.venv/bin/python manage.py migrate
.venv/bin/gunicorn config.wsgi:application --bind 127.0.0.1:8000 --no-server-header
.venv/bin/celery -A config worker -l info
.venv/bin/celery -A config beat -l info
```
Nginx in front with `server_tokens off`; Angular static served by Nginx.

## Tests
```bash
FLOWDS_DB_ENGINE=sqlite FLOWDS_REDIS_CACHE=0 FLOWDS_CELERY_EAGER=1 .venv/bin/python -W error manage.py test tests
```


## Staff session + Shamsi calendar

- `session_hours` in `GET/PATCH /api/v1/settings/` (integer 1..720, default 168):
  staff session lifetime. Refresh token lives `session_hours`, access token
  `min(session_hours, 12h)`; changing it applies to new logins. Refresh keeps
  the absolute session end set at login.
- `GET /api/v1/calendar/?year=<jalali>&month=<1-12>` — Shamsi month grid with
  Iranian occasions (fixed Jalali exact; lunar Hijri tabular, marked
  `approximate`) merged with custom events. Permission `calendar.read`.
- `GET /api/v1/calendar/convert/?jalali=1405/09/28` or `?gregorian=2026-12-19`.
- CRUD `/api/v1/calendar/events/` — `{title_fa,title_en,jalali_date|date,
  description,is_holiday,repeat_yearly,created_by}`, filters `year`/`month`
  (Jalali) and `search`; `calendar.read` / `calendar.write` permissions.
- API datetimes stay ISO UTC (frontend renders Jalali); report dates are
  Shamsi in Persian reports and Gregorian in English reports.

## Languages (i18n)

- 8 UI languages: `fa` فارسی (RTL), `en` English, `zh` 中文, `ja` 日本語,
  `ko` 한국어, `ar` العربية (RTL), `ru` Русский, `fr` Français.
  Settings `language` (default UI language) accepts these 8 only.
- `GET /api/v1/i18n/languages/` → `[{code,name_native,name_en,rtl}]`.
- `GET /api/v1/i18n/{lang}/` → `{language, overrides:{key:value}}` — editable
  translation overrides the frontend applies over its bundled defaults.
  Language list and overrides are readable by any authenticated staff member.
- `PATCH /api/v1/i18n/{lang}/` with `{"overrides":{key:value|null}}` upserts
  overrides (null deletes one); requires the `i18n.write` staff permission
  (`i18n.read`/`i18n.write` in the permission catalog), validates language,
  key format/length and value length, and is admin-logged.
- Reports and API-docs PDF are generated in Persian/English; requesting
  zh/ja/ko/ar/ru/fr falls back to English.
- Error/notification messages follow `Accept-Language`
  (fa/en/zh/ja/ko/ar/ru/fr, default fa): body `{detail, code, fields}` with a
  stable `code` across languages (catalog in `core/messages.py`).
