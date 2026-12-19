import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, ApiError, Paged, Toasts } from '../core/api';
import { I18n, latinDigits } from '../core/i18n';
import {
  GREGORIAN_MONTHS_EN, GREGORIAN_MONTHS_FA, HIJRI_MONTHS_EN, HIJRI_MONTHS_FA,
  JALALI_MONTHS_EN, JALALI_MONTHS_FA, WEEKDAYS_EN, WEEKDAYS_FA,
  WEEKDAYS_SHORT_EN, WEEKDAYS_SHORT_FA, gregorianToHijri, hijriMonthLength,
  hijriToGregorian, isoToJalali, jalaliMonthLength, jalaliToIso, occasionsOn,
  todayJalali, toGregorian, toJalaali, weekdayIndex,
} from '../core/jalali';
import { Icon } from '../shared/icon';
import { ConfirmDelete, Modal, Pager } from '../shared/ui';
import { DatePicker } from '../shared/date-picker';

interface CalendarEvent {
  id: number;
  title_fa: string;
  title_en: string;
  date: string;
  description?: string | null;
  is_holiday: boolean;
  repeat_yearly: boolean;
  is_official?: boolean;
}

@Component({
  selector: 'app-events-page',
  standalone: true,
  imports: [FormsModule, Icon, Modal, ConfirmDelete, Pager, DatePicker],
  template: `
    <div class="page">
      <div class="page-head">
        <span class="head-icon"><app-icon name="events" [size]="24"></app-icon></span>
        <h1>{{ i18n.t('رویدادها', 'Events') }}</h1>
        <span style="flex:1"></span>
        <button class="btn btn-primary" (click)="openAdd()">
          <app-icon name="plus" [size]="17"></app-icon>{{ i18n.t('افزودن رویداد', 'Add event') }}
        </button>
      </div>

      <div class="ev-layout">
      <section class="card ev-cal">
        <div class="ev-head">
          <button class="icon-btn" (click)="shiftMonth(-1)"
                  [attr.aria-label]="i18n.t('ماه قبل', 'Previous month')">
            <app-icon name="chevron" [size]="17"></app-icon>
          </button>
          <select class="input ev-sel" [value]="viewMonth()" (change)="setMonth($event)"
                  [attr.aria-label]="i18n.t('ماه', 'Month')">
            @for (m of months(); track $index) { <option [value]="$index + 1" [selected]="viewMonth() === $index + 1">{{ m }}</option> }
          </select>
          <select class="input ev-sel" [value]="viewYear()" (change)="setYear($event)"
                  [attr.aria-label]="i18n.t('سال', 'Year')">
            @for (y of years(); track y) { <option [value]="y" [selected]="viewYear() === y">{{ i18n.calNum(y) }}</option> }
          </select>
          <button class="icon-btn ev-next" (click)="shiftMonth(1)"
                  [attr.aria-label]="i18n.t('ماه بعد', 'Next month')">
            <app-icon name="chevron" [size]="17"></app-icon>
          </button>
          <button class="btn btn-ghost btn-sm" (click)="goToday()">{{ i18n.t('امروز', 'Today') }}</button>
        </div>
        <div class="ev-grid ev-week">
          @for (d of weekdays(); track d) { <span>{{ d }}</span> }
        </div>
        <div class="ev-grid">
          @for (cell of cells(); track $index) {
            @if (cell === 0) {
              <span class="ev-empty"></span>
            } @else {
              <button type="button" class="ev-day" [class.today]="isToday(cell)"
                      [class.holiday]="dayHoliday(cell)" [class.friday]="isFriday(cell)"
                      [class.selected]="selectedDay() === cell" (click)="selectedDay.set(cell)"
                      [attr.title]="dayTitles(cell).join('، ')">
                <b>{{ i18n.calNum(cell) }}</b>
                @if (dayTitles(cell).length) { <span class="ev-dot"></span> }
              </button>
            }
          }
        </div>
      </section>

      <aside class="ev-side">
        <section class="card ev-panel">
          <h3>{{ i18n.t('مناسبت‌های روز', 'Day occasions') }}</h3>
          <p class="ev-sel-date">{{ selectedWeekday() }}، {{ selectedLabel() }}</p>
          <p class="muted ev-all">{{ allCalendarsLabel() }}</p>
          @if (selectedTitles().length) {
            @for (t of selectedTitles(); track t) { <span class="ev-occ">{{ t }}</span> }
          } @else {
            <p class="muted">{{ i18n.t('مناسبتی در این روز نیست.', 'No occasion on this day.') }}</p>
          }
        </section>
        <section class="card ev-panel">
          <h3>{{ i18n.t('مبدل تاریخ', 'Date converter') }}</h3>
          <label class="ev-conv-label">{{ i18n.t('شمسی', 'Jalali') }}</label>
          <div class="ev-conv">
            <input class="input" type="text" inputmode="numeric" [value]="i18n.calNum(convJy)" (change)="setConv('convJy', $event); convFromJalali()" aria-label="Jalali year">
            <input class="input" type="text" inputmode="numeric" [value]="i18n.calNum(convJm)" (change)="setConv('convJm', $event); convFromJalali()" aria-label="Jalali month">
            <input class="input" type="text" inputmode="numeric" [value]="i18n.calNum(convJd)" (change)="setConv('convJd', $event); convFromJalali()" aria-label="Jalali day">
          </div>
          <label class="ev-conv-label">{{ i18n.t('میلادی', 'Gregorian') }}</label>
          <input class="input" type="date" [(ngModel)]="convIso" (ngModelChange)="convFromGregorian()">
          <label class="ev-conv-label" style="margin-top:12px">{{ i18n.t('قمری', 'Hijri') }}</label>
          <div class="ev-conv">
            <input class="input" type="text" inputmode="numeric" [value]="i18n.calNum(convHy)" (change)="setConv('convHy', $event); convFromHijri()" aria-label="Hijri year">
            <input class="input" type="text" inputmode="numeric" [value]="i18n.calNum(convHm)" (change)="setConv('convHm', $event); convFromHijri()" aria-label="Hijri month">
            <input class="input" type="text" inputmode="numeric" [value]="i18n.calNum(convHd)" (change)="setConv('convHd', $event); convFromHijri()" aria-label="Hijri day">
          </div>
        </section>
      </aside>
      </div>

      <div class="toolbar">
        <input class="input" style="flex:1 1 220px" [(ngModel)]="search"
               (ngModelChange)="onSearch()"
               [placeholder]="i18n.t('جست‌وجوی رویداد…', 'Search events…')"
               [attr.aria-label]="i18n.t('جست‌وجو', 'Search')">
        <select class="input" style="flex:0 1 200px" [(ngModel)]="holidayFilter"
                (ngModelChange)="load(1)" [attr.aria-label]="i18n.t('نوع رویداد', 'Event type')">
          <option value="">{{ i18n.t('همه رویدادها', 'All events') }}</option>
          <option value="true">{{ i18n.t('فقط تعطیلات', 'Holidays only') }}</option>
          <option value="false">{{ i18n.t('بدون تعطیلات', 'Non-holidays') }}</option>
        </select>
        <select class="input" style="flex:0 1 200px" [(ngModel)]="ordering"
                (ngModelChange)="load(1)" [attr.aria-label]="i18n.t('مرتب‌سازی', 'Ordering')">
          <option value="date">{{ i18n.t('نزدیک‌ترین تاریخ', 'Nearest date') }}</option>
          <option value="-date">{{ i18n.t('دورترین تاریخ', 'Farthest date') }}</option>
          <option value="title_fa">{{ i18n.t('عنوان', 'Title') }}</option>
        </select>
      </div>

      <section class="card">
        @if (loading() && !rows().length) {
          <p class="muted">{{ i18n.t('در حال بارگذاری…', 'Loading…') }}</p>
        } @else if (failed() && !rows().length) {
          <div class="empty">
            <p>{{ i18n.t('رویدادها از سرور دریافت نشد.', 'Events could not be loaded from the server.') }}</p>
            <button class="btn btn-ghost" (click)="load(page())">
              <app-icon name="refresh" [size]="16"></app-icon>{{ i18n.t('تلاش دوباره', 'Retry') }}
            </button>
          </div>
        } @else if (!rows().length) {
          <p class="empty">{{ i18n.t('رویدادی ثبت نشده است.', 'No events yet.') }}</p>
        } @else {
          <div class="table-wrap">
            <table class="tbl">
              <thead><tr>
                <th>{{ i18n.t('عنوان', 'Title') }}</th>
                <th>{{ i18n.t('تاریخ', 'Date') }}</th>
                <th>{{ i18n.t('توضیح', 'Description') }}</th>
                <th>{{ i18n.t('تعطیل', 'Holiday') }}</th>
                <th>{{ i18n.t('تکرار سالانه', 'Repeats yearly') }}</th>
                <th>{{ i18n.t('عملیات', 'Operations') }}</th>
              </tr></thead>
              <tbody>
                @for (row of rows(); track row.id) {
                  <tr>
                    <td>{{ titleOf(row) }}</td>
                    <td>{{ i18n.date(row.date, false) }}</td>
                    <td>{{ row.description || '—' }}</td>
                    <td>
                      @if (row.is_holiday) {
                        <span class="badge bad">{{ i18n.t('تعطیل', 'Holiday') }}</span>
                      } @else { — }
                    </td>
                    <td>{{ row.repeat_yearly ? i18n.t('بله', 'Yes') : i18n.t('خیر', 'No') }}</td>
                    <td>
                      @if (row.is_official) {
                        <span class="badge">{{ i18n.t('مناسبت رسمی', 'Official occasion') }}</span>
                      } @else {
                        <span class="ops">
                          <button class="btn btn-ghost btn-sm" (click)="openEdit(row)">
                            <app-icon name="edit" [size]="15"></app-icon>{{ i18n.t('ویرایش', 'Edit') }}
                          </button>
                          <button class="btn btn-danger btn-sm" (click)="deleteTarget.set(row)">
                            <app-icon name="trash" [size]="15"></app-icon>{{ i18n.t('حذف', 'Delete') }}
                          </button>
                        </span>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <app-pager [page]="page()" [count]="count()" [pageSize]="20"
                     (pageChange)="load($event)"></app-pager>
        }
      </section>
    </div>

    <app-modal [open]="formOpen()"
               [title]="editing() ? i18n.t('ویرایش رویداد', 'Edit event') : i18n.t('افزودن رویداد', 'Add event')"
               (close)="formOpen.set(false)">
      <div class="form-grid">
        <div class="field">
          <label>{{ i18n.t('عنوان فارسی', 'Persian title') }}</label>
          <input class="input" [(ngModel)]="form.title_fa" [class.invalid]="err('title_fa')">
          @if (err('title_fa')) { <span class="field-error">{{ err('title_fa') }}</span> }
        </div>
        <div class="field">
          <label>{{ i18n.t('عنوان انگلیسی', 'English title') }}</label>
          <input class="input" dir="ltr" [(ngModel)]="form.title_en" [class.invalid]="err('title_en')">
          @if (err('title_en')) { <span class="field-error">{{ err('title_en') }}</span> }
        </div>
        <div class="field">
          <label>{{ i18n.t('تاریخ', 'Date') }}</label>
          <app-date-picker [value]="form.date" [invalid]="!!err('date')"
                           (valueChange)="form.date = $event"></app-date-picker>
          @if (err('date')) { <span class="field-error">{{ err('date') }}</span> }
        </div>
        <div class="field">
          <label>{{ i18n.t('توضیح', 'Description') }}</label>
          <input class="input" [(ngModel)]="form.description" [class.invalid]="err('description')">
          @if (err('description')) { <span class="field-error">{{ err('description') }}</span> }
        </div>
        <label class="check">
          <input type="checkbox" [(ngModel)]="form.is_holiday">
          {{ i18n.t('تعطیل رسمی', 'Official holiday') }}
        </label>
        <label class="check">
          <input type="checkbox" [(ngModel)]="form.repeat_yearly">
          {{ i18n.t('تکرار سالانه', 'Repeat yearly') }}
        </label>
      </div>
      @if (err('non_field_errors')) { <p class="field-error">{{ err('non_field_errors') }}</p> }
      <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:20px;flex-wrap:wrap">
        <button class="btn btn-ghost" (click)="formOpen.set(false)">{{ i18n.t('انصراف', 'Cancel') }}</button>
        <button class="btn btn-primary" [disabled]="saving()" (click)="save()">
          {{ i18n.t('ذخیره', 'Save') }}
        </button>
      </div>
    </app-modal>

    @if (deleteTarget(); as row) {
      <app-confirm-delete [open]="true" [expected]="titleOf(row)"
                          [title]="i18n.t('حذف رویداد', 'Delete event')"
                          (close)="deleteTarget.set(null)"
                          (confirm)="doDelete(row)"></app-confirm-delete>
    }
  `,
  styles: [`
    /* Events calendar, selected-day label and date converter: Vazirmatn. */
    .ev-cal,.ev-cal button,.ev-cal select,.ev-cal option,.ev-sel-date,.ev-conv input{
      font-family:"Vazirmatn Variable",Vazirmatn,system-ui,-apple-system,"Segoe UI",sans-serif}
    .ev-layout{display:grid;grid-template-columns:minmax(0,400px) minmax(0,1fr);gap:16px;margin-bottom:18px;align-items:start}
    .ev-side{display:grid;gap:16px;min-width:0}
    .ev-panel h3{margin:0 0 10px;font-size:16px}
    .ev-sel-date{font-weight:800;color:var(--accent);margin:0 0 10px}
    .ev-occ{display:block;background:var(--accent-soft);border-radius:10px;padding:7px 10px;margin-bottom:7px;font-size:13px}
    .ev-conv{display:grid;grid-template-columns:1.4fr 1fr 1fr;gap:8px;margin-bottom:12px}
    .ev-conv-label{display:block;font-size:12px;color:var(--muted);font-weight:700;margin-bottom:6px}
    .ev-head{display:flex;align-items:center;gap:6px;flex-wrap:nowrap;margin-bottom:12px}
    .ev-sel{flex:1 1 auto;min-width:0;padding:8px}
    .ev-next{transform:scaleX(-1)}
    :host-context([dir="rtl"]) .ev-next{transform:none}
    :host-context([dir="rtl"]) .ev-head .icon-btn:first-child{transform:scaleX(-1)}
    .ev-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px}
    .ev-week span{text-align:center;font-size:12px;color:var(--muted);font-weight:700;padding:4px 0}
    .ev-week span:last-child{color:#E5484D}
    .ev-day{position:relative;min-height:44px;border:1px solid var(--border);border-radius:12px;padding:6px 2px 10px;cursor:pointer;
      background:var(--surface);color:var(--text);font:inherit;text-align:center;
      display:flex;flex-direction:column;align-items:center;gap:2px;overflow:hidden;min-width:0}
    .ev-day:hover{border-color:var(--accent)}
    .ev-day.selected{outline:2px solid var(--accent);outline-offset:-2px}
    .ev-day.today{background:linear-gradient(135deg,var(--accent),var(--accent-2,var(--accent)));color:#fff;border-color:transparent}
    .ev-day.holiday b,.ev-day.friday b{color:#E5484D}
    .ev-day.today b{color:#fff}
    .ev-dot{position:absolute;bottom:4px;inset-inline-start:50%;transform:translateX(50%);
      width:5px;height:5px;border-radius:50%;background:var(--accent)}
    .ev-day.today .ev-dot{background:#fff}
    @media (max-width:1000px){.ev-layout{grid-template-columns:minmax(0,1fr)}}
    .ev-all{margin:-4px 0 10px;font-size:12.5px;line-height:1.9}
    @media (max-width:700px){.ev-day{min-height:42px}.ev-sel{flex:1 1 110px}}
  `],
})
export class EventsPage {
  i18n = inject(I18n);
  private api = inject(Api);
  private toasts = inject(Toasts);

  rows = signal<CalendarEvent[]>([]);
  /** Calendar markers come from their own unfiltered load, so searching
   *  or paging the table never empties the calendar. */
  calEvents = signal<CalendarEvent[]>([]);
  count = signal(0);
  page = signal(1);
  loading = signal(true);
  failed = signal(false);
  formOpen = signal(false);
  editing = signal<CalendarEvent | null>(null);
  deleteTarget = signal<CalendarEvent | null>(null);
  saving = signal(false);
  errors = signal<Record<string, string[]>>({});

  search = '';
  holidayFilter = '';
  ordering = 'date';
  form = { title_fa: '', title_en: '', date: '', description: '', is_holiday: false, repeat_yearly: false };

  private today = todayJalali();
  viewYear = signal(this.today.jy);
  viewMonth = signal(this.today.jm);
  selectedDay = signal(this.today.jd);
  convJy = this.today.jy; convJm = this.today.jm; convJd = this.today.jd;
  convHy = 0; convHm = 0; convHd = 0;
  convIso = jalaliToIso(this.today.jy, this.today.jm, this.today.jd);
  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() { this.load(1); this.loadCalEvents(); this.syncConvHijri(); }

  months(): string[] { return this.i18n.lang() === 'fa' ? JALALI_MONTHS_FA : JALALI_MONTHS_EN; }
  weekdays(): string[] {
    return this.i18n.lang() === 'fa' ? WEEKDAYS_SHORT_FA : WEEKDAYS_SHORT_EN;
  }
  years(): number[] {
    return Array.from({ length: 41 }, (_, i) => this.today.jy - 20 + i);
  }
  setMonth(e: Event): void { this.viewMonth.set(Number((e.target as HTMLSelectElement).value)); }
  setYear(e: Event): void { this.viewYear.set(Number((e.target as HTMLSelectElement).value)); }
  shiftMonth(delta: number): void {
    let m = this.viewMonth() + delta;
    let y = this.viewYear();
    if (m < 1) { m = 12; y--; }
    if (m > 12) { m = 1; y++; }
    this.viewMonth.set(m); this.viewYear.set(y);
    this.selectedDay.set(Math.min(this.selectedDay(), jalaliMonthLength(y, m)));
  }
  goToday(): void {
    this.viewYear.set(this.today.jy); this.viewMonth.set(this.today.jm);
    this.selectedDay.set(this.today.jd);
  }
  isFriday(day: number): boolean {
    const g = toGregorian(this.viewYear(), this.viewMonth(), day);
    return new Date(g.gy, g.gm - 1, g.gd).getDay() === 5;
  }
  selectedLabel(): string {
    const m = this.months()[this.viewMonth() - 1];
    return `${this.i18n.calNum(this.selectedDay())} ${m} ${this.i18n.calNum(this.viewYear())}`;
  }
  selectedTitles(): string[] { return this.dayTitles(this.selectedDay()); }
  setConv(field: 'convJy' | 'convJm' | 'convJd' | 'convHy' | 'convHm' | 'convHd', e: Event): void {
    const raw = latinDigits((e.target as HTMLInputElement).value).replace(/[^0-9]/g, '');
    this[field] = raw ? Number(raw) : 0;
  }
  convFromJalali(): void {
    const y = Number(this.convJy), m = Number(this.convJm), d = Number(this.convJd);
    if (y > 0 && m >= 1 && m <= 12 && d >= 1 && d <= jalaliMonthLength(y, m)) {
      this.convIso = jalaliToIso(y, m, d);
      this.syncConvHijri();
    }
  }
  convFromGregorian(): void {
    const j = isoToJalali(this.convIso);
    if (j) { this.convJy = j.jy; this.convJm = j.jm; this.convJd = j.jd; this.syncConvHijri(); }
  }
  convFromHijri(): void {
    const y = Number(this.convHy), m = Number(this.convHm), d = Number(this.convHd);
    if (y > 0 && m >= 1 && m <= 12 && d >= 1 && d <= 30) {
      const g = hijriToGregorian(y, m, Math.min(d, hijriMonthLength(y, m)));
      this.convIso = `${g.gy}-${String(g.gm).padStart(2, '0')}-${String(g.gd).padStart(2, '0')}`;
      const j = toJalaali(g.gy, g.gm, g.gd);
      this.convJy = j.jy; this.convJm = j.jm; this.convJd = j.jd;
    }
  }
  private syncConvHijri(): void {
    const g = toGregorian(this.convJy, this.convJm, this.convJd);
    const h = gregorianToHijri(g.gy, g.gm, g.gd);
    this.convHy = h.hy; this.convHm = h.hm; this.convHd = h.hd;
  }
  selectedWeekday(): string {
    const g = toGregorian(this.viewYear(), this.viewMonth(), this.selectedDay());
    const idx = weekdayIndex(g.gy, g.gm, g.gd);
    return this.i18n.lang() === 'fa' ? WEEKDAYS_FA[idx] : WEEKDAYS_EN[idx];
  }
  allCalendarsLabel(): string {
    const fa = this.i18n.lang() === 'fa';
    const g = toGregorian(this.viewYear(), this.viewMonth(), this.selectedDay());
    const h = gregorianToHijri(g.gy, g.gm, g.gd);
    const num = (v: number) => this.i18n.calNum(v);
    const gm = fa ? GREGORIAN_MONTHS_FA[g.gm - 1] : GREGORIAN_MONTHS_EN[g.gm - 1];
    const hm = fa ? HIJRI_MONTHS_FA[h.hm - 1] : HIJRI_MONTHS_EN[h.hm - 1];
    return [
      `${this.i18n.t('میلادی', 'Gregorian')}: ${num(g.gd)} ${gm} ${num(g.gy)}`,
      `${this.i18n.t('قمری', 'Hijri')}: ${num(h.hd)} ${hm} ${num(h.hy)}`,
    ].join(' • ');
  }
  loadCalEvents(): void {
    this.api.get<Paged<CalendarEvent>>('calendar/events/', { page_size: 100 }, false).subscribe({
      next: (res) => this.calEvents.set(res.results),
      error: () => undefined,
    });
  }

  cells(): number[] {
    const y = this.viewYear(); const m = this.viewMonth();
    const g = toGregorian(y, m, 1);
    const first = (new Date(g.gy, g.gm - 1, g.gd).getDay() + 1) % 7;
    const length = jalaliMonthLength(y, m);
    const cells = [...Array(first).fill(0), ...Array.from({ length }, (_, i) => i + 1)];
    while (cells.length % 7) cells.push(0);
    return cells;
  }
  isToday(day: number): boolean {
    return this.viewYear() === this.today.jy && this.viewMonth() === this.today.jm && day === this.today.jd;
  }
  dayHoliday(day: number): boolean {
    return occasionsOn(this.viewYear(), this.viewMonth(), day).some((o) => o.holiday)
      || this.eventsOn(day).some((e) => e.is_holiday);
  }
  private eventsOn(day: number): CalendarEvent[] {
    const iso = jalaliToIso(this.viewYear(), this.viewMonth(), day);
    return this.calEvents().filter((e) => {
      if (e.date?.slice(0, 10) === iso) return true;
      if (!e.repeat_yearly) return false;
      const j = isoToJalali(e.date);
      return !!j && j.jm === this.viewMonth() && j.jd === day;
    });
  }
  dayTitles(day: number): string[] {
    const official = occasionsOn(this.viewYear(), this.viewMonth(), day)
      .map((o) => (this.i18n.lang() === 'fa' ? o.fa : o.en));
    return [...official, ...this.eventsOn(day).map((e) => this.titleOf(e))].slice(0, 3);
  }
  titleOf(row: CalendarEvent): string {
    return this.i18n.lang() === 'fa' ? row.title_fa : (row.title_en || row.title_fa);
  }
  err(field: string): string { return this.errors()[field]?.[0] ?? ''; }

  onSearch(): void {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.load(1), 350);
  }

  load(page: number): void {
    this.page.set(page);
    this.loading.set(true);
    this.failed.set(false);
    const params: Record<string, string | number> = {
      page, page_size: 20, ordering: this.ordering,
    };
    if (this.search.trim()) params['search'] = this.search.trim();
    if (this.holidayFilter) params['is_holiday'] = this.holidayFilter;
    this.api.get<Paged<CalendarEvent>>('calendar/events/', params, false).subscribe({
      next: (res) => { this.rows.set(res.results); this.count.set(res.count); this.loading.set(false); },
      error: () => { this.loading.set(false); this.failed.set(true); },
    });
  }

  openAdd(): void {
    this.editing.set(null);
    this.form = {
      title_fa: '', title_en: '', date: jalaliToIso(this.viewYear(), this.viewMonth(), this.selectedDay()),
      description: '', is_holiday: false, repeat_yearly: false,
    };
    this.errors.set({});
    this.formOpen.set(true);
  }
  openEdit(row: CalendarEvent): void {
    this.editing.set(row);
    this.form = {
      title_fa: row.title_fa, title_en: row.title_en, date: row.date?.slice(0, 10) ?? '',
      description: row.description ?? '', is_holiday: row.is_holiday,
      repeat_yearly: row.repeat_yearly,
    };
    this.errors.set({});
    this.formOpen.set(true);
  }
  save(): void {
    const local: Record<string, string[]> = {};
    if (!this.form.title_fa.trim()) local['title_fa'] = [this.i18n.t('عنوان فارسی الزامی است.', 'Persian title is required.')];
    if (!this.form.title_en.trim()) local['title_en'] = [this.i18n.t('عنوان انگلیسی الزامی است.', 'English title is required.')];
    if (!this.form.date) local['date'] = [this.i18n.t('تاریخ را انتخاب کنید.', 'Choose a date.')];
    if (Object.keys(local).length) { this.errors.set(local); return; }
    this.saving.set(true);
    const payload = { ...this.form, title_fa: this.form.title_fa.trim(), title_en: this.form.title_en.trim() };
    const req = this.editing()
      ? this.api.patch(`calendar/events/${this.editing()!.id}/`, payload)
      : this.api.post('calendar/events/', payload);
    req.subscribe({
      next: () => {
        this.saving.set(false);
        this.formOpen.set(false);
        this.toasts.ok(this.i18n.t('رویداد ذخیره شد.', 'Event saved.'));
        this.load(this.page());
        this.loadCalEvents();
      },
      error: (e: unknown) => {
        this.saving.set(false);
        this.errors.set((e as ApiError).fields ?? {});
      },
    });
  }
  doDelete(row: CalendarEvent): void {
    this.api.delete(`calendar/events/${row.id}/`).subscribe({
      next: () => {
        this.deleteTarget.set(null);
        this.toasts.ok(this.i18n.t('رویداد حذف شد.', 'Event deleted.'));
        this.load(this.page());
        this.loadCalEvents();
      },
      error: () => this.deleteTarget.set(null),
    });
  }
}
