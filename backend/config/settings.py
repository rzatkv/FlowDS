"""FlowDS settings. Production: MySQL 9+, Redis, gunicorn behind Nginx.

Run gunicorn with --no-server-header so no server identity is exposed, e.g.
  gunicorn config.wsgi:application --bind 127.0.0.1:8000 --no-server-header
Nginx should also set server_tokens off. All secrets come from the environment.
"""
import os
import time
from datetime import timedelta
from pathlib import Path
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import pymysql

pymysql.install_as_MySQLdb()

BASE_DIR = Path(__file__).resolve().parent.parent


def env(name, default=""):
    return os.environ.get(name, default)


def env_bool(name, default=False):
    return env(name, "1" if default else "0").lower() in ("1", "true", "yes", "on")


# One clock for the whole platform: Asia/Tehran. The installer sets the
# server zone + NTP sync to match; pinning it here too (and in the
# process TZ) means the panel shows Tehran time even on a server whose
# system zone was left on something else. FLOWDS_TIME_ZONE may override
# it, but an unknown zone falls back to Tehran instead of breaking.
TIME_ZONE = env("FLOWDS_TIME_ZONE", "Asia/Tehran") or "Asia/Tehran"
try:
    ZoneInfo(TIME_ZONE)
except (ZoneInfoNotFoundError, ValueError):
    TIME_ZONE = "Asia/Tehran"
os.environ["TZ"] = TIME_ZONE
if hasattr(time, "tzset"):
    time.tzset()

SECRET_KEY = env("FLOWDS_SECRET_KEY", "dev-only-change-me-in-production-0123456789abcdef")
DEBUG = env_bool("FLOWDS_DEBUG", False)
ALLOWED_HOSTS = [h for h in env("FLOWDS_ALLOWED_HOSTS", "localhost,127.0.0.1").split(",") if h]

INSTALLED_APPS = [
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "corsheaders",
    "rest_framework",
    "rest_framework_simplejwt",
    "core",
]
MIDDLEWARE = [
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "core.middleware.SecurityHeadersMiddleware",
]
ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"
TEMPLATES = [{"BACKEND": "django.template.backends.django.DjangoTemplates", "DIRS": [], "APP_DIRS": True,
              "OPTIONS": {"context_processors": []}}]

if env("FLOWDS_DB_ENGINE", "mysql") == "sqlite":
    DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3",
                             "NAME": env("FLOWDS_SQLITE_PATH", str(BASE_DIR / "db.sqlite3"))}}
else:
    DATABASES = {"default": {
        "ENGINE": "django.db.backends.mysql",
        "NAME": env("FLOWDS_DB_NAME", "flowds"),
        "USER": env("FLOWDS_DB_USER", "flowds"),
        "PASSWORD": env("FLOWDS_DB_PASSWORD", ""),
        "HOST": env("FLOWDS_DB_HOST", "127.0.0.1"),
        "PORT": env("FLOWDS_DB_PORT", "3306"),
        "OPTIONS": {"charset": "utf8mb4"},
    }}

REDIS_URL = env("FLOWDS_REDIS_URL", "redis://127.0.0.1:6379/0")
if env_bool("FLOWDS_REDIS_CACHE", True):
    CACHES = {"default": {"BACKEND": "django.core.cache.backends.redis.RedisCache",
                          "LOCATION": REDIS_URL,
                          "OPTIONS": {"socket_connect_timeout": 1, "socket_timeout": 1}}}
else:
    CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}

CELERY_BROKER_URL = env("FLOWDS_CELERY_BROKER_URL", REDIS_URL)
CELERY_RESULT_BACKEND = env("FLOWDS_CELERY_RESULT_BACKEND", REDIS_URL)
CELERY_TASK_ALWAYS_EAGER = env_bool("FLOWDS_CELERY_EAGER", False)
CELERY_TIMEZONE = TIME_ZONE
CELERY_BEAT_SCHEDULE = {
    # Check every second (cheap query) so whatever interval the admin set
    # (1, 3, 7, ... minutes) is dispatched at that exact minute; a 60s tick
    # added up to a minute to every interval.
    # expires: a tick that could not run in time is dropped, never queued
    # up behind a long collection to fire late in a burst.
    "collect-due-monitors": {"task": "core.tasks.collect_due_monitors", "schedule": 1.0,
                             "options": {"expires": 2.0}},
    "evaluate-alerts": {"task": "core.tasks.evaluate_alerts", "schedule": 60.0,
                        "options": {"expires": 55.0}},
    # Every minute: billing reset / renewal / expiry block must land on
    # the exact ends_at datetime (Asia/Tehran), and the Jalali monthly
    # reset on the 1st. Cheap when nothing is due.
    "service-periods-check": {"task": "core.tasks.process_periods_task",
                              "schedule": 60.0, "options": {"expires": 55.0}},
}
# The 1-second dispatch tick must never wait in line behind anything
# slow, or the admin's exact collect interval (1, 3, 7, ... minutes)
# slips. Three queues, three workers:
#   scheduler (flowds-scheduler, 1 thread): ONLY the dispatch tick.
#     Alert evaluation used to share this queue/thread: its SSH/SMTP
#     work starved the tick (expires=2), so ticks were dropped and
#     collection ran late no matter what interval the admin set.
#   collect   (flowds-celery): the collections themselves (NfSen batch
#     HTTP can take minutes on a cold cache).
#   alerts    (flowds-alerts, 1 thread): alert evaluation (SSH limit/
#     block shells, SMTP, SMS) and the Jalali monthly reset (SSH
#     restore shells) — heavy, and never allowed to delay dispatch.
# Task priorities (Redis broker steps: 0 = highest, 9 = lowest) order
# work inside each queue on top of the separate queues/workers.
CELERY_BROKER_TRANSPORT_OPTIONS = {
    "priority_steps": [0, 3, 6, 9],
    "queue_order_strategy": "priority",
}
CELERY_TASK_DEFAULT_PRIORITY = 6
CELERY_TASK_ROUTES = {
    "core.tasks.collect_monitor_task": {"queue": "collect", "priority": 6},
    "core.tasks.collect_due_monitors": {"queue": "scheduler", "priority": 0},
    "core.tasks.evaluate_alerts": {"queue": "alerts", "priority": 3},
    "core.tasks.monthly_reset": {"queue": "alerts", "priority": 3},
    "core.tasks.process_periods_task": {"queue": "alerts", "priority": 3},
}
# Prefetch 1: a worker must never reserve tasks it is not running yet.
# The default prefetch (4 x concurrency) pulled queued ticks/alerts
# into a busy worker's local buffer, bypassing queue priority and
# letting them expire unseen while another worker sat idle. The systemd
# units pass --prefetch-multiplier=1 as well.
CELERY_WORKER_PREFETCH_MULTIPLIER = 1
# No task may run forever: a hung SSH/SMTP/NfSen call must not pin a
# worker thread (the dispatch tick above all). These are the global
# backstop; core.tasks sets tighter per-task limits.
CELERY_TASK_SOFT_TIME_LIMIT = 1740
CELERY_TASK_TIME_LIMIT = 1800
CELERY_BROKER_CONNECTION_RETRY_ON_STARTUP = True

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 8}},
]
LANGUAGE_CODE = "fa"
# TIME_ZONE is defined near the top (one zone for Django, Celery, logs).
USE_I18N = True
USE_TZ = True
STATIC_URL = "static/"
MEDIA_URL = "/uploads/"
MEDIA_ROOT = os.environ.get("FLOWDS_MEDIA_ROOT", str(BASE_DIR / "media"))
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

CORS_ALLOWED_ORIGINS = [o for o in env("FLOWDS_CORS_ORIGINS", "").split(",") if o]
CORS_ALLOW_ALL_ORIGINS = env_bool("FLOWDS_CORS_ALLOW_ALL", DEBUG)

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ("rest_framework_simplejwt.authentication.JWTAuthentication",),
    "DEFAULT_PERMISSION_CLASSES": ("rest_framework.permissions.IsAuthenticated",),
    "DEFAULT_PAGINATION_CLASS": "core.pagination.StandardPagination",
    "PAGE_SIZE": 20,
    "URL_FORMAT_OVERRIDE": None,
    "EXCEPTION_HANDLER": "core.exceptions.flowds_exception_handler",
    "DEFAULT_THROTTLE_RATES": {"auth": env("FLOWDS_THROTTLE_AUTH", "30/min"),
                               "public_api": env("FLOWDS_THROTTLE_PUBLIC", "300/min")},
}
SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(hours=int(env("FLOWDS_ACCESS_HOURS", "12"))),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=int(env("FLOWDS_REFRESH_DAYS", "7"))),
}

SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "same-origin"
X_FRAME_OPTIONS = "DENY"
SESSION_COOKIE_HTTPONLY = True
CSRF_COOKIE_HTTPONLY = True
if not DEBUG:
    SESSION_COOKIE_SECURE = env_bool("FLOWDS_COOKIE_SECURE", True)
    CSRF_COOKIE_SECURE = env_bool("FLOWDS_COOKIE_SECURE", True)
    SECURE_HSTS_SECONDS = int(env("FLOWDS_HSTS_SECONDS", "0"))

_email_host = env("FLOWDS_EMAIL_HOST", "")
MAILERS = {"default": {
    "BACKEND": env("FLOWDS_EMAIL_BACKEND",
                   "django.core.mail.backends.smtp.EmailBackend" if _email_host
                   else "django.core.mail.backends.console.EmailBackend"),
    "OPTIONS": {"host": _email_host or "localhost",
                "port": int(env("FLOWDS_EMAIL_PORT", "587")),
                "username": env("FLOWDS_EMAIL_USER", ""),
                "password": env("FLOWDS_EMAIL_PASSWORD", ""),
                "use_tls": env_bool("FLOWDS_EMAIL_TLS", True),
                # Without a timeout a dead SMTP server hangs the sender
                # forever (alert evaluation, password reset). Bound it
                # like the SMS (15s) and NfSen HTTP calls.
                "timeout": max(1, int(env("FLOWDS_EMAIL_TIMEOUT", "15")))},
}}
DEFAULT_FROM_EMAIL = env("FLOWDS_EMAIL_FROM", "FlowDS <no-reply@localhost>")

LOGGING = {"version": 1, "disable_existing_loggers": False,
           "handlers": {"console": {"class": "logging.StreamHandler"}},
           "root": {"handlers": ["console"], "level": env("FLOWDS_LOG_LEVEL", "INFO")}}
