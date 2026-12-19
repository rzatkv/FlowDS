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
export const WEEKDAYS_FA = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];
export const WEEKDAYS_EN = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

export interface Occasion { jm: number; jd: number; fa: string; en: string; holiday: boolean }

/** Official Iranian solar occasions, bundled offline (valid every year,
 *  far beyond a 10-year horizon). Backend events are merged on top. */
export const OFFICIAL_OCCASIONS: Occasion[] = [
  { jm: 1, jd: 1, fa: 'آغاز نوروز', en: 'Nowruz', holiday: true },
  { jm: 1, jd: 2, fa: 'عید نوروز', en: 'Nowruz Holiday', holiday: true },
  { jm: 1, jd: 3, fa: 'عید نوروز', en: 'Nowruz Holiday', holiday: true },
  { jm: 1, jd: 4, fa: 'عید نوروز', en: 'Nowruz Holiday', holiday: true },
  { jm: 1, jd: 12, fa: 'روز جمهوری اسلامی ایران', en: 'Islamic Republic Day', holiday: true },
  { jm: 1, jd: 13, fa: 'روز طبیعت', en: 'Nature Day', holiday: true },
  { jm: 3, jd: 14, fa: 'رحلت امام خمینی', en: 'Demise of Imam Khomeini', holiday: true },
  { jm: 3, jd: 15, fa: 'قیام 15 خرداد', en: '15 Khordad Uprising', holiday: true },
  { jm: 11, jd: 22, fa: 'پیروزی انقلاب اسلامی', en: 'Islamic Revolution Victory Day', holiday: true },
  { jm: 12, jd: 29, fa: 'روز ملی شدن صنعت نفت', en: 'Oil Nationalization Day', holiday: true },
  { jm: 1, jd: 29, fa: 'روز ارتش جمهوری اسلامی ایران', en: 'Army Day', holiday: false },
  { jm: 2, jd: 3, fa: 'روز بزرگداشت شیخ بهایی', en: 'Sheikh Bahaei Day', holiday: false },
  { jm: 2, jd: 10, fa: 'روز ملی خلیج فارس', en: 'Persian Gulf National Day', holiday: false },
  { jm: 2, jd: 12, fa: 'روز معلم', en: "Teacher's Day", holiday: false },
  { jm: 3, jd: 3, fa: 'روز مقاومت، ایثار و پیروزی', en: 'Resistance and Victory Day', holiday: false },
  { jm: 4, jd: 7, fa: 'روز قوه قضاییه', en: 'Judiciary Day', holiday: false },
  { jm: 5, jd: 14, fa: 'روز مشروطه', en: 'Constitutional Revolution Day', holiday: false },
  { jm: 5, jd: 17, fa: 'روز خبرنگار', en: "Journalist's Day", holiday: false },
  { jm: 6, jd: 1, fa: 'روز بزرگداشت ابوعلی سینا و روز پزشک', en: 'Avicenna and Physician Day', holiday: false },
  { jm: 6, jd: 5, fa: 'روز بزرگداشت زکریای رازی و روز داروسازی', en: 'Razi and Pharmacy Day', holiday: false },
  { jm: 6, jd: 8, fa: 'روز مبارزه با تروریسم', en: 'Anti-Terrorism Day', holiday: false },
  { jm: 7, jd: 1, fa: 'آغاز سال تحصیلی', en: 'Start of School Year', holiday: false },
  { jm: 7, jd: 7, fa: 'روز آتش‌نشانی و ایمنی', en: 'Firefighting and Safety Day', holiday: false },
  { jm: 7, jd: 20, fa: 'روز بزرگداشت حافظ', en: 'Hafez Day', holiday: false },
  { jm: 8, jd: 13, fa: 'روز دانش‌آموز', en: "Student's Day", holiday: false },
  { jm: 9, jd: 16, fa: 'روز دانشجو', en: "University Student's Day", holiday: false },
  { jm: 9, jd: 30, fa: 'شب یلدا', en: 'Yalda Night', holiday: false },
  { jm: 10, jd: 9, fa: 'روز بصیرت و میثاق امت با ولایت', en: 'Insight and Allegiance Day', holiday: false },
  { jm: 11, jd: 12, fa: 'بازگشت امام خمینی به ایران', en: "Imam Khomeini's Return", holiday: false },
  { jm: 12, jd: 15, fa: 'روز درختکاری', en: 'Arbor Day', holiday: false },
  { jm: 12, jd: 25, fa: 'روز بزرگداشت پروین اعتصامی', en: 'Parvin Etesami Day', holiday: false },
];

export function occasionsOn(jm: number, jd: number): Occasion[] {
  return OFFICIAL_OCCASIONS.filter((o) => o.jm === jm && o.jd === jd);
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

export function todayJalali(): { jy: number; jm: number; jd: number } {
  const now = new Date();
  return toJalaali(now.getFullYear(), now.getMonth() + 1, now.getDate());
}
