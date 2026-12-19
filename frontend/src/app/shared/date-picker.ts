import { Component, EventEmitter, Input, Output, inject, signal } from '@angular/core';
import { I18n } from '../core/i18n';
import {
  JALALI_MONTHS_EN, JALALI_MONTHS_FA, WEEKDAYS_EN, WEEKDAYS_SHORT_FA,
  gregorianToIso, isoToJalali, jalaliMonthLength, jalaliToIso, occasionsOn,
  todayGregorian, todayJalali, toGregorian,
} from '../core/jalali';
import { Icon } from './icon';

const GREG_MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * Shamsi calendar picker (Persian UI) / Gregorian picker (English UI) with
 * month and year jump selects. Value is an ISO Gregorian yyyy-mm-dd string;
 * manual text entry is impossible (read-only display + calendar popover).
 */
@Component({
  selector: 'app-date-picker',
  standalone: true,
  imports: [Icon],
  template: `
    <div class="dp-wrap">
      <button type="button" class="input dp-btn" [class.invalid]="invalid"
              (click)="toggle()" [attr.aria-label]="label || i18n.t('انتخاب تاریخ', 'Choose date')">
        <span>{{ display() || i18n.t('انتخاب تاریخ', 'Choose date') }}</span>
        <app-icon name="calendar" [size]="18"></app-icon>
      </button>
      @if (open()) {
        <div class="dp-pop glass" role="dialog">
          <div class="dp-head">
            <button type="button" class="icon-btn" (click)="shiftMonth(-1)"
                    [attr.aria-label]="i18n.t('ماه قبل', 'Previous month')">
              <app-icon name="chevron" [size]="16"></app-icon>
            </button>
            <select class="input dp-sel" [value]="viewMonth()" (change)="setMonth($event)"
                    [attr.aria-label]="i18n.t('ماه', 'Month')">
              @for (m of months(); track $index) {
                <option [value]="$index + 1" [selected]="viewMonth() === $index + 1">{{ m }}</option>
              }
            </select>
            <select class="input dp-sel" [value]="viewYear()" (change)="setYear($event)"
                    [attr.aria-label]="i18n.t('سال', 'Year')">
              @for (y of years(); track y) {
                <option [value]="y" [selected]="viewYear() === y">{{ i18n.calNum(y) }}</option>
              }
            </select>
            <button type="button" class="icon-btn dp-next" (click)="shiftMonth(1)"
                    [attr.aria-label]="i18n.t('ماه بعد', 'Next month')">
              <app-icon name="chevron" [size]="16"></app-icon>
            </button>
          </div>
          <div class="dp-grid dp-week">
            @for (d of weekdays(); track d) { <span>{{ d }}</span> }
          </div>
          <div class="dp-grid">
            @for (cell of cells(); track $index) {
              @if (cell === 0) {
                <span></span>
              } @else {
                <button type="button" class="dp-day"
                        [class.today]="isToday(cell)"
                        [class.selected]="isSelected(cell)"
                        [class.holiday]="isHoliday(cell)"
                        [title]="occasionTitle(cell)"
                        (click)="pick(cell)">{{ i18n.calNum(cell) }}</button>
              }
            }
          </div>
          <div class="dp-foot">
            <button type="button" class="btn btn-ghost btn-sm" (click)="goToday()">
              {{ i18n.t('امروز', 'Today') }}
            </button>
            @if (clearable && value) {
              <button type="button" class="btn btn-ghost btn-sm" (click)="clear()">
                {{ i18n.t('حذف تاریخ', 'Clear') }}
              </button>
            }
          </div>
        </div>
      }
    </div>
  `,
  styles: [`
    /* Date field + calendar popover: Vazirmatn, always. */
    .dp-wrap,.dp-wrap button,.dp-wrap select,.dp-wrap input,.dp-wrap option{
      font-family:"Vazirmatn Variable",Vazirmatn,system-ui,-apple-system,"Segoe UI",sans-serif}
    .dp-wrap{position:relative}
    .dp-btn{display:flex;align-items:center;justify-content:space-between;gap:8px;cursor:pointer;text-align:start;width:100%}
    .dp-pop{position:absolute;z-index:80;top:calc(100% + 6px);inset-inline-start:0;width:min(320px,calc(100vw - 24px));max-width:calc(100vw - 24px);
      padding:14px;border-radius:18px;background:var(--surface-solid);box-shadow:0 24px 60px rgba(15,18,40,.28)}
    .dp-head{display:flex;align-items:center;gap:6px;margin-bottom:10px}
    .dp-sel{flex:1;min-width:0;padding:7px 8px}
    .dp-next{transform:scaleX(-1)}
    :host-context([dir="rtl"]) .dp-next{transform:none}
    :host-context([dir="rtl"]) .dp-head .icon-btn:first-child{transform:scaleX(-1)}
    .dp-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:3px}
    .dp-week span{text-align:center;font-size:11px;color:var(--muted);padding:4px 0;font-weight:700}
    .dp-day{border:0;background:transparent;color:var(--text);border-radius:10px;padding:8px 0;
      font:inherit;font-size:13px;cursor:pointer}
    .dp-day:hover{background:var(--accent-soft)}
    .dp-day.today{outline:1.5px solid var(--accent);outline-offset:-1.5px;font-weight:800}
    .dp-day.selected{background:var(--gradient);color:#fff;font-weight:800}
    .dp-day.holiday{color:#E5484D;font-weight:700}
    .dp-day.selected.holiday{color:#fff}
    .dp-foot{display:flex;gap:8px;justify-content:space-between;margin-top:10px}
    @media (max-width:700px){
      .dp-pop{position:fixed;top:50%;transform:translateY(-50%);inset-inline:12px;width:auto;max-width:none;max-height:90dvh;overflow:auto}
    }
  `],
})
export class DatePicker {
  @Input() value = '';
  @Input() label = '';
  @Input() invalid = false;
  @Input() clearable = true;
  @Output() valueChange = new EventEmitter<string>();

  i18n = inject(I18n);
  open = signal(false);
  viewYear = signal(1405);
  viewMonth = signal(1);

  private get fa(): boolean { return this.i18n.lang() === 'fa'; }

  months(): string[] { return this.fa ? JALALI_MONTHS_FA : GREG_MONTHS_EN; }
  weekdays(): string[] {
    return this.fa
      ? WEEKDAYS_SHORT_FA
      : ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
  }
  years(): number[] {
    const base = this.fa ? todayJalali().jy : todayGregorian().gy;
    return Array.from({ length: 41 }, (_, i) => base - 20 + i);
  }

  display(): string {
    if (!this.value) return '';
    return this.i18n.date(this.value, false);
  }

  toggle(): void {
    if (!this.open()) {
      if (this.fa) {
        const j = isoToJalali(this.value) ?? todayJalali();
        this.viewYear.set(j.jy); this.viewMonth.set(j.jm);
      } else {
        const t = todayGregorian();
        const [vy, vm] = this.value
          ? this.value.split('-').map(Number) : [t.gy, t.gm];
        this.viewYear.set(vy); this.viewMonth.set(vm);
      }
    }
    this.open.set(!this.open());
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

  cells(): number[] {
    const y = this.viewYear(); const m = this.viewMonth();
    let firstWeekday: number; let length: number;
    if (this.fa) {
      const g = toGregorian(y, m, 1);
      // JS: 0=Sunday..6=Saturday; Jalali week starts Saturday.
      firstWeekday = (new Date(g.gy, g.gm - 1, g.gd).getDay() + 1) % 7;
      length = jalaliMonthLength(y, m);
    } else {
      firstWeekday = new Date(y, m - 1, 1).getDay();
      length = new Date(y, m, 0).getDate();
    }
    return [...Array(firstWeekday).fill(0), ...Array.from({ length }, (_, i) => i + 1)];
  }

  private cellIso(day: number): string {
    if (this.fa) return jalaliToIso(this.viewYear(), this.viewMonth(), day);
    return `${this.viewYear()}-${String(this.viewMonth()).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  isToday(day: number): boolean {
    const t = todayGregorian(); // Tehran today, not the browser's
    return this.cellIso(day) === gregorianToIso(t.gy, t.gm, t.gd);
  }
  isSelected(day: number): boolean { return this.cellIso(day) === this.value; }
  isHoliday(day: number): boolean {
    if (!this.fa) return false;
    return occasionsOn(this.viewYear(), this.viewMonth(), day).some((o) => o.holiday);
  }
  occasionTitle(day: number): string {
    if (!this.fa) return '';
    return occasionsOn(this.viewYear(), this.viewMonth(), day).map((o) => o.fa).join('، ');
  }

  pick(day: number): void {
    this.value = this.cellIso(day);
    this.valueChange.emit(this.value);
    this.open.set(false);
  }
  goToday(): void {
    const t = todayGregorian(); // Tehran today, not the browser's
    this.value = gregorianToIso(t.gy, t.gm, t.gd);
    this.valueChange.emit(this.value);
    this.open.set(false);
  }
  clear(): void {
    this.value = '';
    this.valueChange.emit('');
    this.open.set(false);
  }
}

export { JALALI_MONTHS_EN, WEEKDAYS_EN };
