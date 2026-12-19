"""Shamsi (Jalali) calendar data: month grid, Iranian occasions, conversion.

Fixed Jalali occasions are exact. Lunar (Hijri) occasions are computed with
the tabular Islamic calendar and marked ``approximate`` — Iran's official
lunar holidays follow moon sighting and may differ by one day.
"""
import datetime

import jdatetime
from django.utils import timezone

MONTHS_FA = ["فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور",
             "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند"]
MONTHS_EN = ["Farvardin", "Ordibehesht", "Khordad", "Tir", "Mordad", "Shahrivar",
             "Mehr", "Aban", "Azar", "Dey", "Bahman", "Esfand"]
# jdatetime weekday(): Saturday=0 .. Friday=6
WEEKDAYS_FA = ["شنبه", "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه"]
WEEKDAYS_EN = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]

# (jalali month, day) -> [(title_fa, title_en, is_holiday)]
FIXED_OCCASIONS = {
    (1, 1): [("عید نوروز", "Nowruz", True)],
    (1, 2): [("عید نوروز", "Nowruz", True)],
    (1, 3): [("عید نوروز", "Nowruz", True)],
    (1, 4): [("عید نوروز", "Nowruz", True)],
    (1, 12): [("روز جمهوری اسلامی ایران", "Islamic Republic Day", True)],
    (1, 13): [("روز طبیعت", "Nature Day (Sizdah Bedar)", True)],
    (2, 2): [("سالروز تأسیس سپاه پاسداران", "IRGC Establishment Day", False)],
    (3, 3): [("فتح خرمشهر", "Liberation of Khorramshahr", False)],
    (3, 14): [("رحلت امام خمینی", "Demise of Imam Khomeini", True)],
    (3, 15): [("قیام 15 خرداد", "15 Khordad Uprising", True)],
    (7, 7): [("روز آتش‌نشانی و ایمنی", "Firefighting and Safety Day", False)],
    (8, 13): [("روز دانش‌آموز", "Students Day", False)],
    (9, 16): [("روز دانشجو", "University Students Day", False)],
    (10, 9): [("روز بصیرت", "Basirat Day", False)],
    (11, 12): [("بازگشت امام خمینی به ایران", "Return of Imam Khomeini", False)],
    (11, 22): [("پیروزی انقلاب اسلامی", "Islamic Revolution Victory Day", True)],
    (12, 15): [("روز درختکاری", "Arbor Day", False)],
    (12, 29): [("ملی شدن صنعت نفت ایران", "Oil Nationalization Day", True)],
}

# (hijri month, day) -> [(title_fa, title_en, is_holiday)] ; day 0 = last day of month
LUNAR_OCCASIONS = {
    (1, 9): [("تاسوعای حسینی", "Tasua", True)],
    (1, 10): [("عاشورای حسینی", "Ashura", True)],
    (2, 20): [("اربعین حسینی", "Arbaeen", True)],
    (2, 28): [("رحلت پیامبر اکرم و شهادت امام حسن مجتبی",
               "Demise of the Prophet and Martyrdom of Imam Hassan", True)],
    (2, 0): [("شهادت امام رضا", "Martyrdom of Imam Reza", True)],
    (3, 8): [("شهادت امام حسن عسکری", "Martyrdom of Imam Hassan Askari", True)],
    (3, 17): [("میلاد پیامبر اکرم و امام جعفر صادق",
               "Birth of the Prophet and Imam Jafar Sadegh", True)],
    (6, 3): [("شهادت حضرت فاطمه زهرا", "Martyrdom of Fatimah al-Zahra", True)],
    (7, 13): [("میلاد امام علی", "Birth of Imam Ali", True)],
    (7, 27): [("مبعث پیامبر اکرم", "Mab'ath of the Prophet", True)],
    (8, 15): [("میلاد امام مهدی", "Birth of Imam Mahdi", True)],
    (9, 21): [("شهادت امام علی", "Martyrdom of Imam Ali", True)],
    (10, 1): [("عید سعید فطر", "Eid al-Fitr", True)],
    (10, 2): [("تعطیل به مناسبت عید فطر", "Eid al-Fitr Holiday", True)],
    (10, 25): [("شهادت امام جعفر صادق", "Martyrdom of Imam Jafar Sadegh", True)],
    (12, 10): [("عید سعید قربان", "Eid al-Adha", True)],
    (12, 18): [("عید سعید غدیر خم", "Eid al-Ghadir", True)],
}


def _gregorian_to_hijri_tabular(day):
    """Tabular (arithmetic) Islamic date for a Gregorian date -> (y, m, d, month_length)."""
    jd = day.toordinal() + 1721425  # Julian day number (noon-based approximation is fine here)
    # Kuwaiti algorithm
    l = jd - 1948440 + 10632
    n = (l - 1) // 10631
    l = l - 10631 * n + 354
    j = ((10985 - l) // 5316) * ((50 * l) // 17719) + (l // 5670) * ((43 * l) // 15238)
    l = l - ((30 - j) // 15) * ((17719 * j) // 50) - (j // 16) * ((15238 * j) // 43) + 29
    month = (24 * l) // 709
    day_h = l - (709 * month) // 24
    year = 30 * n + j - 30
    # tabular month length: odd months 30, even 29 (month 12: 30 in leap years)
    if month == 12:
        month_length = 30 if ((11 * year + 14) % 30) < 11 else 29
    else:
        month_length = 30 if month % 2 == 1 else 29
    return year, month, day_h, month_length


def occasions_for(jalali_day):
    """Occasions for a jdatetime.date -> list of dicts."""
    out = []
    for title_fa, title_en, holiday in FIXED_OCCASIONS.get((jalali_day.month, jalali_day.day), []):
        out.append({"title_fa": title_fa, "title_en": title_en,
                    "is_holiday": holiday, "approximate": False})
    gregorian = jalali_day.togregorian()
    _year, h_month, h_day, h_len = _gregorian_to_hijri_tabular(gregorian)
    lunar = list(LUNAR_OCCASIONS.get((h_month, h_day), []))
    if h_day == h_len:
        lunar += LUNAR_OCCASIONS.get((h_month, 0), [])
    for title_fa, title_en, holiday in lunar:
        out.append({"title_fa": title_fa, "title_en": title_en,
                    "is_holiday": holiday, "approximate": True})
    return out


def month_days_count(year, month):
    if month <= 6:
        return 31
    if month <= 11:
        return 30
    return 30 if jdatetime.date(year, 12, 1).isleap() else 29


def today_jalali():
    local = timezone.localtime(timezone.now())
    return jdatetime.date.fromgregorian(date=local.date())


def month_grid(year, month):
    today = today_jalali()
    first = jdatetime.date(year, month, 1)
    days = []
    for day in range(1, month_days_count(year, month) + 1):
        jd = jdatetime.date(year, month, day)
        gd = jd.togregorian()
        weekday = jd.weekday()  # Saturday=0 .. Friday=6
        days.append({
            "day": day,
            "jalali": f"{year:04d}/{month:02d}/{day:02d}",
            "gregorian": gd.isoformat(),
            "weekday": weekday,
            "weekday_name_fa": WEEKDAYS_FA[weekday],
            "weekday_name_en": WEEKDAYS_EN[weekday],
            "is_today": jd == today,
            "is_friday": weekday == 6,
            "occasions": occasions_for(jd),
        })
    return {
        "year": year,
        "month": month,
        "month_name_fa": MONTHS_FA[month - 1],
        "month_name_en": MONTHS_EN[month - 1],
        "first_weekday": first.weekday(),
        "today": {"jalali": f"{today.year:04d}/{today.month:02d}/{today.day:02d}",
                  "gregorian": today.togregorian().isoformat()},
        "days": days,
    }


def convert(jalali=None, gregorian=None):
    if jalali:
        parts = jalali.replace("-", "/").split("/")
        if len(parts) != 3:
            raise ValueError("jalali")
        jd = jdatetime.date(int(parts[0]), int(parts[1]), int(parts[2]))
        gd = jd.togregorian()
    else:
        gd = datetime.date.fromisoformat(gregorian)
        jd = jdatetime.date.fromgregorian(date=gd)
    weekday = jd.weekday()
    return {
        "jalali": f"{jd.year:04d}/{jd.month:02d}/{jd.day:02d}",
        "gregorian": gd.isoformat(),
        "weekday": weekday,
        "weekday_name_fa": WEEKDAYS_FA[weekday],
        "weekday_name_en": WEEKDAYS_EN[weekday],
        "month_name_fa": MONTHS_FA[jd.month - 1],
        "month_name_en": MONTHS_EN[jd.month - 1],
        "occasions": occasions_for(jd),
    }


def format_report_date(value, lang):
    """Report date cell: Shamsi in fa, Gregorian in en (Asia/Tehran local)."""
    if value is None:
        return ""
    if isinstance(value, datetime.datetime):
        local = timezone.localtime(value) if timezone.is_aware(value) else value
        day = local.date()
    else:
        day = value
    if lang == "fa":
        jd = jdatetime.date.fromgregorian(date=day)
        return f"{jd.year:04d}/{jd.month:02d}/{jd.day:02d}"
    return day.isoformat()
