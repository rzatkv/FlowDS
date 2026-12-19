"""FlowDS settings. Production: MySQL 9+, Redis, gunicorn behind Nginx.

Run gunicorn with --no-server-header so no server identity is exposed, e.g.
  gunicorn config.wsgi:application --bind 127.0.0.1:8000 --no-server-header
Nginx should also set server_tokens off. All secrets come from the environment.
"""
import os
from datetime import timedelta
from pathlib import Path

import pymysql

pymysql.install_as_MySQLdb()

BASE_DIR = Path(__file__).resolve().parent.parent


def env(name, default=""):
    return os.environ.get(name, default)


def env_bool(name, default=False):
    return env(name, "1" if default else "0").lower() in ("1", "true", "yes", "on")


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
CELERY_TIMEZONE = "Asia/Tehran"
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
    "monthly-reset-check": {"task": "core.tasks.monthly_reset", "schedule": 3600.0,
                            "options": {"expires": 3500.0}},
}
# The 1-second dispatch check must never wait in line behind a collection
# that takes minutes: scheduler tasks run on their own queue/worker
# (flowds-scheduler), collections on theirs (flowds-celery). Sharing one
# queue made the exact interval slip whenever a collection ran long.
CELERY_TASK_ROUTES = {
    "core.tasks.collect_monitor_task": {"queue": "collect"},
    "core.tasks.collect_due_monitors": {"queue": "scheduler"},
    "core.tasks.evaluate_alerts": {"queue": "scheduler"},
    "core.tasks.monthly_reset": {"queue": "scheduler"},
}

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 8}},
]
LANGUAGE_CODE = "fa"
TIME_ZONE = "Asia/Tehran"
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
                "use_tls": env_bool("FLOWDS_EMAIL_TLS", True)},
}}
DEFAULT_FROM_EMAIL = env("FLOWDS_EMAIL_FROM", "FlowDS <no-reply@localhost>")

LOGGING = {"version": 1, "disable_existing_loggers": False,
           "handlers": {"console": {"class": "logging.StreamHandler"}},
           "root": {"handlers": ["console"], "level": env("FLOWDS_LOG_LEVEL", "INFO")}}
