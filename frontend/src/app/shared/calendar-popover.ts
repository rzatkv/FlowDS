import { Component, ElementRef, HostListener, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, Paged, Toasts } from '../core/api';
import { I18n, latinDigits } from '../core/i18n';
import {
  GREGORIAN_MONTHS_EN, GREGORIAN_MONTHS_FA, HIJRI_MONTHS_EN, HIJRI_MONTHS_FA,
  JALALI_MONTHS_EN, JALALI_MONTHS_FA, WEEKDAYS_EN, WEEKDAYS_FA,
  WEEKDAYS_SHORT_EN, WEEKDAYS_SHORT_FA, gregorianMonthLength, gregorianToHijri,
  gregorianToIso, hijriMonthLength, hijriToGregorian, isoToJalali, jalaliMonthLength,
  occasionsOn, todayGregorian, todayHijri, todayJalali, toGregorian,
  toJalaali, weekdayIndex,
} from '../core/jalali';
import { Icon } from './icon';

interface CalEvent {
  id: number; title_fa: string; title_en: string; date: string;
  is_holiday: boolean; repeat_yearly: boolean;
}

type CalMode = 'jalali' | 'gregorian' | 'hijri';

/** LMP-style header calendar (left of the bell): Shamsi / Gregorian / Hijri
 *  month views (Shamsi default), occasions fa+en offline, three-way date
 *  converter, and add-event for the selected day. Persian digits and
 *  Vazirmatn throughout the popover. */
@Component({
  selector: 'app-calendar-popover',
  standalone: true,
  imports: [FormsModule, Icon],
  template: `
    <div class="cal-wrap">
      <button type="button" class="btn btn-ghost icon-btn" (click)="toggle()"
              [attr.aria-label]="i18n.t('تقویم', 'Calendar')"
              [attr.aria-expanded]="open()"
              [title]="i18n.t('تقویم', 'Calendar')">
        <app-icon name="calendar" [size]="20"></app-icon>
      </button>
      @if (open()) {
        <div class="cal-pop glass" role="dialog" [attr.aria-label]="i18n.t('تقویم', 'Calendar')">
          <div class="cal-modes" role="tablist" [attr.aria-label]="i18n.t('نوع تقویم', 'Calendar type')">
            <button type="button" role="tab" [class.active]="mode() === 'jalali'"
                    [attr.aria-selected]="mode() === 'jalali'" (click)="setMode('jalali')">
              {{ i18n.t('شمسی', 'Jalali') }}</button>
            <button type="button" role="tab" [class.active]="mode() === 'gregorian'"
                    [attr.aria-selected]="mode() === 'gregorian'" (click)="setMode('gregorian')">
              {{ i18n.t('میلادی', 'Gregorian') }}</button>
            <button type="button" role="tab" [class.active]="mode() === 'hijri'"
                    [attr.aria-selected]="mode() === 'hijri'" (click)="setMode('hijri')">
              {{ i18n.t('قمری', 'Hijri') }}</button>
          </div>

          <div class="cal-head">
            <button type="button" class="icon-btn cal-prev" (click)="shiftMonth(-1)"
                    [attr.aria-label]="i18n.t('ماه قبل', 'Previous month')">
              <app-icon name="chevron" [size]="16"></app-icon>
            </button>
            <select class="input cal-sel" [value]="viewMonth()" (change)="setMonth($event)"
                    [attr.aria-label]="i18n.t('ماه', 'Month')">
              @for (m of months(); track $index) { <option [value]="$index + 1" [selected]="viewMonth() === $index + 1">{{ m }}</option> }
            </select>
            <select class="input cal-sel cal-year" [value]="viewYear()" (change)="setYear($event)"
                    [attr.aria-label]="i18n.t('سال', 'Year')">
              @for (y of years(); track y) { <option [value]="y" [selected]="viewYear() === y">{{ i18n.calNum(y) }}</option> }
            </select>
            <button type="button" class="icon-btn cal-next" (click)="shiftMonth(1)"
                    [attr.aria-label]="i18n.t('ماه بعد', 'Next month')">
              <app-icon name="chevron" [size]="16"></app-icon>
            </button>
          </div>

          <div class="cal-grid cal-week">
            @for (d of weekdays(); track $index) { <span [class.fri]="$index === 6">{{ d }}</span> }
          </div>
          <div class="cal-grid">
            @for (cell of cells(); track $index) {
              @if (cell === 0) {
                <span></span>
              } @else {
                <button type="button" class="cal-day"
                        [class.today]="isToday(cell)"
                        [class.selected]="selected() === cell"
                        [class.holiday]="dayHoliday(cell)"
                        [attr.title]="dayTitle(cell)"
                        (click)="selectDay(cell)">
                  {{ i18n.calNum(cell) }}
                  @if (dayHasEvent(cell)) { <span class="cal-dot"></span> }
                </button>
              }
            }
          </div>

          <div class="cal-info">
            <b>{{ selectedWeekday() }}، {{ selectedLabel() }}</b>
            <p class="cal-all">{{ allCalendarsLabel() }}</p>
            @if (selectedOccasions().length) {
              <ul class="cal-occ-list">
                @for (o of selectedOccasions(); track o.text) {
                  <li [class.holiday]="o.holiday">{{ o.text }}</li>
                }
              </ul>
            } @else {
              <p class="muted">{{ i18n.t('مناسبتی در این روز نیست.', 'No occasion on this day.') }}</p>
            }
          </div>

          <div class="cal-conv">
            <b>{{ i18n.t('مبدل تاریخ', 'Date converter') }}</b>
            <div class="cal-conv-row">
              <span>{{ i18n.t('شمسی', 'Jalali') }}</span>
              <input class="input" type="text" inputmode="numeric" [value]="i18n.calNum(conv.jy)" (change)="setConv('jy', $event); fromJalali()"
                     [attr.aria-label]="i18n.t('سال شمسی', 'Jalali year')">
              <input class="input" type="text" inputmode="numeric" [value]="i18n.calNum(conv.jm)" (change)="setConv('jm', $event); fromJalali()" [attr.aria-label]="i18n.t('ماه شمسی', 'Jalali month')">
              <input class="input" type="text" inputmode="numeric" [value]="i18n.calNum(conv.jd)" (change)="setConv('jd', $event); fromJalali()" [attr.aria-label]="i18n.t('روز شمسی', 'Jalali day')">
            </div>
            <div class="cal-conv-row">
              <span>{{ i18n.t('میلادی', 'Gregorian') }}</span>
              <input class="input" type="text" inputmode="numeric" [value]="i18n.calNum(conv.gy)" (change)="setConv('gy', $event); fromGregorian()"
                     [attr.aria-label]="i18n.t('سال میلادی', 'Gregorian year')">
              <input class="input" type="text" inputmode="numeric" [value]="i18n.calNum(conv.gm)" (change)="setConv('gm', $event); fromGregorian()" [attr.aria-label]="i18n.t('ماه میلادی', 'Gregorian month')">
              <input class="input" type="text" inputmode="numeric" [value]="i18n.calNum(conv.gd)" (change)="setConv('gd', $event); fromGregorian()" [attr.aria-label]="i18n.t('روز میلادی', 'Gregorian day')">
            </div>
            <div class="cal-conv-row">
              <span>{{ i18n.t('قمری', 'Hijri') }}</span>
              <input class="input" type="text" inputmode="numeric" [value]="i18n.calNum(conv.hy)" (change)="setConv('hy', $event); fromHijri()"
                     [attr.aria-label]="i18n.t('سال قمری', 'Hijri year')">
              <input class="input" type="text" inputmode="numeric" [value]="i18n.calNum(conv.hm)" (change)="setConv('hm', $event); fromHijri()" [attr.aria-label]="i18n.t('ماه قمری', 'Hijri month')">
              <input class="input" type="text" inputmode="numeric" [value]="i18n.calNum(conv.hd)" (change)="setConv('hd', $event); fromHijri()" [attr.aria-label]="i18n.t('روز قمری', 'Hijri day')">
            </div>
          </div>

          <div class="cal-add">
            @if (!addOpen()) {
              <button type="button" class="btn btn-ghost btn-sm cal-wide" (click)="addOpen.set(true)">
                <app-icon name="plus" [size]="16"></app-icon>
                {{ i18n.t('ثبت رویداد در این روز', 'Add event on this day') }}
              </button>
            } @else {
              <b>{{ i18n.t('رویداد جدید', 'New event') }} — {{ selectedLabel() }}</b>
              <input class="input" [(ngModel)]="form.title_fa"
                     [placeholder]="i18n.t('عنوان فارسی', 'Persian title')"
                     [attr.aria-label]="i18n.t('عنوان فارسی', 'Persian title')">
              <input class="input" dir="ltr" [(ngModel)]="form.title_en"
                     [placeholder]="i18n.t('عنوان انگلیسی', 'English title')"
                     [attr.aria-label]="i18n.t('عنوان انگلیسی', 'English title')">
              <div class="cal-add-flags">
                <label class="check"><input type="checkbox" [(ngModel)]="form.is_holiday">
                  {{ i18n.t('تعطیل رسمی', 'Official holiday') }}</label>
                <label class="check"><input type="checkbox" [(ngModel)]="form.repeat_yearly">
                  {{ i18n.t('تکرار سالانه', 'Repeat yearly') }}</label>
              </div>
              @if (formError()) { <p class="field-error">{{ formError() }}</p> }
              <div class="cal-add-btns">
                <button type="button" class="btn btn-ghost btn-sm" (click)="addOpen.set(false)">
                  {{ i18n.t('انصراف', 'Cancel') }}</button>
                <button type="button" class="btn btn-primary btn-sm" [disabled]="saving()" (click)="saveEvent()">
                  {{ i18n.t('ذخیره رویداد', 'Save event') }}</button>
              </div>
            }
          </div>

          <button type="button" class="btn btn-ghost btn-sm cal-wide" (click)="goToday()">
            {{ i18n.t('بازگشت به امروز', 'Back to today') }}
          </button>
        </div>
      }
    </div>
  `,
  styles: [`
    /* Header calendar, converter and event form: Vazirmatn, always. */
    .cal-wrap,.cal-wrap button,.cal-wrap select,.cal-wrap input,.cal-wrap option{
      font-family:"Vazirmatn Variable",Vazirmatn,system-ui,-apple-system,"Segoe UI",sans-serif}
    .cal-wrap{position:relative;display:flex}
    /* match the other topbar icon buttons (child component: shell rules don't reach it) */
    .cal-wrap>.icon-btn{width:38px;height:38px;min-height:38px;border-radius:999px;flex:none;
      background:var(--surface);border:1px solid var(--border);display:inline-grid;place-items:center;padding:0}
    .cal-pop{position:absolute;z-index:90;top:calc(100% + 8px);inset-inline-end:0;
      width:min(364px,calc(100vw - 24px));padding:16px;border-radius:20px;background:var(--surface-solid);
      box-shadow:0 24px 60px rgba(15,18,40,.30);max-height:min(86dvh,760px);overflow:auto}
    .cal-modes{display:flex;gap:4px;background:var(--surface-2);border-radius:12px;padding:4px;margin-bottom:12px}
    .cal-modes button{flex:1;border:0;background:transparent;color:var(--muted);font:inherit;font-weight:800;
      font-size:13px;padding:7px 4px;border-radius:9px;cursor:pointer}
    .cal-modes button.active{background:var(--gradient);color:#fff}
    .cal-head{display:flex;align-items:center;gap:6px;margin-bottom:10px}
    .cal-sel{flex:1;min-width:0;padding:7px 8px}
    .cal-year{flex:0 1 96px}
    .cal-next{transform:scaleX(-1)}
    :host-context([dir="rtl"]) .cal-next{transform:none}
    :host-context([dir="rtl"]) .cal-prev{transform:scaleX(-1)}
    .cal-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:3px}
    .cal-week span{text-align:center;font-size:12px;color:var(--muted);font-weight:800;padding:4px 0}
    .cal-week span.fri{color:#E5484D}
    .cal-day{position:relative;border:0;background:transparent;color:var(--text);border-radius:10px;
      padding:8px 0 10px;font:inherit;font-size:13.5px;cursor:pointer}
    .cal-day:hover{background:var(--accent-soft)}
    .cal-day.today{outline:1.5px solid var(--accent);outline-offset:-1.5px;font-weight:900}
    .cal-day.selected{background:var(--gradient);color:#fff;font-weight:900}
    .cal-day.holiday{color:#E5484D;font-weight:800}
    .cal-day.selected.holiday{color:#fff}
    .cal-dot{position:absolute;bottom:3px;inset-inline-start:50%;transform:translateX(50%);
      width:5px;height:5px;border-radius:50%;background:var(--accent)}
    :host-context([dir="ltr"]) .cal-dot{transform:translateX(-50%)}
    .cal-day.selected .cal-dot{background:#fff}
    .cal-info{margin-top:12px;border-top:1px solid var(--border);padding-top:10px;font-size:13px}
    .cal-all{margin:4px 0 0;color:var(--muted);font-size:12.5px;line-height:1.9;white-space:pre-line}
    .cal-occ-list{margin:8px 0 0;padding-inline-start:18px;line-height:1.9}
    .cal-occ-list li.holiday{color:#E5484D;font-weight:700}
    .cal-info p.muted{margin:6px 0 0}
    .cal-conv{margin-top:12px;border-top:1px solid var(--border);padding-top:10px;font-size:13px;
      display:flex;flex-direction:column;gap:8px}
    .cal-conv-row{display:flex;align-items:center;gap:6px}
    .cal-conv-row span{flex:0 0 52px;color:var(--muted);font-weight:700}
    .cal-conv-row .input{flex:1;min-width:0;padding:7px 8px;text-align:center}
    .cal-add{margin-top:12px;border-top:1px solid var(--border);padding-top:10px;font-size:13px;
      display:flex;flex-direction:column;gap:8px}
    .cal-add-flags{display:flex;gap:16px;flex-wrap:wrap}
    .cal-add-btns{display:flex;gap:8px;justify-content:flex-end}
    .cal-wide{width:100%;justify-content:center;margin-top:4px}
    @media (max-width:900px){
      .cal-pop{position:fixed;top:calc(66px + env(safe-area-inset-top,0px));inset-inline:12px;width:auto;max-width:none;max-height:calc(100dvh - 84px)}
    }
  `],
})
export class CalendarPopover {
  i18n = inject(I18n);
  private api = inject(Api);
  private toasts = inject(Toasts);
  private host = inject(ElementRef<HTMLElement>);

  open = signal(false);
  mode = signal<CalMode>('jalali');
  private todayJ = todayJalali();
  viewYear = signal(this.todayJ.jy);
  viewMonth = signal(this.todayJ.jm);
  selected = signal(this.todayJ.jd);
  private apiEvents = signal<CalEvent[]>([]);

  addOpen = signal(false);
  saving = signal(false);
  formError = signal('');
  form = { title_fa: '', title_en: '', is_holiday: false, repeat_yearly: false };

  conv = { jy: 0, jm: 0, jd: 0, gy: 0, gm: 0, gd: 0, hy: 0, hm: 0, hd: 0 };

  constructor() { this.syncConverter(this.selectedGregorian()); }

  @HostListener('document:click', ['$event'])
  onDocumentClick(e: Event): void {
    if (this.open() && !this.host.nativeElement.contains(e.target as Node)) {
      this.open.set(false);
    }
  }
  @HostListener('document:keydown.escape')
  onEscape(): void { this.open.set(false); }

  toggle(): void {
    this.open.set(!this.open());
    if (this.open()) this.loadEvents();
  }

  private loadEvents(): void {
    // Offline occasions work without the API; merge backend events when present.
    this.api.get<Paged<CalEvent>>('calendar/events/', { page_size: 100 }, false).subscribe({
      next: (res) => this.apiEvents.set(res.results),
      error: () => undefined,
    });
  }

  private get fa(): boolean { return this.i18n.lang() === 'fa'; }

  months(): string[] {
    if (this.mode() === 'jalali') return this.fa ? JALALI_MONTHS_FA : JALALI_MONTHS_EN;
    if (this.mode() === 'gregorian') return this.fa ? GREGORIAN_MONTHS_FA : GREGORIAN_MONTHS_EN;
    return this.fa ? HIJRI_MONTHS_FA : HIJRI_MONTHS_EN;
  }
  weekdays(): string[] { return this.fa ? WEEKDAYS_SHORT_FA : WEEKDAYS_SHORT_EN; }
  years(): number[] {
    const base = this.todayInMode().y;
    return Array.from({ length: 41 }, (_, i) => base - 20 + i);
  }

  private todayInMode(): { y: number; m: number; d: number } {
    if (this.mode() === 'jalali') { const t = todayJalali(); return { y: t.jy, m: t.jm, d: t.jd }; }
    if (this.mode() === 'gregorian') { const t = todayGregorian(); return { y: t.gy, m: t.gm, d: t.gd }; }
    const t = todayHijri(); return { y: t.hy, m: t.hm, d: t.hd };
  }
  private monthLength(y: number, m: number): number {
    if (this.mode() === 'jalali') return jalaliMonthLength(y, m);
    if (this.mode() === 'gregorian') return gregorianMonthLength(y, m);
    return hijriMonthLength(y, m);
  }
  private dayToGregorian(y: number, m: number, d: number): { gy: number; gm: number; gd: number } {
    if (this.mode() === 'jalali') return toGregorian(y, m, d);
    if (this.mode() === 'gregorian') return { gy: y, gm: m, gd: d };
    return hijriToGregorian(y, m, d);
  }
  private gregorianToMode(g: { gy: number; gm: number; gd: number }): { y: number; m: number; d: number } {
    if (this.mode() === 'jalali') { const j = toJalaali(g.gy, g.gm, g.gd); return { y: j.jy, m: j.jm, d: j.jd }; }
    if (this.mode() === 'gregorian') return { y: g.gy, m: g.gm, d: g.gd };
    const h = gregorianToHijri(g.gy, g.gm, g.gd); return { y: h.hy, m: h.hm, d: h.hd };
  }

  setMode(mode: CalMode): void {
    if (mode === this.mode()) return;
    const g = this.selectedGregorian();
    this.mode.set(mode);
    const v = this.gregorianToMode(g);
    this.viewYear.set(v.y); this.viewMonth.set(v.m); this.selected.set(v.d);
  }
  setMonth(e: Event): void {
    this.viewMonth.set(Number((e.target as HTMLSelectElement).value));
    this.clampSelected();
  }
  setYear(e: Event): void {
    this.viewYear.set(Number((e.target as HTMLSelectElement).value));
    this.clampSelected();
  }
  shiftMonth(delta: number): void {
    let m = this.viewMonth() + delta;
    let y = this.viewYear();
    if (m < 1) { m = 12; y--; }
    if (m > 12) { m = 1; y++; }
    this.viewMonth.set(m); this.viewYear.set(y);
    this.clampSelected();
  }
  private clampSelected(): void {
    this.selected.set(Math.min(this.selected(), this.monthLength(this.viewYear(), this.viewMonth())));
    this.syncConverter(this.selectedGregorian());
  }
  goToday(): void {
    const t = this.todayInMode();
    this.viewYear.set(t.y); this.viewMonth.set(t.m); this.selected.set(t.d);
    this.syncConverter(this.selectedGregorian());
  }
  selectDay(day: number): void {
    this.selected.set(day);
    this.syncConverter(this.selectedGregorian());
  }

  cells(): number[] {
    const y = this.viewYear(); const m = this.viewMonth();
    const g = this.dayToGregorian(y, m, 1);
    const first = weekdayIndex(g.gy, g.gm, g.gd);
    const length = this.monthLength(y, m);
    return [...Array(first).fill(0), ...Array.from({ length }, (_, i) => i + 1)];
  }
  isToday(day: number): boolean {
    const t = this.todayInMode();
    return this.viewYear() === t.y && this.viewMonth() === t.m && day === t.d;
  }

  private jalaliOf(day: number): { jy: number; jm: number; jd: number } {
    const g = this.dayToGregorian(this.viewYear(), this.viewMonth(), day);
    return toJalaali(g.gy, g.gm, g.gd);
  }
  private eventsOn(day: number): CalEvent[] {
    const g = this.dayToGregorian(this.viewYear(), this.viewMonth(), day);
    const iso = gregorianToIso(g.gy, g.gm, g.gd);
    const j = toJalaali(g.gy, g.gm, g.gd);
    return this.apiEvents().filter((e) => {
      if (e.date?.slice(0, 10) === iso) return true;
      if (!e.repeat_yearly) return false;
      const ej = isoToJalali(e.date);
      return !!ej && ej.jm === j.jm && ej.jd === j.jd;
    });
  }
  dayHoliday(day: number): boolean {
    const j = this.jalaliOf(day);
    const g = this.dayToGregorian(this.viewYear(), this.viewMonth(), day);
    return weekdayIndex(g.gy, g.gm, g.gd) === 6
      || occasionsOn(j.jy, j.jm, j.jd).some((o) => o.holiday)
      || this.eventsOn(day).some((e) => e.is_holiday);
  }
  dayHasEvent(day: number): boolean { return this.eventsOn(day).length > 0; }
  dayTitle(day: number): string {
    const j = this.jalaliOf(day);
    return [
      ...occasionsOn(j.jy, j.jm, j.jd).map((o) => (this.fa ? o.fa : o.en)),
      ...this.eventsOn(day).map((e) => (this.fa ? e.title_fa : (e.title_en || e.title_fa))),
    ].join('، ');
  }

  selectedGregorian(): { gy: number; gm: number; gd: number } {
    return this.dayToGregorian(this.viewYear(), this.viewMonth(), this.selected());
  }
  selectedLabel(): string {
    const month = this.months()[this.viewMonth() - 1];
    return this.i18n.calNum(`${this.selected()} ${month} ${this.viewYear()}`);
  }
  selectedWeekday(): string {
    const g = this.selectedGregorian();
    const idx = weekdayIndex(g.gy, g.gm, g.gd);
    return this.fa ? WEEKDAYS_FA[idx] : WEEKDAYS_EN[idx];
  }
  allCalendarsLabel(): string {
    const g = this.selectedGregorian();
    const j = toJalaali(g.gy, g.gm, g.gd);
    const h = gregorianToHijri(g.gy, g.gm, g.gd);
    const jm = this.fa ? JALALI_MONTHS_FA[j.jm - 1] : JALALI_MONTHS_EN[j.jm - 1];
    const gm = this.fa ? GREGORIAN_MONTHS_FA[g.gm - 1] : GREGORIAN_MONTHS_EN[g.gm - 1];
    const hm = this.fa ? HIJRI_MONTHS_FA[h.hm - 1] : HIJRI_MONTHS_EN[h.hm - 1];
    const num = (v: number) => this.i18n.calNum(v);
    return [
      `${this.i18n.t('شمسی', 'Jalali')}: ${num(j.jd)} ${jm} ${num(j.jy)} • ${this.i18n.t('میلادی', 'Gregorian')}: ${num(g.gd)} ${gm} ${num(g.gy)}`,
      `${this.i18n.t('قمری', 'Hijri')}: ${num(h.hd)} ${hm} ${num(h.hy)}`,
    ].join('\n');
  }
  selectedOccasions(): { text: string; holiday: boolean }[] {
    const j = this.jalaliOf(this.selected());
    return [
      ...occasionsOn(j.jy, j.jm, j.jd)
        .map((o) => ({ text: this.fa ? o.fa : o.en, holiday: o.holiday })),
      ...this.eventsOn(this.selected())
        .map((e) => ({ text: this.fa ? e.title_fa : (e.title_en || e.title_fa), holiday: e.is_holiday })),
    ];
  }

  private syncConverter(g: { gy: number; gm: number; gd: number }): void {
    const j = toJalaali(g.gy, g.gm, g.gd);
    const h = gregorianToHijri(g.gy, g.gm, g.gd);
    this.conv = {
      jy: j.jy, jm: j.jm, jd: j.jd,
      gy: g.gy, gm: g.gm, gd: g.gd,
      hy: h.hy, hm: h.hm, hd: h.hd,
    };
  }
  /** Converter fields show Persian digits in the Persian UI; parse back. */
  setConv(field: keyof typeof this.conv, e: Event): void {
    const raw = latinDigits((e.target as HTMLInputElement).value).replace(/[^0-9]/g, '');
    this.conv[field] = raw ? Number(raw) : 0;
  }
  fromJalali(): void {
    const { jy, jm, jd } = this.conv;
    if (!jy || jm < 1 || jm > 12 || jd < 1 || jd > jalaliMonthLength(jy, jm)) return;
    this.syncConverter(toGregorian(jy, jm, jd));
  }
  fromGregorian(): void {
    const { gy, gm, gd } = this.conv;
    if (!gy || gm < 1 || gm > 12 || gd < 1 || gd > gregorianMonthLength(gy, gm)) return;
    this.syncConverter({ gy, gm, gd });
  }
  fromHijri(): void {
    const { hy, hm, hd } = this.conv;
    if (!hy || hm < 1 || hm > 12 || hd < 1 || hd > 30) return;
    this.syncConverter(hijriToGregorian(hy, hm, Math.min(hd, hijriMonthLength(hy, hm))));
  }

  saveEvent(): void {
    const titleFa = this.form.title_fa.trim();
    const titleEn = this.form.title_en.trim();
    if (!titleFa && !titleEn) {
      this.formError.set(this.i18n.t('عنوان رویداد را وارد کنید.', 'Enter the event title.'));
      return;
    }
    this.formError.set('');
    this.saving.set(true);
    const g = this.selectedGregorian();
    const j = toJalaali(g.gy, g.gm, g.gd);
    this.api.post('calendar/events/', {
      title_fa: titleFa || titleEn,
      title_en: titleEn || titleFa,
      date: gregorianToIso(g.gy, g.gm, g.gd),
      jalali_date: `${j.jy}/${String(j.jm).padStart(2, '0')}/${String(j.jd).padStart(2, '0')}`,
      description: '',
      is_holiday: this.form.is_holiday,
      repeat_yearly: this.form.repeat_yearly,
    }).subscribe({
      next: () => {
        this.saving.set(false);
        this.addOpen.set(false);
        this.form = { title_fa: '', title_en: '', is_holiday: false, repeat_yearly: false };
        this.toasts.ok(this.i18n.t('رویداد ذخیره شد.', 'Event saved.'));
        this.loadEvents(); // the new event shows in the calendar immediately
      },
      error: () => this.saving.set(false),
    });
  }
}
