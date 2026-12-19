"""FlowDS production settings wrapper.

Installed by installation/install.sh next to manage.py as
``flowds_prod_settings.py`` and selected with
DJANGO_SETTINGS_MODULE=flowds_prod_settings. It imports the project
settings unchanged and only adds production static/media locations,
so collectstatic works without modifying the backend source.
"""
import os

from config.settings import *  # noqa: F401,F403

if "django.contrib.staticfiles" not in INSTALLED_APPS:  # noqa: F405
    INSTALLED_APPS = [*INSTALLED_APPS, "django.contrib.staticfiles"]  # noqa: F405

STATIC_ROOT = os.environ.get("FLOWDS_STATIC_ROOT", "/opt/flowds/static")
MEDIA_URL = "/uploads/"
MEDIA_ROOT = os.environ.get("FLOWDS_MEDIA_ROOT", "/var/lib/flowds/media")
