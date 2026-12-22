# FlowDS Backend

Django + DRF + MySQL 9 + Redis + Celery. Staff API `/api/v1/`, public web-service API
`/api/v1/` with `Authorization: Bearer <token>`.

Traffic is in **GiB** (1 GiB = 1024³ bytes; the `*_gb` field names are kept):
services accept `monthly_traffic_gb` (fractional allowed) and expose
`monthly_traffic_gb`, `used_gb`, `remaining_gb` plus
`monthly_display`/`used_display`/`remaining_display` `{value, unit}` with
binary NetFlow-style units `B`/`MiB`/`GiB`/`TiB` (1024 GiB = 1 TiB): at least
1 GiB shows GiB/TiB, below 1 GiB down to 1 MiB shows MiB, and below 1 MiB
shows exact whole bytes.
Add-traffic (staff and public) accepts `{"gb": <number>}` (GiB); purchase logs
expose `gb` + `display`. Stats cards/charts carry `gb`/`data_gb` + unit hints.
Bytes fields remain for compatibility; NfSen collection, calculation and
storage stay in exact raw bytes internally, with no rounding. Used and
remaining are always reported separately (`used_bytes`/`used_display` and
`remaining_bytes`/`remaining_display`).

## Service periods, renewal, manual reset, end

- `reset_mode`: `jalali_monthly` (reset on the 1st of the Jalali month),
  `billing` (customer billing period; only this mode requires both
  `starts_at` and `ends_at`, reset exactly at `ends_at` whatever the
  period length) or `none` (never auto-reset). In `jalali_monthly` and
  `none` both dates are optional and `ends_at` may be empty, with no
  automatic expiry block; if `ends_at` is set in any of the three
  modes, the automatic block at `ends_at` applies. `reset_monthly` is a legacy alias kept in sync; send only
  `reset_mode` in new requests.
- At every reset moment the system first collects from NfSen and records the
  baseline, and only then resets. If NfSen does not answer, the reset is
  postponed to the next tick (a registered renewal stays pending); no
  baseline is ever guessed.
- Renewal registers the next period (`next_starts_at`/`next_ends_at`) and
  never moves or prevents the current due reset/block; at `ends_at` the
  billing traffic resets and the new period applies. Editing the current
  `ends_at` does move the due moment.
- At `ends_at` with no registered renewal the system itself blocks the
  service in all three modes (`expiry_blocked`). Renewal after that
  expiry-block collects first, resets traffic, unblocks immediately and
  starts the new period at the renewal moment (blocked days do not count).
  A manual block is never auto-restored by renewal or manual reset, although
  the traffic reset still applies to it.
- Renewal result is precise: `pending` only when the current `ends_at` is
  in the future and the service is not expiry-blocked -- the next period is
  registered only, applied at `ends_at`, the due reset/block are unchanged,
  and `next_ends_at` is required and must be after the next period start.
  `applied` when `ends_at` is empty, already passed, or the service is
  expiry-blocked -- immediate (collect first, traffic reset, expiry unblock
  if expiry-blocked; a manual block stays) and `next_ends_at` is optional.
  The renewal condition is exact: a renewal is applied if and only if ends_at is empty, or ends_at <= now, or expiry_blocked=true; otherwise, when ends_at is in the future and expiry_blocked is not true, the renewal is pending, and the pending renewal is applied at ends_at.
- Statuses: `active`, `limited`, `blocked`, `inactive`, `ended`, `deleted`.
  `ended` is manual/API only: it runs the device teardown shell
  (`ended_shell`); success becomes `deleted`, failure stays `ended` for
  retry. Deleted services are excluded from the default list and reachable
  with `status=deleted`. No traffic is collected for blocked, ended, deleted
  or inactive services; limited services still collect.
- Staff actions (by id): `POST /api/v1/services/{id}/renew/`
  `{next_starts_at, next_ends_at}`, `POST .../reset-traffic/` (manual reset:
  collect at this moment first, then zero usage, clear purchased extra
  traffic and lift any limit; dates and pending renewal untouched; NfSen
  failure returns `collect_failed` and nothing resets), `POST .../end/`.
- Public web-service read-only lists (`services.read`, safe fields only,
  never IP/SSH details, credentials or the NfSen key/domain):
  `GET /api/v1/devices/` (`id,name,model,hostname,os_version`) and
  `GET /api/v1/monitors/`
  (`id,device_name,collect_interval_minutes,last_test_ok,last_collected_at`)
  -- the numeric `device`/`monitor` ids for create-service come from these.
  A monitor has no link to a device in the model: `device_name` is only the
  NfSen source-name label, and the monitor is always selected separately per
  service, independently of the device -- pick the monitor whose NfSen
  source (`device_name`) matches the router.
- Public create-service (`POST /api/v1/services/`): `device` and `monitor`
  are both required numeric ids (from `GET /api/v1/devices/` and
  `GET /api/v1/monitors/`); `customer` is optional and may be `null`, and
  when sent it must be the numeric internal customer id (the `id` from
  `GET /api/v1/customers/` or the exists response), not `customer_code`.
  `customer_code` is used in URLs, filters, the exists check and charts.
- Public web-service customer-existence check (`customers.read`):
  `GET /api/v1/customers/exists/` with exactly one of `customer_code`
  (exact), `email` (case-insensitive, stripped) or `phone` (exact after
  Persian/Arabic digits become Latin and spaces are removed on both
  sides); none/multiple/empty returns 400 `customer_lookup_invalid`.
  The response is `{"exists": true, "customer": {"id", "customer_code",
  "full_name"}}` or `{"exists": false, "customer": null}` -- email,
  phone and company name are never returned. The public web service
  has 19 methods in total. Service usage: `GET /api/v1/services/{service_code}/usage/` (`services.read`) returns quota/extra/total/used/remaining in bytes+GiB+display and percent used; chart data per service is `GET /api/v1/charts/?service={service_code}` (`charts.read`). GET /api/v1/services/{service_code}/usage/ requires only the services.read permission; charts.read is only for GET /api/v1/charts/ and is not required for usage. Customer creation stores `phone` exactly as
  given, with no normalization on save; only the exists check normalizes
  both the stored and the queried value (Persian/Arabic digits to Latin,
  spaces removed) before the exact comparison.
- Public add-traffic: `gb` may be decimal; `bytes` must be a positive
  integer and decimal `bytes` are rejected (`traffic_amount_invalid`).
  If both gb and bytes are sent together, no error is returned for sending both: gb wins and bytes is ignored entirely and is never validated, even if bytes is decimal or otherwise invalid.
  Retry-safe: send a stable `idempotency_key` (body or `Idempotency-Key`
  header, 1-128 chars of `[A-Za-z0-9._:-]`); the same key + service +
  amount returns the original purchase with 200 and adds nothing, the same
  key with a different service/amount returns 409 `idempotency_conflict`,
  an invalid key 400 `idempotency_key_invalid`. No key = legacy behaviour.
  The staff add-traffic endpoint honours the same key.
- Public charts and purchases: the `service` (service code) and `customer`
  (customer code) filters combine with AND and neither takes priority;
  an unknown service or customer code returns an empty result.
  With kind=monitor there is one cumulative series per monitor, named by
  its device_name, and it combines with AND with the service and customer
  filters; kind=total is a single cumulative series and kind=daily is
  per-day.
- FlowDS is autods-api: the same system and the same API. The base
  address is the panel domain plus /api/v1/ (for example
  https://autods.mirrorservice.ir/api/v1/), and clients such as the WHMCS
  module must keep the API base address as a settings field, never
  hard-coded.
- Public web-service actions (by service code, Bearer token):
  `POST /api/v1/services/{service_code}/renew/` (`services.write`),
  `.../end/`, `.../limit/', `.../block/`, `.../unlimit/`,
  `.../unblock/` (`services.control`), `.../add-traffic/`
  (`services.add_traffic`).
  In-panel docs, fa/en PDF and the Postman file are generated from
  `core/docs_data.py`.
- Selectable web-service role permissions in the panel are the eight
  codes the public methods require (`customers.read`,
  `customers.write`, `services.read`, `services.write`,
  `services.add_traffic`, `services.control`, `charts.read`,
  `purchases.read`). `traffic.read` is legacy and unused: no method
  requires it and it is not selectable for new roles, but backend
  validation still accepts it so existing roles/keys holding it
  validate and can be edited.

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
.venv/bin/gunicorn config.wsgi:application --bind 127.0.0.1:8001 --no-server-header
# Production runs three separate workers (systemd: flowds-celery,
# flowds-scheduler, flowds-alerts) so the 1-second dispatch tick is
# never starved by collection/alert SSH/SMTP work. Manual equivalent:
.venv/bin/celery -A config.celery:app worker -l info --concurrency=2 --prefetch-multiplier=1 --hostname=collect@%h -Q collect
.venv/bin/celery -A config.celery:app worker -l info --concurrency=1 --prefetch-multiplier=1 --hostname=scheduler@%h -Q scheduler
.venv/bin/celery -A config.celery:app worker -l info --concurrency=1 --prefetch-multiplier=1 --hostname=alerts@%h -Q alerts
.venv/bin/celery -A config.celery:app beat -l info
```
Nginx in front with `server_tokens off`; Angular static served by Nginx.
Production installs use `installation/install.sh` (see `../INSTALL.fa.md`):
English-only ticking-step terminal output, package output in
`/var/log/flowds-install.log`, server time zone `Asia/Tehran` with NTP, and
update/repair by fetching the freshest installer then running it with
`--repair`. Login captcha: Google and custom captcha can both be enabled at
once, and the custom captcha accepts Persian/Arabic digits.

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
