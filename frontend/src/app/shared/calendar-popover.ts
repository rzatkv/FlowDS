import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, Paged } from '../core/api';
import { I18n } from '../core/i18n';
import {
  JALALI_MONTHS_EN, JALALI_MONTHS_FA, WEEKDAYS_FA, isoToJalali, jalaliMonthLength,
  jalaliToIso, occasionsOn, todayJalali, toGregorian, toJalaali,
} from '../core/jalali';
import { Icon } from './icon';

interface CalEvent {
  id: number; title_fa: string; title_en: string; date: string;
  is_holiday: boolean; repeat_yearly: boolean;
}

/** LMP-style header calendar: Shamsi month, occasions (offline + API),
 *  Shamsi/Gregorian converter, back to today. */
@Component({
  selector: 'app-calendar-popover',
  standalone: true,
  imports: [FormsModule, Icon],
  template: `
    <div class="cal-wrap">
      <button type="button" class="icon-btn" (click)="toggle()"
              [attr.aria-label]="i18n.t('تقویم', 'Calendar')"
              [title]="i18n.t('تقویم', 'Calendar')">
        <app-icon name="calendar" [size]="20"></app-icon>
      </button>
      @if (open()) {
        <div class="cal-pop glass" role="dialog" [attr.aria-label]="i18n.t('تقویم شمسی', 'Jalali calendar')">
          <div class="cal-head">
            <button type="button" class="icon-btn" (click)="shiftMonth(-1)"
                    [attr.aria-label]="i18n.t('ماه قبل', 'Previous month')">
              <app-icon name="chevron" [size]="16"></app-icon>
            </button>
            <select class="input cal-sel" [value]="viewMonth()" (change)="setMonth($event)"
                    [attr.aria-label]="i18n.t('ماه', 'Month')">
              @for (m of months(); track $index) { <option [value]="$index + 1" [selected]="viewMonth() === $index + 1">{{ m }}</option> }
            </select>
            <select class="input cal-sel" [value]="viewYear()" (change)="setYear($event)"
                    [attr.aria-label]="i18n.t('سال', 'Year')">
              @for (y of years(); track y) { <option [value]="y" [selected]="viewYear() === y">{{ i18n.calNum(y) }}</option> }
            </select>
            <button type="button" class="icon-btn cal-next" (click)="shiftMonth(1)"
                    [attr.aria-label]="i18n.t('ماه بعد', 'Next month')">
              <app-icon name="chevron" [size]="16"></app-icon>
            </button>
          </div>
          <div class="cal-grid cal-week">
            @for (d of weekdays(); track d) { <span>{{ d }}</span> }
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
                        (click)="selected.set(cell)">{{ i18n.calNum(cell) }}</button>
              }
            }
          </div>
          <div class="cal-occ">
            <b>{{ selectedLabel() }}</b>
            @if (selectedOccasions().length) {
              <ul>
                @for (o of selectedOccasions(); track o) { <li>{{ o }}</li> }
              </ul>
            } @else {
              <p class="muted">{{ i18n.t('مناسبتی در این روز نیست.', 'No occasion on this day.') }}</p>
            }
          </div>
          <div class="cal-conv">
            <b>{{ i18n.t('مبدل تاریخ', 'Date converter') }}</b>
            <div class="cal-conv-row">
              <span>{{ i18n.t('شمسی', 'Jalali') }}</span>
              <input class="input" type="number" [(ngModel)]="conv.jy" (ngModelChange)="fromJalali()"
                     [attr.aria-label]="i18n.t('سال شمسی', 'Jalali year')">
              <input class="input" type="number" min="1" max="12" [(ngModel)]="conv.jm"
                     (ngModelChange)="fromJalali()" [attr.aria-label]="i18n.t('ماه شمسی', 'Jalali month')">
              <input class="input" type="number" min="1" max="31" [(ngModel)]="conv.jd"
                     (ngModelChange)="fromJalali()" [attr.aria-label]="i18n.t('روز شمسی', 'Jalali day')">
            </div>
            <div class="cal-conv-row">
              <span>{{ i18n.t('میلادی', 'Gregorian') }}</span>
              <input class="input" type="number" [(ngModel)]="conv.gy" (ngModelChange)="fromGregorian()"
                     [attr.aria-label]="i18n.t('سال میلادی', 'Gregorian year')">
              <input class="input" type="number" min="1" max="12" [(ngModel)]="conv.gm"
                     (ngModelChange)="fromGregorian()" [attr.aria-label]="i18n.t('ماه میلادی', 'Gregorian month')">
              <input class="input" type="number" min="1" max="31" [(ngModel)]="conv.gd"
                     (ngModelChange)="fromGregorian()" [attr.aria-label]="i18n.t('روز میلادی', 'Gregorian day')">
            </div>
          </div>
          <button type="button" class="btn btn-ghost btn-sm cal-today" (click)="goToday()">
            {{ i18n.t('بازگشت به امروز', 'Back to today') }}
          </button>
        </div>
      }
    </div>
  `,
  styles: [`
    /* Header calendar + its date converter fields: Vazirmatn, always. */
    .cal-wrap,.cal-wrap button,.cal-wrap select,.cal-wrap input,.cal-wrap option{
      font-family:"Vazirmatn Variable",Vazirmatn,system-ui,-apple-system,"Segoe UI",sans-serif}
    .cal-wrap{position:relative}
    .cal-pop{position:absolute;z-index:90;top:calc(100% + 8px);inset-inline-end:0;
      width:min(340px,88vw);padding:16px;border-radius:20px;background:var(--surface-solid);
      box-shadow:0 24px 60px rgba(15,18,40,.30);max-height:82vh;overflow:auto}
    .cal-head{display:flex;align-items:center;gap:6px;margin-bottom:10px}
    .cal-sel{flex:1;min-width:0;padding:7px 8px}
    .cal-next{transform:scaleX(-1)}
    :host-context([dir="rtl"]) .cal-next{transform:none}
    :host-context([dir="rtl"]) .cal-head .icon-btn:first-child{transform:scaleX(-1)}
    .cal-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:3px}
    .cal-week span{text-align:center;font-size:11px;color:var(--muted);font-weight:700;padding:4px 0}
    .cal-day{border:0;background:transparent;color:var(--text);border-radius:10px;padding:8px 0;
      font:inherit;font-size:13px;cursor:pointer}
    .cal-day:hover{background:var(--accent-soft)}
    .cal-day.today{outline:1.5px solid var(--accent);outline-offset:-1.5px;font-weight:800}
    .cal-day.selected{background:var(--gradient);color:#fff;font-weight:800}
    .cal-day.holiday{color:#E5484D;font-weight:700}
    .cal-day.selected.holiday{color:#fff}
    .cal-occ{margin-top:12px;border-top:1px solid var(--border);padding-top:10px;font-size:13px}
    .cal-occ ul{margin:6px 0 0;padding-inline-start:18px}
    .cal-occ p{margin:6px 0 0}
    .cal-conv{margin-top:12px;border-top:1px solid var(--border);padding-top:10px;font-size:13px;
      display:flex;flex-direction:column;gap:8px}
    .cal-conv-row{display:flex;align-items:center;gap:6px}
    .cal-conv-row span{flex:0 0 52px;color:var(--muted)}
    .cal-conv-row .input{flex:1;min-width:0;padding:7px 8px;text-align:center}
    .cal-today{margin-top:12px;width:100%;justify-content:center}
  `],
})
export class CalendarPopover {
  i18n = inject(I18n);
  private api = inject(Api);

  open = signal(false);
  private today = todayJalali();
  viewYear = signal(this.today.jy);
  viewMonth = signal(this.today.jm);
  selected = signal(this.today.jd);
  private apiEvents = signal<CalEvent[]>([]);
  private loaded = false;

  conv = { jy: this.today.jy, jm: this.today.jm, jd: this.today.jd, gy: 0, gm: 0, gd: 0 };

  constructor() { this.fromJalali(); }

  toggle(): void {
    this.open.set(!this.open());
    if (this.open() && !this.loaded) {
      this.loaded = true;
      // Offline occasions work without the API; merge backend events when present.
      this.api.get<Paged<CalEvent>>('calendar/events/', { page_size: 100 }, false).subscribe({
        next: (res) => this.apiEvents.set(res.results),
        error: () => undefined,
      });
    }
  }

  months(): string[] { return this.i18n.lang() === 'fa' ? JALALI_MONTHS_FA : JALALI_MONTHS_EN; }
  weekdays(): string[] {
    return this.i18n.lang() === 'fa'
      ? WEEKDAYS_FA.map((d) => d.slice(0, 2))
      : ['Sa', 'Su', 'Mo', 'Tu', 'We', 'Th', 'Fr'];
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
  }
  goToday(): void {
    this.viewYear.set(this.today.jy);
    this.viewMonth.set(this.today.jm);
    this.selected.set(this.today.jd);
  }
  cells(): number[] {
    const y = this.viewYear(); const m = this.viewMonth();
    const g = toGregorian(y, m, 1);
    const first = (new Date(g.gy, g.gm - 1, g.gd).getDay() + 1) % 7;
    const length = jalaliMonthLength(y, m);
    return [...Array(first).fill(0), ...Array.from({ length }, (_, i) => i + 1)];
  }
  isToday(day: number): boolean {
    return this.viewYear() === this.today.jy && this.viewMonth() === this.today.jm && day === this.today.jd;
  }
  private eventsOn(day: number): CalEvent[] {
    const iso = jalaliToIso(this.viewYear(), this.viewMonth(), day);
    return this.apiEvents().filter((e) => {
      if (e.date?.slice(0, 10) === iso) return true;
      if (!e.repeat_yearly) return false;
      const j = isoToJalali(e.date);
      return !!j && j.jm === this.viewMonth() && j.jd === day;
    });
  }
  dayHoliday(day: number): boolean {
    return occasionsOn(this.viewMonth(), day).some((o) => o.holiday)
      || this.eventsOn(day).some((e) => e.is_holiday);
  }
  selectedLabel(): string {
    const month = this.months()[this.viewMonth() - 1];
    return this.i18n.calNum(`${this.selected()} ${month} ${this.viewYear()}`);
  }
  selectedOccasions(): string[] {
    const fa = this.i18n.lang() === 'fa';
    return [
      ...occasionsOn(this.viewMonth(), this.selected()).map((o) => (fa ? o.fa : o.en)),
      ...this.eventsOn(this.selected()).map((e) => (fa ? e.title_fa : (e.title_en || e.title_fa))),
    ];
  }
  fromJalali(): void {
    const { jy, jm, jd } = this.conv;
    if (!jy || jm < 1 || jm > 12 || jd < 1 || jd > 31) return;
    const g = toGregorian(jy, jm, Math.min(jd, jalaliMonthLength(jy, jm)));
    this.conv.gy = g.gy; this.conv.gm = g.gm; this.conv.gd = g.gd;
  }
  fromGregorian(): void {
    const { gy, gm, gd } = this.conv;
    if (!gy || gm < 1 || gm > 12 || gd < 1 || gd > 31) return;
    const j = toJalaali(gy, gm, gd);
    this.conv.jy = j.jy; this.conv.jm = j.jm; this.conv.jd = j.jd;
  }
}
