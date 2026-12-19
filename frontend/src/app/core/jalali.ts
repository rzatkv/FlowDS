import { toJalaali, toGregorian, jalaaliMonthLength, isLeapJalaaliYear } from 'jalaali-js';

export { toJalaali, toGregorian, isLeapJalaaliYear };
export const jalaliMonthLength = jalaaliMonthLength;

export const JALALI_MONTHS_FA = [
  'فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور',
  'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند',
];
export const JALALI_MONTHS_EN = [
  'Farvardin', 'Ordibehesht', 'Khordad', 'Tir', 'Mordad', 'Shahrivar',
  'Mehr', 'Aban', 'Azar', 'Dey', 'Bahman', 'Esfand',
];
export const GREGORIAN_MONTHS_FA = [
  'ژانویه', 'فوریه', 'مارس', 'آوریل', 'مه', 'ژوئن',
  'ژوئیه', 'اوت', 'سپتامبر', 'اکتبر', 'نوامبر', 'دسامبر',
];
export const GREGORIAN_MONTHS_EN = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
export const HIJRI_MONTHS_FA = [
  'محرم', 'صفر', 'ربیع‌الاول', 'ربیع‌الثانی', 'جمادی‌الاول', 'جمادی‌الثانی',
  'رجب', 'شعبان', 'رمضان', 'شوال', 'ذی‌القعده', 'ذی‌الحجه',
];
export const HIJRI_MONTHS_EN = [
  'Muharram', 'Safar', 'Rabi al-Awwal', 'Rabi al-Thani', 'Jumada al-Ula', 'Jumada al-Akhirah',
  'Rajab', 'Shaaban', 'Ramadan', 'Shawwal', 'Dhu al-Qadah', 'Dhu al-Hijjah',
];
/** Week starts Saturday (Iranian calendar): index 0 = Saturday … 6 = Friday. */
export const WEEKDAYS_FA = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];
export const WEEKDAYS_EN = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
export const WEEKDAYS_SHORT_FA = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];
export const WEEKDAYS_SHORT_EN = ['Sa', 'Su', 'Mo', 'Tu', 'We', 'Th', 'Fr'];

export interface Occasion { fa: string; en: string; holiday: boolean }
interface SolarOccasion extends Occasion { jm: number; jd: number }
interface LunarOccasion extends Occasion { hm: number; hd: number } // hd 0 = last day of month

/** Official Iranian solar occasions, bundled offline (exact every year). */
export const SOLAR_OCCASIONS: SolarOccasion[] = [
  { jm: 1, jd: 1, fa: 'عید نوروز', en: 'Nowruz', holiday: true },
  { jm: 1, jd: 2, fa: 'عید نوروز', en: 'Nowruz Holiday', holiday: true },
  { jm: 1, jd: 3, fa: 'عید نوروز', en: 'Nowruz Holiday', holiday: true },
  { jm: 1, jd: 4, fa: 'عید نوروز', en: 'Nowruz Holiday', holiday: true },
  { jm: 1, jd: 12, fa: 'روز جمهوری اسلامی ایران', en: 'Islamic Republic Day', holiday: true },
  { jm: 1, jd: 13, fa: 'روز طبیعت', en: 'Nature Day (Sizdah Bedar)', holiday: true },
  { jm: 3, jd: 14, fa: 'رحلت امام خمینی', en: 'Demise of Imam Khomeini', holiday: true },
  { jm: 3, jd: 15, fa: 'قیام ۱۵ خرداد', en: '15 Khordad Uprising', holiday: true },
  { jm: 11, jd: 22, fa: 'پیروزی انقلاب اسلامی', en: 'Islamic Revolution Victory Day', holiday: true },
  { jm: 12, jd: 29, fa: 'روز ملی شدن صنعت نفت ایران', en: 'Oil Nationalization Day', holiday: true },
  { jm: 1, jd: 29, fa: 'روز ارتش جمهوری اسلامی ایران', en: 'Army Day', holiday: false },
  { jm: 2, jd: 2, fa: 'سالروز تأسیس سپاه پاسداران انقلاب اسلامی', en: 'IRGC Establishment Day', holiday: false },
  { jm: 2, jd: 3, fa: 'روز بزرگداشت شیخ بهایی', en: 'Sheikh Bahaei Day', holiday: false },
  { jm: 2, jd: 10, fa: 'روز ملی خلیج فارس', en: 'Persian Gulf National Day', holiday: false },
  { jm: 2, jd: 12, fa: 'روز معلم', en: "Teacher's Day", holiday: false },
  { jm: 3, jd: 3, fa: 'فتح خرمشهر و روز مقاومت، ایثار و پیروزی', en: 'Liberation of Khorramshahr', holiday: false },
  { jm: 4, jd: 7, fa: 'روز قوه قضاییه', en: 'Judiciary Day', holiday: false },
  { jm: 5, jd: 14, fa: 'روز مشروطه', en: 'Constitutional Revolution Day', holiday: false },
  { jm: 5, jd: 17, fa: 'روز خبرنگار', en: "Journalist's Day", holiday: false },
  { jm: 6, jd: 1, fa: 'روز بزرگداشت ابوعلی سینا و روز پزشک', en: 'Avicenna and Physician Day', holiday: false },
  { jm: 6, jd: 5, fa: 'روز بزرگداشت زکریای رازی و روز داروسازی', en: 'Razi and Pharmacy Day', holiday: false },
  { jm: 6, jd: 8, fa: 'روز مبارزه با تروریسم', en: 'Anti-Terrorism Day', holiday: false },
  { jm: 6, jd: 31, fa: 'آغاز هفته دفاع مقدس', en: 'Start of Sacred Defence Week', holiday: false },
  { jm: 7, jd: 1, fa: 'آغاز سال تحصیلی', en: 'Start of School Year', holiday: false },
  { jm: 7, jd: 7, fa: 'روز آتش‌نشانی و ایمنی', en: 'Firefighting and Safety Day', holiday: false },
  { jm: 7, jd: 20, fa: 'روز بزرگداشت حافظ', en: 'Hafez Day', holiday: false },
  { jm: 8, jd: 13, fa: 'روز دانش‌آموز', en: "Student's Day", holiday: false },
  { jm: 9, jd: 16, fa: 'روز دانشجو', en: "University Student's Day", holiday: false },
  { jm: 9, jd: 30, fa: 'شب یلدا', en: 'Yalda Night', holiday: false },
  { jm: 10, jd: 9, fa: 'روز بصیرت و میثاق امت با ولایت', en: 'Insight and Allegiance Day', holiday: false },
  { jm: 11, jd: 12, fa: 'بازگشت امام خمینی به ایران', en: "Imam Khomeini's Return to Iran", holiday: false },
  { jm: 12, jd: 15, fa: 'روز درختکاری', en: 'Arbor Day', holiday: false },
  { jm: 12, jd: 25, fa: 'روز بزرگداشت پروین اعتصامی', en: 'Parvin Etesami Day', holiday: false },
];

/** Iranian lunar (Hijri) occasions. Dates move every solar year; they are
 *  resolved through the Hijri conversion below, never pinned to a solar day. */
export const LUNAR_OCCASIONS: LunarOccasion[] = [
  { hm: 1, hd: 1, fa: 'آغاز سال قمری', en: 'Islamic New Year', holiday: false },
  { hm: 1, hd: 9, fa: 'تاسوعای حسینی', en: 'Tasua', holiday: true },
  { hm: 1, hd: 10, fa: 'عاشورای حسینی', en: 'Ashura', holiday: true },
  { hm: 1, hd: 25, fa: 'شهادت امام زین‌العابدین', en: 'Martyrdom of Imam Sajjad', holiday: false },
  { hm: 2, hd: 7, fa: 'شهادت امام حسن مجتبی (به روایتی) و میلاد امام موسی کاظم', en: 'Martyrdom of Imam Hassan (one narration) and Birth of Imam Kazem', holiday: false },
  { hm: 2, hd: 20, fa: 'اربعین حسینی', en: 'Arbaeen', holiday: true },
  { hm: 2, hd: 28, fa: 'رحلت پیامبر اکرم و شهادت امام حسن مجتبی', en: 'Demise of the Prophet and Martyrdom of Imam Hassan', holiday: true },
  { hm: 2, hd: 0, fa: 'شهادت امام رضا', en: 'Martyrdom of Imam Reza', holiday: true },
  { hm: 3, hd: 8, fa: 'شهادت امام حسن عسکری', en: 'Martyrdom of Imam Hassan Askari', holiday: true },
  { hm: 3, hd: 17, fa: 'میلاد پیامبر اکرم و امام جعفر صادق', en: 'Birth of the Prophet and Imam Jafar Sadegh', holiday: true },
  { hm: 4, hd: 10, fa: 'وفات حضرت فاطمه معصومه', en: 'Demise of Fatimah al-Masumeh', holiday: false },
  { hm: 5, hd: 5, fa: 'میلاد حضرت زینب و روز پرستار', en: 'Birth of Zaynab and Nurses Day', holiday: false },
  { hm: 6, hd: 3, fa: 'شهادت حضرت فاطمه زهرا', en: 'Martyrdom of Fatimah al-Zahra', holiday: true },
  { hm: 6, hd: 20, fa: 'میلاد حضرت فاطمه زهرا و روز زن و مادر', en: "Birth of Fatimah al-Zahra, Women's and Mother's Day", holiday: false },
  { hm: 7, hd: 1, fa: 'میلاد امام محمد باقر', en: 'Birth of Imam Baqir', holiday: false },
  { hm: 7, hd: 3, fa: 'شهادت امام علی نقی', en: 'Martyrdom of Imam Hadi', holiday: false },
  { hm: 7, hd: 10, fa: 'میلاد امام محمد تقی', en: 'Birth of Imam Javad', holiday: false },
  { hm: 7, hd: 13, fa: 'میلاد امام علی و روز پدر', en: "Birth of Imam Ali and Father's Day", holiday: true },
  { hm: 7, hd: 25, fa: 'شهادت امام موسی کاظم', en: 'Martyrdom of Imam Kazem', holiday: false },
  { hm: 7, hd: 27, fa: 'مبعث پیامبر اکرم', en: "Mab'ath of the Prophet", holiday: true },
  { hm: 8, hd: 3, fa: 'میلاد امام حسین و روز پاسدار', en: 'Birth of Imam Hossein', holiday: false },
  { hm: 8, hd: 4, fa: 'میلاد حضرت ابوالفضل و روز جانباز', en: 'Birth of Abolfazl al-Abbas', holiday: false },
  { hm: 8, hd: 5, fa: 'میلاد امام زین‌العابدین', en: 'Birth of Imam Sajjad', holiday: false },
  { hm: 8, hd: 11, fa: 'میلاد حضرت علی اکبر و روز جوان', en: 'Birth of Ali Akbar and Youth Day', holiday: false },
  { hm: 8, hd: 15, fa: 'میلاد امام مهدی', en: 'Birth of Imam Mahdi', holiday: true },
  { hm: 9, hd: 15, fa: 'میلاد امام حسن مجتبی', en: 'Birth of Imam Hassan', holiday: false },
  { hm: 9, hd: 19, fa: 'شب قدر', en: 'Laylat al-Qadr', holiday: false },
  { hm: 9, hd: 21, fa: 'شهادت امام علی', en: 'Martyrdom of Imam Ali', holiday: true },
  { hm: 9, hd: 23, fa: 'شب قدر', en: 'Laylat al-Qadr', holiday: false },
  { hm: 10, hd: 1, fa: 'عید سعید فطر', en: 'Eid al-Fitr', holiday: true },
  { hm: 10, hd: 2, fa: 'تعطیل به مناسبت عید سعید فطر', en: 'Eid al-Fitr Holiday', holiday: true },
  { hm: 10, hd: 25, fa: 'شهادت امام جعفر صادق', en: 'Martyrdom of Imam Jafar Sadegh', holiday: true },
  { hm: 11, hd: 1, fa: 'میلاد حضرت فاطمه معصومه و روز دختر', en: "Birth of Fatimah al-Masumeh and Girls' Day", holiday: false },
  { hm: 11, hd: 11, fa: 'میلاد امام رضا', en: 'Birth of Imam Reza', holiday: false },
  { hm: 11, hd: 29, fa: 'شهادت امام محمد تقی', en: 'Martyrdom of Imam Javad', holiday: false },
  { hm: 12, hd: 7, fa: 'شهادت امام محمد باقر', en: 'Martyrdom of Imam Baqir', holiday: false },
  { hm: 12, hd: 9, fa: 'روز عرفه', en: 'Day of Arafah', holiday: false },
  { hm: 12, hd: 10, fa: 'عید سعید قربان', en: 'Eid al-Adha', holiday: true },
  { hm: 12, hd: 15, fa: 'میلاد امام علی نقی', en: 'Birth of Imam Hadi', holiday: false },
  { hm: 12, hd: 18, fa: 'عید سعید غدیر خم', en: 'Eid al-Ghadir', holiday: true },
  { hm: 12, hd: 24, fa: 'روز مباهله', en: 'Day of Mubahala', holiday: false },
];

/** Back-compat alias (solar occasions only). */
export const OFFICIAL_OCCASIONS = SOLAR_OCCASIONS;

/* ------------------------------------------------------------------ */
/* Hijri conversion. Primary source is the platform ICU Umm al-Qura    */
/* calculated Islamic calendar (offline, built into the browser) —     */
/* it matches Iran's official lunar holidays for the current years     */
/* (Eid al-Fitr/Adha, Ghadir, Ashura, Arbaeen); official moon-sighting */
/* can still differ by a day in some years. A tabular (civil)          */
/* arithmetic fallback keeps
/* conversion working where ICU lacks the calendar.                    */
/* ------------------------------------------------------------------ */

export interface HijriDate { hy: number; hm: number; hd: number }

const hijriFmt = (() => {
  try {
    const fmt = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
      day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC',
    });
    // Sanity: 2026-06-25 is Ashura (10 Muharram 1448) in Iran's calendar.
    const probe = fmt.format(new Date(Date.UTC(2026, 5, 25, 12)));
    return probe.includes('10') ? fmt : null;
  } catch { return null; }
})();

function tabularHijri(gy: number, gm: number, gd: number): HijriDate {
  // Civil (arithmetic) Islamic calendar, epoch 16 July 622 (Julian).
  const a = Math.floor((14 - gm) / 12);
  const y = gy + 4800 - a;
  const m = gm + 12 * a - 3;
  const jd = gd + Math.floor((153 * m + 2) / 5) + 365 * y
    + Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400) - 32045;
  let hy = Math.floor((30 * (jd - 1948439)) / 10631);
  const start = (yy: number, mm: number) =>
    1 + Math.ceil(29.5 * (mm - 1)) + (yy - 1) * 354 + Math.floor((3 + 11 * yy) / 30) + 1948439;
  while (start(hy + 1, 1) <= jd) hy++;
  while (start(hy, 1) > jd) hy--;
  let hm = 1;
  while (hm < 12 && start(hy, hm + 1) <= jd) hm++;
  return { hy, hm, hd: jd - start(hy, hm) + 1 };
}

export function gregorianToHijri(gy: number, gm: number, gd: number): HijriDate {
  if (hijriFmt) {
    const parts = hijriFmt.formatToParts(new Date(Date.UTC(gy, gm - 1, gd, 12)));
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
    const hy = get('year'); const hm = get('month'); const hd = get('day');
    if (hy && hm && hd) return { hy, hm, hd };
  }
  return tabularHijri(gy, gm, gd);
}

const DAY_MS = 86400000;
function hijriOrdinal(h: HijriDate): number { return h.hy * 372 + h.hm * 31 + h.hd; }

/** Hijri -> Gregorian via binary search on the (monotonic) forward map. */
export function hijriToGregorian(hy: number, hm: number, hd: number): { gy: number; gm: number; gd: number } {
  const target = hijriOrdinal({ hy, hm, hd });
  // Tabular estimate lands within a few days; search ±40 days around it.
  const est = Date.UTC(622, 6, 19) + ((hy - 1) * 354.367 + (hm - 1) * 29.53 + hd) * DAY_MS;
  let lo = Math.floor((est - 40 * DAY_MS) / DAY_MS);
  let hi = Math.ceil((est + 40 * DAY_MS) / DAY_MS);
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    const d = new Date(mid * DAY_MS);
    const h = gregorianToHijri(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    if (hijriOrdinal(h) < target) lo = mid + 1; else hi = mid;
  }
  const d = new Date(lo * DAY_MS);
  return { gy: d.getUTCFullYear(), gm: d.getUTCMonth() + 1, gd: d.getUTCDate() };
}

export function hijriMonthLength(hy: number, hm: number): number {
  const first = hijriToGregorian(hy, hm, 1);
  const next = hm === 12 ? hijriToGregorian(hy + 1, 1, 1) : hijriToGregorian(hy, hm + 1, 1);
  return Math.round(
    (Date.UTC(next.gy, next.gm - 1, next.gd) - Date.UTC(first.gy, first.gm - 1, first.gd)) / DAY_MS,
  );
}

export function gregorianMonthLength(gy: number, gm: number): number {
  return new Date(Date.UTC(gy, gm, 0)).getUTCDate();
}

/** All occasions (solar + lunar) for one Jalali date. */
export function occasionsOn(jy: number, jm: number, jd: number): Occasion[] {
  const out: Occasion[] = SOLAR_OCCASIONS
    .filter((o) => o.jm === jm && o.jd === jd)
    .map(({ fa, en, holiday }) => ({ fa, en, holiday }));
  const g = toGregorian(jy, jm, jd);
  const h = gregorianToHijri(g.gy, g.gm, g.gd);
  const lastDay = hijriMonthLength(h.hy, h.hm);
  for (const o of LUNAR_OCCASIONS) {
    if (o.hm === h.hm && (o.hd === h.hd || (o.hd === 0 && h.hd === lastDay))) {
      out.push({ fa: o.fa, en: o.en, holiday: o.holiday });
    }
  }
  return out;
}

/** ISO Gregorian yyyy-mm-dd -> Jalali parts. */
export function isoToJalali(iso: string): { jy: number; jm: number; jd: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  if (!m) return null;
  return toJalaali(Number(m[1]), Number(m[2]), Number(m[3]));
}

export function jalaliToIso(jy: number, jm: number, jd: number): string {
  const g = toGregorian(jy, jm, jd);
  return `${g.gy}-${String(g.gm).padStart(2, '0')}-${String(g.gd).padStart(2, '0')}`;
}

export function gregorianToIso(gy: number, gm: number, gd: number): string {
  return `${gy}-${String(gm).padStart(2, '0')}-${String(gd).padStart(2, '0')}`;
}

/**
 * The panel clock is always Asia/Tehran — the same zone the server and
 * the backend run in (installer sets it, TIME_ZONE pins it) — never the
 * visitor's browser zone. A browser set to another zone used to shift
 * every displayed time and even "today" near midnight.
 */
export const PANEL_TIME_ZONE = 'Asia/Tehran';

function panelParts(at: Date): { gy: number; gm: number; gd: number;
  hh: number; mm: number; ss: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: PANEL_TIME_ZONE, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(at);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return { gy: get('year'), gm: get('month'), gd: get('day'),
    hh: get('hour') % 24, mm: get('minute'), ss: get('second') };
}

/** Tehran wall-clock reading of an instant, as if it were UTC (ms). */
function panelWallAsUtcMs(atMs: number): number {
  const p = panelParts(new Date(atMs));
  return Date.UTC(p.gy, p.gm - 1, p.gd, p.hh, p.mm, p.ss);
}

/**
 * UTC instant (ms) for a Tehran wall time "yyyy-mm-ddThh:mm:ss" — used
 * for naive backend timestamps and end-of-day expiry, so neither depends
 * on the browser's zone or a hard-coded +03:30 offset.
 */
export function panelWallTimeToUtcMs(wall: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(wall || '');
  if (!m) return Number.NaN;
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0));
  let utc = guess - (panelWallAsUtcMs(guess) - guess);
  utc = guess - (panelWallAsUtcMs(utc) - utc); // settle across a DST edge
  return utc;
}

/** ISO instant for 23:59:59 Tehran on the given Gregorian date. */
export function panelEndOfDayIso(isoDate: string): string {
  return new Date(panelWallTimeToUtcMs(`${isoDate.slice(0, 10)}T23:59:59`)).toISOString();
}

/** Tehran calendar date (yyyy-mm-dd) of an ISO instant. */
export function panelDateIso(iso: string): string {
  const p = panelParts(new Date(iso));
  return gregorianToIso(p.gy, p.gm, p.gd);
}

export function todayJalali(): { jy: number; jm: number; jd: number } {
  const t = todayGregorian();
  return toJalaali(t.gy, t.gm, t.gd);
}

export function todayGregorian(): { gy: number; gm: number; gd: number } {
  const p = panelParts(new Date());
  return { gy: p.gy, gm: p.gm, gd: p.gd };
}

export function todayHijri(): HijriDate {
  const t = todayGregorian();
  return gregorianToHijri(t.gy, t.gm, t.gd);
}

/** Weekday index with Saturday = 0 … Friday = 6, for a Gregorian date. */
export function weekdayIndex(gy: number, gm: number, gd: number): number {
  return (new Date(Date.UTC(gy, gm - 1, gd)).getUTCDay() + 1) % 7;
}

export function jalaliWeekdayIndex(jy: number, jm: number, jd: number): number {
  const g = toGregorian(jy, jm, jd);
  return weekdayIndex(g.gy, g.gm, g.gd);
}
