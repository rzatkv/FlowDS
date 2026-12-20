import {
  Component, EventEmitter, Input, OnChanges, Output, inject,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
// Apache ECharts (tree-shaken core) through the ngx-echarts Angular
// directive: only the chart/component types FlowDS actually draws are
// bundled, instead of the whole ECharts library.
import * as echarts from 'echarts/core';
import { BarChart, LineChart } from 'echarts/charts';
import {
  DataZoomComponent, GridComponent, LegendComponent, MarkLineComponent,
  ToolboxComponent, TooltipComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { NgxEchartsDirective, provideEchartsCore } from 'ngx-echarts';

echarts.use([
  BarChart, LineChart, DataZoomComponent, GridComponent, LegendComponent,
  MarkLineComponent, ToolboxComponent, TooltipComponent, CanvasRenderer,
]);
import { I18n, latinDigits } from '../core/i18n';
import { Icon } from './icon';

@Component({
  selector: 'app-modal',
  standalone: true,
  imports: [Icon],
  template: `
    @if (open) {
      <div class="backdrop" (click)="close.emit()">
        <div class="dialog glass" [class.wide]="wide" role="dialog" aria-modal="true"
             [attr.aria-label]="title" (click)="$event.stopPropagation()">
          <div class="dialog-head">
            <h2>{{ title }}</h2>
            <button type="button" class="btn btn-ghost icon-btn" (click)="close.emit()"
                    [attr.aria-label]="i18n.d('close')"><app-icon name="x" [size]="20" /></button>
          </div>
          <div class="dialog-body"><ng-content /></div>
        </div>
      </div>
    }`,
  styles: [`
    .backdrop{position:fixed;inset:0;background:rgba(11,27,77,.45);z-index:90;
      display:grid;place-items:center;padding:16px;animation:fade .2s ease both}
    @keyframes fade{from{opacity:0}to{opacity:1}}
    .dialog{width:min(600px,calc(100vw - 32px));max-height:90dvh;display:flex;flex-direction:column;border-radius:24px;
      background:var(--glass-menu);backdrop-filter:blur(24px);-webkit-backdrop-filter:blur(24px);animation:rise .25s ease both}
    .dialog.wide{width:min(900px,calc(100vw - 32px))}
    @media(min-width:768px){.dialog{width:min(680px,calc(100vw - 32px))}}
    @media(min-width:1024px){.dialog{width:min(720px,calc(100vw - 32px))}.dialog.wide{width:min(1000px,calc(100vw - 32px))}}
    @media(min-width:1440px){.dialog{width:min(860px,calc(100vw - 32px))}.dialog.wide{width:min(1100px,calc(100vw - 32px))}}
    @keyframes rise{from{opacity:0;transform:translateY(8px) scale(.96)}to{opacity:1;transform:none}}
    .dialog-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:20px 24px 6px}
    .dialog-head .icon-btn{width:36px;height:36px;min-height:36px;border-radius:50%;background:var(--surface-2)}
    .dialog-head h2{margin:0;font-size:19px;font-weight:700}
    .dialog-body{padding:14px 24px 24px;overflow-y:auto;min-width:0}
    @media(max-width:700px){
      .backdrop{padding:10px}
      .dialog{width:calc(100vw - 20px);max-height:92dvh}
      .dialog-head{padding:16px 16px 4px}
      .dialog-body{padding:12px 16px 18px}
    }
  `],
})
export class Modal {
  private onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && this.open) this.close.emit(); };
  ngOnInit(): void { document.addEventListener('keydown', this.onKey); }
  ngOnDestroy(): void { document.removeEventListener('keydown', this.onKey); }
  @Input() open = false;
  @Input() title = '';
  @Input() wide = false;
  @Output() close = new EventEmitter<void>();
  i18n = inject(I18n);
}

/** Delete confirmation: the user must retype the exact name/code. */
@Component({
  selector: 'app-confirm-delete',
  standalone: true,
  imports: [FormsModule, Modal, Icon],
  template: `
    <app-modal [open]="open" [title]="i18n.t('تأیید حذف', 'Confirm deletion')" (close)="close.emit()">
      <p>{{ i18n.t('برای حذف، عبارت زیر را دقیقاً دوباره وارد کنید:', 'To delete, retype the following exactly:') }}</p>
      <p class="badge bad mono" dir="ltr">{{ expected }}</p>
      <div class="field" style="margin-top:14px">
        <label>{{ i18n.t('عبارت تأیید', 'Confirmation text') }}</label>
        <input class="input" dir="ltr" [(ngModel)]="typed" [placeholder]="expected" autocomplete="off">
      </div>
      <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:20px;flex-wrap:wrap">
        <button type="button" class="btn" (click)="close.emit()">{{ i18n.d('cancel') }}</button>
        <button type="button" class="btn btn-danger" [disabled]="typed !== expected || busy" (click)="confirm.emit()">
          <app-icon name="trash" [size]="18" />{{ i18n.d('remove') }}
        </button>
      </div>
    </app-modal>`,
})
export class ConfirmDelete implements OnChanges {
  @Input() open = false;
  @Input() expected = '';
  @Input() busy = false;
  @Output() close = new EventEmitter<void>();
  @Output() confirm = new EventEmitter<void>();
  i18n = inject(I18n);
  typed = '';
  ngOnChanges(): void { if (!this.open) this.typed = ''; }
}

export type ChartKind = 'line' | 'bar' | 'area';

export function formatTrafficBytes(value: number): string {
  // Same rule as I18n.bytes: >=1 GiB GiB/TiB, <1 GiB MiB, <1 MiB exact bytes.
  const num = (v: number) => latinDigits(String(Math.round(v * 100) / 100));
  const abs = Math.abs(value);
  if (abs < 1024 ** 2) return `${latinDigits(String(Math.trunc(value)))} B`;
  if (abs < 1024 ** 3) return `${num(value / 1024 ** 2)} MiB`;
  const unit = abs >= 1024 ** 4 ? 'TiB' : 'GiB';
  return `${num(value / (unit === 'TiB' ? 1024 ** 4 : 1024 ** 3))} ${unit}`;
}

export interface ChartToolTitles { save: string; restore: string; average: string }

export function buildChartOption(
  labels: string[], series: { name: string; data: number[] }[], kind: ChartKind, dark: boolean,
  tools: ChartToolTitles = { save: 'ذخیره تصویر', restore: 'بازنشانی', average: 'میانگین' },
): echarts.EChartsCoreOption {
  const colors = ['#6D5DF6', '#0EA5E9', '#16A34A', '#F59E0B', '#E11D48', '#14B8A6', '#A855F7', '#F97316'];
  return {
    color: colors,
    animationDuration: 700,
    // In-place updates must not replay the draw animation (page flicker).
    animationDurationUpdate: 0,
    tooltip: {
      trigger: 'axis', axisPointer: { type: 'cross', label: { formatter: (p: { value: unknown }) => String(p.value) } },
      valueFormatter: (v: unknown) => '\u2066' + formatTrafficBytes(typeof v === 'number' ? v : Number(v)) + '\u2069',
    },
    legend: { top: 0, left: 0, type: 'scroll', textStyle: { color: dark ? '#A6AAC2' : '#666B85' } },
    // Grafana-style exploration: toolbox (save image / restore) and
    // inside + slider data-zoom under the plot.
    toolbox: {
      right: 0, top: 0, itemSize: 15,
      iconStyle: { borderColor: dark ? '#A6AAC2' : '#666B85' },
      emphasis: { iconStyle: { borderColor: '#6D5DF6' } },
      feature: {
        saveAsImage: { title: tools.save, pixelRatio: 2 },
        restore: { title: tools.restore },
      },
    },
    dataZoom: [
      { type: 'inside', throttle: 50 },
      {
        type: 'slider', height: 18, bottom: 0, borderColor: 'transparent',
        backgroundColor: dark ? 'rgba(255,255,255,.05)' : 'rgba(25,27,46,.05)',
        fillerColor: 'rgba(109,93,246,.18)',
        handleStyle: { color: '#6D5DF6' },
        textStyle: { color: dark ? '#A6AAC2' : '#666B85' },
      },
    ],
    grid: { left: 8, right: 18, top: 42, bottom: 44, containLabel: true },
    xAxis: {
      type: 'category', data: labels,
      // Keep the first/last point (often today's spike) off the grid edge.
      boundaryGap: true,
      axisLabel: {
        color: dark ? '#A6AAC2' : '#666B85', hideOverlap: true, margin: 12,
        // The first and last dates must always be fully readable; the
        // auto interval was dropping/clipping the final date at the
        // bottom-right of the widget.
        showMinLabel: true, showMaxLabel: true,
      },
      axisLine: { lineStyle: { color: dark ? 'rgba(255,255,255,.16)' : 'rgba(25,27,46,.16)' } },
    },
    yAxis: {
      type: 'value', min: 0,
      axisLabel: { color: dark ? '#A6AAC2' : '#666B85', formatter: (v: number) => '\u2066' + formatTrafficBytes(v) + '\u2069' },
      splitLine: { lineStyle: { color: dark ? 'rgba(255,255,255,.08)' : 'rgba(25,27,46,.08)' } },
    },
    series: series.map((s, i) => ({
      name: s.name,
      type: kind === 'bar' ? 'bar' as const : 'line' as const,
      data: s.data,
      smooth: true,
      symbol: 'circle',
      symbolSize: 7,
      lineStyle: { width: 3 },
      itemStyle: { borderRadius: kind === 'bar' ? [6, 6, 0, 0] : 0 },
      areaStyle: kind === 'area' ? {
        color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
          { offset: 0, color: colors[i % colors.length] + '55' },
          { offset: 1, color: colors[i % colors.length] + '05' },
        ]),
      } : undefined,
      emphasis: { focus: 'series' as const },
      // Dashed average line per series, like Grafana's mean overlay.
      markLine: kind === 'bar' ? undefined : {
        silent: true, symbol: 'none',
        lineStyle: { type: 'dashed' as const, width: 1.5, color: colors[i % colors.length] },
        label: {
          // Inside the plot at the start of the line: the default end
          // position ran off the right edge and clipped the text
          // ("میانگین: 256.59 MiB" showed cut at the widget border).
          position: 'insideStartTop' as const, distance: 6,
          formatter: (p: { value?: unknown }) =>
            `${tools.average}: \u2066${formatTrafficBytes(Number(p.value ?? 0))}\u2069`,
          color: colors[i % colors.length], fontWeight: 700 as const,
        },
        data: [{ type: 'average' as const, name: tools.average }],
      },
    })),
  };
}

@Component({
  selector: 'app-chart',
  standalone: true,
  imports: [NgxEchartsDirective],
  providers: [provideEchartsCore({ echarts })],
  template: `
    <div class="chart-wrap">
      <div echarts [options]="option" [autoResize]="true"
           class="chart-box" role="img" [attr.aria-label]="label"></div>
      @if (isEmpty()) {
        <div class="chart-empty">{{ i18n.t('داده‌ای برای نمایش نمودار نیست.', 'No data to display in the chart.') }}</div>
      }
    </div>`,
  styles: [`
    .chart-wrap{position:relative;min-width:0}
    .chart-empty{position:absolute;inset:0;display:grid;place-items:center;text-align:center;
      color:var(--muted);font-weight:700;padding:20px;pointer-events:none}
  `],
})
export class Chart implements OnChanges {
  @Input() labels: string[] = [];
  @Input() series: { name: string; data: number[] }[] = [];
  @Input() kind: ChartKind = 'area';
  @Input() label = '';
  i18n = inject(I18n);
  option: echarts.EChartsCoreOption = {};
  private rendered = false;

  /** No points at all, or every point is zero: say so instead of showing
   *  a bare axis that looks like a broken graph. */
  isEmpty(): boolean {
    return !this.series.length
      || this.series.every((s) => !s.data.length || s.data.every((v) => !v));
  }

  ngOnChanges(): void { this.render(); }

  private render(): void {
    const dark = document.documentElement.dataset['mode'] === 'dark';
    const localized = this.series.map((s) => ({
      ...s,
      name: s.name === 'total'
        ? this.i18n.t('کل ترافیک مصرفی', 'Total consumed traffic')
        : s.name === 'daily'
          ? this.i18n.t('کل ترافیک مصرف روزانه', 'Total daily consumed traffic')
          : s.name,
    }));
    const labels = this.labels.map((l) =>
      /^\d{4}-\d{2}-\d{2}/.test(l) ? this.i18n.date(l.slice(0, 10), false) : l);
    const option = buildChartOption(labels, localized, this.kind, dark, {
      save: this.i18n.t('ذخیره تصویر', 'Save image'),
      restore: this.i18n.t('بازنشانی', 'Restore'),
      average: this.i18n.t('میانگین', 'Average'),
    });
    // Animate only the first draw; live updates replace data in place
    // with no animation, no resize and no layout shift. ngx-echarts
    // owns init/resize/dispose and applies [options] in place.
    if (this.rendered) option.animation = false;
    this.option = option;
    this.rendered = true;
  }
}

/** Chart card with range + chart-type controls beside the chart. */
@Component({
  selector: 'app-chart-card',
  standalone: true,
  imports: [Chart, Icon],
  template: `
    <section class="card">
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px">
        <span class="head-icon" style="width:42px;height:42px;border-radius:13px"><app-icon [name]="icon" [size]="21" /></span>
        <h3 style="margin:0;font-size:16px;font-weight:900;flex:1;min-width:140px">{{ title }}</h3>
        <select class="input" style="width:auto;padding:8px 12px" [value]="range"
                (change)="rangeChange.emit($any($event.target).value)" [attr.aria-label]="i18n.t('بازه زمانی', 'Time range')">
          <option value="24h">{{ i18n.t('24 ساعت', '24 hours') }}</option>
          <option value="7d">{{ i18n.t('7 روز', '7 days') }}</option>
          <option value="30d">{{ i18n.t('30 روز', '30 days') }}</option>
          <option value="month">{{ i18n.t('این ماه', 'This month') }}</option>
        </select>
        <div style="display:flex;gap:4px" role="group" [attr.aria-label]="i18n.t('نوع گراف', 'Chart type')">
          <button type="button" class="btn btn-sm icon-btn" [class.btn-primary]="kind === 'line'"
                  (click)="kindChange.emit('line')" [attr.aria-label]="i18n.t('خطی', 'Line')"><app-icon name="chart-line" [size]="18" /></button>
          <button type="button" class="btn btn-sm icon-btn" [class.btn-primary]="kind === 'bar'"
                  (click)="kindChange.emit('bar')" [attr.aria-label]="i18n.t('میله‌ای', 'Bar')"><app-icon name="chart-bar" [size]="18" /></button>
          <button type="button" class="btn btn-sm icon-btn" [class.btn-primary]="kind === 'area'"
                  (click)="kindChange.emit('area')" [attr.aria-label]="i18n.t('ناحیه‌ای', 'Area')"><app-icon name="chart-area" [size]="18" /></button>
        </div>
      </div>
      <app-chart [labels]="labels" [series]="series" [kind]="kind" [label]="title" />
    </section>`,
})
export class ChartCard {
  @Input() title = '';
  @Input() icon = 'chart-line';
  @Input() labels: string[] = [];
  @Input() series: { name: string; data: number[] }[] = [];
  @Input() kind: ChartKind = 'area';
  @Input() range = '30d';
  @Output() kindChange = new EventEmitter<ChartKind>();
  @Output() rangeChange = new EventEmitter<string>();
  i18n = inject(I18n);
}

@Component({
  selector: 'app-pager',
  standalone: true,
  template: `
    @if (totalPages > 1) {
      <nav class="pager">
        <button type="button" class="btn btn-sm" [disabled]="page <= 1" (click)="pageChange.emit(page - 1)">
          {{ i18n.t('قبلی', 'Previous') }}
        </button>
        <span class="muted">{{ i18n.num(page) }} / {{ i18n.num(totalPages) }}</span>
        <button type="button" class="btn btn-sm" [disabled]="page >= totalPages" (click)="pageChange.emit(page + 1)">
          {{ i18n.t('بعدی', 'Next') }}
        </button>
      </nav>
    }`,
})
export class Pager {
  @Input() page = 1;
  @Input() count = 0;
  @Input() pageSize = 20;
  @Output() pageChange = new EventEmitter<number>();
  i18n = inject(I18n);
  get totalPages(): number { return Math.max(1, Math.ceil(this.count / this.pageSize)); }
}
