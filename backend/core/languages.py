"""Supported UI languages (Reza, 2026-12-19): fa, en, zh, ja, ko, ar, ru, fr."""

LANGUAGES = [
    {"code": "fa", "name_native": "فارسی", "name_en": "Persian", "rtl": True},
    {"code": "en", "name_native": "English", "name_en": "English", "rtl": False},
    {"code": "zh", "name_native": "中文", "name_en": "Chinese", "rtl": False},
    {"code": "ja", "name_native": "日本語", "name_en": "Japanese", "rtl": False},
    {"code": "ko", "name_native": "한국어", "name_en": "Korean", "rtl": False},
    {"code": "ar", "name_native": "العربية", "name_en": "Arabic", "rtl": True},
    {"code": "ru", "name_native": "Русский", "name_en": "Russian", "rtl": False},
    {"code": "fr", "name_native": "Français", "name_en": "French", "rtl": False},
]
LANGUAGE_CODES = [item["code"] for item in LANGUAGES]
LANGUAGE_CHOICES = [(code, code) for code in LANGUAGE_CODES]
