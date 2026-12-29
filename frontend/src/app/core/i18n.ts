import { Injectable, signal } from '@angular/core';
import { isDemo } from './demo';
import { PANEL_TIME_ZONE, panelWallTimeToUtcMs } from './jalali';
import { ZH } from './translations/zh';
import { JA } from './translations/ja';
import { KO } from './translations/ko';
import { AR } from './translations/ar';
import { RU } from './translations/ru';
import { FR } from './translations/fr';

export type Lang = 'fa' | 'en' | 'zh' | 'ja' | 'ko' | 'ar' | 'ru' | 'fr';
export const SUPPORTED_LANGS: { code: Lang; labelFa: string; labelEn: string; native: string; dir: 'rtl' | 'ltr' }[] = [
  { code: 'fa', labelFa: 'فارسی', labelEn: 'Persian', native: 'فارسی', dir: 'rtl' },
  { code: 'en', labelFa: 'انگلیسی', labelEn: 'English', native: 'English', dir: 'ltr' },
  { code: 'zh', labelFa: 'چینی', labelEn: 'Chinese', native: '中文', dir: 'ltr' },
  { code: 'ja', labelFa: 'ژاپنی', labelEn: 'Japanese', native: '日本語', dir: 'ltr' },
  { code: 'ko', labelFa: 'کره‌ای', labelEn: 'Korean', native: '한국어', dir: 'ltr' },
  { code: 'ar', labelFa: 'عربی', labelEn: 'Arabic', native: 'العربية', dir: 'rtl' },
  { code: 'ru', labelFa: 'روسی', labelEn: 'Russian', native: 'Русский', dir: 'ltr' },
  { code: 'fr', labelFa: 'فرانسوی', labelEn: 'French', native: 'Français', dir: 'ltr' },
];

/** Full UI translations keyed by the English source string. */
export const TRANSLATIONS: Partial<Record<Lang, Record<string, string>>> = {
  zh: ZH, ja: JA, ko: KO, ar: AR, ru: RU, fr: FR,
};

/** Common UI dictionary. Page-specific strings use t(fa, en) inline so both
 *  languages always exist side by side; this dictionary covers shared chrome. */
export const DICT: Record<string, { fa: string; en: string }> = {
  dashboard: { fa: 'داشبورد', en: 'Dashboard' },
  devicesMenu: { fa: 'دستگاه‌ها', en: 'Devices' },
  devices: { fa: 'دستگاه‌ها', en: 'Devices' },
  monitoringMenu: { fa: 'سیستم پایشگر', en: 'Monitoring System' },
  monitors: { fa: 'پایشگر ترافیک', en: 'Traffic Monitor' },
  monitorControl: { fa: 'کنترل پایشگر', en: 'Monitor Control' },
  purchases: { fa: 'گزارش خرید ترافیک', en: 'Traffic Purchase Report' },
  stats: { fa: 'آمار و نمودارها', en: 'Statistics & Charts' },
  notificationMenu: { fa: 'سامانه اعلان', en: 'Notification System' },
  alerts: { fa: 'مدیریت اعلان‌های ترافیک', en: 'Traffic Alerts' },
  emailTemplates: { fa: 'قالب‌های ایمیل', en: 'Email Templates' },
  customersMenu: { fa: 'مدیریت مشتریان', en: 'Customer Management' },
  customers: { fa: 'مشتریان', en: 'Customers' },
  customerControl: { fa: 'کنترل مشتریان', en: 'Customer Control' },
  customerTraffic: { fa: 'ترافیک مشتری', en: 'Customer Traffic' },
  servicesMenu: { fa: 'مدیریت سرویس‌ها', en: 'Service Management' },
  services: { fa: 'سرویس‌ها', en: 'Services' },
  serviceControl: { fa: 'کنترل سرویس‌ها', en: 'Service Control' },
  serviceTraffic: { fa: 'ترافیک سرویس', en: 'Service Traffic' },
  apiMenu: { fa: 'مدیریت وب‌سرویس', en: 'Web Service Management' },
  apiKeys: { fa: 'مدیریت کلیدها', en: 'Key Management' },
  apiRoles: { fa: 'نقش‌های وب‌سرویس', en: 'Web Service Roles' },
  apiDocs: { fa: 'مستندات وب‌سرویس', en: 'Web Service Docs' },
  logsMenu: { fa: 'تاریخچه‌ها', en: 'Histories' },
  logsSystem: { fa: 'لاگ‌های کلی سیستم', en: 'System Logs' },
  logsTerminal: { fa: 'لاگ‌های ترمینال دستگاه‌ها', en: 'Device Terminal Logs' },
  logsApi: { fa: 'لاگ‌های وب‌سرویس', en: 'Web Service Logs' },
  logsAdmin: { fa: 'لاگ‌های کارهای ادمین‌ها', en: 'Admin Activity Logs' },
  logsEmail: { fa: 'لاگ ارسال ایمیل', en: 'Email Send Logs' },
  logsSms: { fa: 'لاگ ارسال پیامک', en: 'SMS Send Logs' },
  staffMenu: { fa: 'مدیریت پرسنل', en: 'Staff Management' },
  staff: { fa: 'پرسنل', en: 'Staff' },
  staffRoles: { fa: 'نقش‌های دسترسی پرسنل', en: 'Staff Access Roles' },
  settings: { fa: 'تنظیمات', en: 'Settings' },
  profile: { fa: 'پروفایل', en: 'Profile' },
  events: { fa: 'رویدادها', en: 'Events' },
  help: { fa: 'راهنمای استفاده', en: 'User Guide' },
  about: { fa: 'درباره ما', en: 'About Us' },
  logout: { fa: 'خروج', en: 'Log out' },
  search: { fa: 'جستجو', en: 'Search' },
  add: { fa: 'افزودن', en: 'Add' },
  edit: { fa: 'ویرایش', en: 'Edit' },
  remove: { fa: 'حذف', en: 'Delete' },
  save: { fa: 'ذخیره', en: 'Save' },
  cancel: { fa: 'انصراف', en: 'Cancel' },
  close: { fa: 'بستن', en: 'Close' },
  confirm: { fa: 'تأیید', en: 'Confirm' },
  operations: { fa: 'عملیات', en: 'Actions' },
  loading: { fa: 'در حال بارگذاری…', en: 'Loading…' },
  noData: { fa: 'داده‌ای وجود ندارد.', en: 'No data available.' },
  theme: { fa: 'تم', en: 'Theme' },
  language: { fa: 'زبان', en: 'Language' },
};


/** Latin digits (0-9) everywhere, Persian pages included — with ONE
 *  exception: calendar numbers (days, month, year) stay Persian in fa,
 *  see I18n.calNum. */
const LOCALES: Record<Lang, string> = {
  fa: 'fa-IR-u-nu-latn', en: 'en-GB', zh: 'zh-CN', ja: 'ja-JP',
  ko: 'ko-KR', ar: 'ar-EG-u-nu-latn', ru: 'ru-RU', fr: 'fr-FR',
};

/** Persian/Arabic-Indic digits -> Latin 0-9; everything else untouched. */
export function latinDigits(text: string): string {
  return text.replace(/[۰-۹٠-٩]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩'.indexOf(c) % 10));
}

/** Latin/Arabic-Indic digits -> Persian ۰-۹; everything else untouched. */
export function persianDigits(text: string): string {
  return latinDigits(text).replace(/[0-9]/g, (c) => '۰۱۲۳۴۵۶۷۸۹'[Number(c)]);
}

@Injectable({ providedIn: 'root' })
export class I18n {
  readonly lang = signal<Lang>(
    SUPPORTED_LANGS.some((l) => l.code === localStorage.getItem('flowds-lang'))
      ? (localStorage.getItem('flowds-lang') as Lang) : 'fa',
  );
  /** Admin-edited translation overrides per language, keyed by English source. */
  readonly overrides = signal<Partial<Record<Lang, Record<string, string>>>>(
    JSON.parse(localStorage.getItem('flowds-i18n-overrides') || '{}') as
      Partial<Record<Lang, Record<string, string>>>,
  );

  constructor() {
    this.apply(this.lang());
    void this.loadOverrides(this.lang());
  }

  setLang(lang: Lang): void {
    this.lang.set(lang);
    localStorage.setItem('flowds-lang', lang);
    this.apply(lang);
    void this.loadOverrides(lang);
  }

  private apply(lang: Lang): void {
    const meta = SUPPORTED_LANGS.find((l) => l.code === lang) ?? SUPPORTED_LANGS[0];
    document.documentElement.lang = lang;
    document.documentElement.dir = meta.dir;
  }

  /** Load backend translation overrides (GET /api/v1/i18n/{lang}/). */
  async loadOverrides(lang: Lang): Promise<void> {
    if (isDemo) return; // static demo: no backend overrides to fetch
    try {
      const token = sessionStorage.getItem('flowds-access') || localStorage.getItem('flowds-access');
      const res = await fetch(`/api/v1/i18n/${lang}/`, {
        headers: token && token !== '1' ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) return;
      const body = (await res.json()) as { overrides?: Record<string, string> } | Record<string, string>;
      const map = (body as { overrides?: Record<string, string> }).overrides
        ?? (body as Record<string, string>);
      if (map && typeof map === 'object') this.setOverrides(lang, map);
    } catch { /* offline: bundled translations + local overrides still apply */ }
  }

  setOverrides(lang: Lang, map: Record<string, string>): void {
    const next = { ...this.overrides(), [lang]: map };
    this.overrides.set(next);
    localStorage.setItem('flowds-i18n-overrides', JSON.stringify(next));
  }

  /** UI string in the active language. fa/en are authored inline; the other
   *  six languages resolve through the full translation tables + overrides. */
  t(fa: string, en: string): string {
    const lang = this.lang();
    const override = this.overrides()[lang]?.[en];
    if (override) return lang === 'fa' || lang === 'ar' ? latinDigits(override) : override;
    if (lang === 'fa') return latinDigits(fa);
    if (lang === 'en') return en;
    return TRANSLATIONS[lang]?.[en] ?? en;
  }

  d(key: string): string {
    const entry = DICT[key];
    if (!entry) return key;
    return this.t(entry.fa, entry.en);
  }

  /** Digits are always Latin 0-9, on Persian pages too (phone, ids,
   *  amounts, traffic, dates, pagination — everything except the
   *  calendar itself, which uses calNum). */
  num(value: number | string): string {
    return latinDigits(String(value));
  }

  /** Calendar numbers ONLY (day cells, month, year, selected-day label
   *  on the events page / date picker / header calendar): Persian digits
   *  ۰-۹ in the Persian UI, Latin in every other language. */
  calNum(value: number | string): string {
    return this.lang() === 'fa' ? persianDigits(String(value)) : latinDigits(String(value));
  }

  /** Traffic display (Reza, 2026-12-20): at least 1 GiB shows GiB
   *  (1024 GiB = 1 TiB); below 1 GiB down to 1 MiB shows MiB
   *  (مگابایت); below 1 MiB shows exact whole bytes (بایت). Never a
   *  fraction of GiB, never KiB. Raw bytes are never rounded in
   *  calculation; the headline keeps two-decimal presentation. */
  bytes(value: number | null | undefined): string {
    if (value === null || value === undefined || Number.isNaN(value)) return '—';
    const abs = Math.abs(value);
    if (abs < 1024 ** 2) {
      const unit = this.lang() === 'fa' ? 'بایت' : 'B';
      return this.num(`${Math.trunc(value)} ${unit}`);
    }
    if (abs < 1024 ** 3) {
      const unit = this.lang() === 'fa' ? 'مگابایت' : 'MiB';
      return this.num(`${trimNum(value / 1024 ** 2)} ${unit}`);
    }
    const unit = abs >= 1024 ** 4 ? 'TiB' : 'GiB';
    const amount = value / (unit === 'TiB' ? 1024 ** 4 : 1024 ** 3);
    return this.num(`${trimNum(amount)} ${unit}`);
  }

  /** Format a GiB value (backend *_gb fields), binary units. */
  gb(value: number | null | undefined): string {
    if (value === null || value === undefined || Number.isNaN(value)) return '—';
    return this.bytes(value * 1024 ** 3);
  }

  /** fa: Jalali/Shamsi with Latin digits; others: localized Gregorian.
   *  Times always render in Asia/Tehran (the server/panel zone), never
   *  the browser's zone — a browser elsewhere used to shift every
   *  timestamp in the panel. Date-only values are calendar dates and
   *  render as themselves in every zone. */
  date(iso: string | null | undefined, withTime = true): string {
    if (!iso) return '—';
    if (iso.length === 10) {
      const [y, m, d] = iso.split('-').map(Number);
      const date = new Date(Date.UTC(y, m - 1, d, 12));
      if (Number.isNaN(date.getTime())) return iso;
      return new Intl.DateTimeFormat(LOCALES[this.lang()], {
        year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC',
      }).format(date);
    }
    // A naive timestamp (no offset) is Tehran wall time, not browser time.
    const naive = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(iso)
      && !/(Z|[+-]\d{2}:?\d{2})$/i.test(iso.trim());
    const d = naive ? new Date(panelWallTimeToUtcMs(iso)) : new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    // The fa locale puts a Persian comma between date and time; inside an
    // RTL cell with Latin digits the bidi algorithm moves it to the far
    // left ("،1405/09/29 12:44"). A plain space renders in place.
    return new Intl.DateTimeFormat(LOCALES[this.lang()], withTime
      ? { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit',
          minute: '2-digit', hourCycle: 'h23', timeZone: PANEL_TIME_ZONE }
      : { year: 'numeric', month: '2-digit', day: '2-digit',
          timeZone: PANEL_TIME_ZONE }).format(d)
      .replace(this.lang() === 'fa' || this.lang() === 'ar' ? /[,،]/g : /$^/, ' ');
  }
}

function trimNum(v: number): string {
  return String(Math.round(v * 100) / 100);
}
