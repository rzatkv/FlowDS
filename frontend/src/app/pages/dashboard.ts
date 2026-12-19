import {
  Component, ElementRef, OnDestroy, OnInit, ViewChild, inject, signal,
} from '@angular/core';
import { GridStack, type GridStackWidget } from 'gridstack';
import { RouterLink } from '@angular/router';
import { Api } from '../core/api';
import { autoRefresh } from '../core/auto-refresh';
import { I18n } from '../core/i18n';
import { Icon } from '../shared/icon';
import { Chart, ChartKind } from '../shared/ui';

interface WidgetLayout { id: string; x: number; y: number; w: number; h: number; visible: boolean; v?: number }
interface DashboardData {
  cards?: Record<string, number | string>;
  widgets?: { id: string; title?: string; value?: number | string; items?: { label: string; value: string | number }[] }[];
  charts?: Record<string, { labels: string[]; series: { name: string; data: number[] }[] }>;
}

const WIDGET_DEFS: { id: string; icon: string; fa: string; en: string; link?: string }[] = [
  { id: 'total-traffic', icon: 'gauge', fa: 'کل ترافیک مصرفی', en: 'Total Traffic Used', link: '/stats' },
  { id: 'daily-traffic', icon: 'chart-line', fa: 'ترافیک مصرف روزانه', en: 'Daily Traffic', link: '/stats' },
  { id: 'services', icon: 'services', fa: 'سرویس‌ها', en: 'Services', link: '/services' },
  { id: 'customers', icon: 'customers', fa: 'مشتریان', en: 'Customers', link: '/customers' },
  { id: 'devices', icon: 'devices', fa: 'دستگاه‌ها', en: 'Devices', link: '/devices' },
  { id: 'monitors', icon: 'monitor', fa: 'پایشگرهای ترافیک', en: 'Traffic Monitors', link: '/monitors' },
  { id: 'purchases', icon: 'purchases', fa: 'خریدهای اخیر ترافیک', en: 'Recent Traffic Purchases', link: '/purchases' },
  { id: 'alerts', icon: 'alerts', fa: 'اعلان‌های ترافیک', en: 'Traffic Alerts', link: '/alerts' },
];
const DEFAULT_LAYOUT: WidgetLayout[] = WIDGET_DEFS.map((d, i) => ({
  id: d.id, x: (i % 2) * 6,
  y: i < 2 ? 0 : 4 + Math.floor((i - 2) / 2) * 2,
  w: 6, h: i < 2 ? 4 : 2, visible: true, v: 8,
}));

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [Icon, Chart, RouterLink],
  template: `
  <div class="page">
    <div class="page-head">
      <span class="head-icon"><app-icon name="dashboard" [size]="26" /></span>
      <h1>{{ i18n.d('dashboard') }}</h1>
      <span class="spacer"></span>
      <button type="button" class="btn" [class.btn-primary]="customizing()" (click)="customizing.set(!customizing())">
        <app-icon name="customize" [size]="18" />{{ i18n.t('شخصی‌سازی ویجت‌ها', 'Customize widgets') }}
      </button>
    </div>

    @if (customizing()) {
      <section class="card" style="margin-bottom:16px">
        <h3 style="margin:0 0 12px;font-weight:900">{{ i18n.t('نمایش یا پنهان کردن ویجت‌ها', 'Show or hide widgets') }}</h3>
        <div class="check-grid">
          @for (def of defs; track def.id) {
            <label class="check">
              <input type="checkbox" [checked]="layoutOf(def.id).visible" (change)="toggleVisible(def.id)">
              <app-icon [name]="def.icon" [size]="18" />{{ i18n.t(def.fa, def.en) }}
            </label>
          }
        </div>
        <p class="muted" style="margin:12px 0 0">
          {{ i18n.t('ویجت‌ها را با دستگیره جابه‌جا کنید و از گوشه بزرگ یا کوچک کنید؛ چیدمان ذخیره می‌شود.',
                    'Drag widgets by their handle and resize from the corner; the layout is saved.') }}
        </p>
      </section>
    }

    @if (!loading() && !failed()) {
      <div class="dashboard-summary">
        @for (card of summaryCards; track card.id) {
          <a class="summary-box" [class]="'summary-box summary-box--' + card.tone" [routerLink]="card.link">
            <span class="summary-icon"><app-icon [name]="card.icon" [size]="22" /></span>
            <span class="summary-text">
              <h2>{{ i18n.t(card.fa, card.en) }}</h2>
              <p>{{ summaryValue(card.id) }}</p>
            </span>
            <span class="summary-deco"><app-icon [name]="card.icon" [size]="72" /></span>
          </a>
        }
      </div>
    }

    @if (loading()) { <div class="card empty">{{ i18n.d('loading') }}</div> }
    @else if (failed()) {
      <div class="card empty">
        <p>{{ i18n.t('داده داشبورد از سرور دریافت نشد.', 'Dashboard data could not be loaded from the server.') }}</p>
        <button type="button" class="btn" (click)="load()"><app-icon name="refresh" [size]="17" />{{ i18n.t('تلاش دوباره', 'Retry') }}</button>
      </div>
    } @else {
      <div #grid class="grid-stack widget-grid">
        @for (def of visibleDefs(); track def.id) {
          <div class="grid-stack-item" [attr.gs-id]="def.id"
               [attr.gs-x]="layoutOf(def.id).x" [attr.gs-y]="layoutOf(def.id).y"
               [attr.gs-w]="layoutOf(def.id).w" [attr.gs-h]="layoutOf(def.id).h"
               gs-min-w="3" gs-max-h="12">
          <section class="card widget grid-stack-item-content" [class.is-collapsed]="collapsed().has(def.id)">
            <header class="widget-head">
              <span class="widget-icon"><app-icon [name]="def.icon" [size]="20" /></span>
              <h3>{{ i18n.t(def.fa, def.en) }}</h3>
              <span class="spacer"></span>
              @if (def.link) {
                <a class="btn btn-ghost btn-sm" [routerLink]="def.link">{{ i18n.t('مشاهده', 'View') }}</a>
              }
              <button type="button" class="btn btn-ghost icon-btn" (click)="load(true)"
                      [attr.aria-label]="i18n.t('بازخوانی ویجت', 'Refresh widget')">
                <app-icon name="refresh" [size]="16" />
              </button>
              <button type="button" class="btn btn-ghost icon-btn collapse-btn" [class.is-collapsed]="collapsed().has(def.id)"
                      (click)="toggleCollapse(def.id)"
                      [attr.aria-expanded]="!collapsed().has(def.id)"
                      [attr.aria-label]="collapsed().has(def.id) ? i18n.t('باز کردن ویجت', 'Expand widget') : i18n.t('جمع کردن ویجت', 'Collapse widget')">
                <app-icon name="chevron" [size]="16" />
              </button>
              <button type="button" class="btn btn-ghost icon-btn eye-btn" (click)="toggleCollapse(def.id)"
                      [attr.aria-expanded]="!collapsed().has(def.id)"
                      [attr.aria-label]="collapsed().has(def.id) ? i18n.t('باز کردن ویجت', 'Expand widget') : i18n.t('جمع کردن ویجت', 'Collapse widget')">
                <app-icon [name]="collapsed().has(def.id) ? 'eye-off' : 'eye'" [size]="16" />
              </button>
              <button type="button" class="btn btn-ghost icon-btn drag-handle"
                      [attr.aria-label]="i18n.t('جابه‌جایی ویجت', 'Move widget')">
                <app-icon name="drag" [size]="18" />
              </button>
            </header>
            @if (!collapsed().has(def.id)) {
            @if (chartOf(def.id); as chart) {
              <app-chart [labels]="chart.labels" [series]="chart.series" [kind]="chartKind" [label]="i18n.t(def.fa, def.en)" />
            } @else if (itemsOf(def.id).length) {
              <ul class="widget-list">
                @for (item of itemsOf(def.id); track $index) {
                  <li><span>{{ item.label }}</span><strong><bdi>{{ item.value }}</bdi></strong></li>
                }
              </ul>
            } @else {
              <div class="widget-value">{{ valueOf(def.id) }}</div>
            }
            }
          </section>
          </div>
        }
      </div>
    }
  </div>`,
  styles: [`
    .widget-grid{position:relative;width:100%;min-width:0}
    /* Healthy LMP-style fallback: even before GridStack initializes (or if
       a saved layout is corrupt) every widget is a visible card in a
       two-column grid, never one wide widget with the rest missing. */
    .widget-grid:not(.grid-ready){display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
    .widget-grid:not(.grid-ready)>.grid-stack-item{min-width:0;min-height:196px}
    .widget-grid:not(.grid-ready) .widget{height:100%}
    @media (max-width:900px){.widget-grid:not(.grid-ready){grid-template-columns:minmax(0,1fr)}}
    .widget{display:flex;flex-direction:column;min-width:0;overflow:hidden;background:var(--glass);border:1px solid var(--border);border-radius:22px;box-shadow:0 10px 30px rgba(43,38,110,.10);transition:box-shadow .2s,transform .2s}
    :host ::ng-deep .widget-grid>.grid-stack-item{min-width:0}
    :host ::ng-deep .widget-grid>.grid-stack-item>.grid-stack-item-content{inset:8px}
    .widget app-chart{display:block;flex:1;min-height:0;min-width:0}
    .widget:hover{box-shadow:var(--shadow)}
    :host ::ng-deep .widget .chart-wrap{height:100%;min-height:220px}
    :host ::ng-deep .widget .chart-box{height:100%;min-height:220px;width:100%}
    .widget-head{display:flex;align-items:center;gap:8px;margin-bottom:12px;min-width:0;flex:none}
    .widget-head h3{margin:0;font-size:15.5px;font-weight:900;flex:0 1 auto;min-width:0;line-height:1.5;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .widget-head .btn{flex:none}
    .widget-icon{width:40px;height:40px;border-radius:13px;display:grid;place-items:center;background:var(--accent-gradient);color:#fff;flex:none}
    .spacer{flex:1 1 0;min-width:0}
    .collapse-btn app-icon{display:block;transition:transform .2s}
    .collapse-btn.is-collapsed app-icon{transform:rotate(180deg)}
    .widget.is-collapsed .widget-head{margin-bottom:0}
    .drag-handle{cursor:grab;touch-action:none}
    .drag-handle:active{cursor:grabbing}
    .widget-value{font-size:32px;font-weight:900;padding:14px 4px}
    .widget-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column}
    .widget-list li{display:flex;justify-content:space-between;gap:12px;padding:9px 2px;border-bottom:1px solid var(--border);font-size:14px}
    .widget-list li:last-child{border-bottom:none}
    .check-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr));gap:12px}
    .dashboard-summary{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px;margin-bottom:16px}
    .summary-box{position:relative;display:flex;align-items:center;gap:14px;padding:20px;border-radius:22px;overflow:hidden;
      text-decoration:none;color:var(--text);border:1px solid var(--border);backdrop-filter:blur(14px);
      transition:transform .2s,box-shadow .2s}
    .summary-box:hover{transform:translateY(-3px);box-shadow:var(--shadow)}
    .summary-box--violet{background:linear-gradient(135deg,rgba(109,93,246,.30),rgba(193,22,94,.20))}
    .summary-box--blue{background:linear-gradient(135deg,rgba(2,132,199,.30),rgba(37,99,235,.20))}
    .summary-box--green{background:linear-gradient(135deg,rgba(22,163,74,.30),rgba(13,148,136,.20))}
    .summary-box--rose{background:linear-gradient(135deg,rgba(244,63,94,.30),rgba(219,39,119,.20))}
    .summary-icon{width:44px;height:44px;flex:none;border-radius:16px;display:grid;place-items:center;
      background:var(--accent-gradient);color:#fff;box-shadow:0 6px 16px rgba(109,93,246,.35)}
    .summary-text{min-width:0;flex:1}
    .summary-text h2{font-size:14px;font-weight:600;color:var(--muted);margin:0 0 2px}
    .summary-text p{font-size:28px;font-weight:800;line-height:1.1;margin:0}
    .summary-deco{position:absolute;inset-inline-end:-4px;top:50%;transform:translateY(-50%);opacity:.14;pointer-events:none}
    @media (max-width:1100px){ .dashboard-summary{grid-template-columns:repeat(2,minmax(0,1fr))} }
    @media (max-width:640px){
      .dashboard-summary{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
      .summary-box{padding:12px;gap:10px;border-radius:18px}
      .summary-icon{width:36px;height:36px;border-radius:12px}
      .summary-text p{font-size:20px}
      .widget-head{flex-wrap:nowrap;gap:2px}
      .widget-head h3{flex:0 1 auto;font-size:13px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .widget-head .spacer{display:none}
      .widget-icon{width:30px;height:30px;border-radius:10px}
      .widget-head .icon-btn{width:27px;height:27px;min-height:27px;border-radius:9px}
      .widget-head .btn-sm{padding:3px 5px;min-height:27px;font-size:11.5px}
    }
  `],
})
export class DashboardPage implements OnInit, OnDestroy {
  i18n = inject(I18n);
  private api = inject(Api);
  defs = WIDGET_DEFS;
  chartKind: ChartKind = 'area';
  loading = signal(true);
  failed = signal(false);
  customizing = signal(false);
  data = signal<DashboardData>({});
  layout = signal<WidgetLayout[]>(this.readLocalLayout());
  collapsed = signal<Set<string>>(this.readCollapsed());
  private expandedHeights = new Map<string, number>();
  private gridEl?: ElementRef<HTMLDivElement>;
  // Setter (not AfterViewChecked): signal-driven updates do not run
  // view-checked hooks, but the query setter fires when the grid
  // container enters/leaves the DOM (loading -> loaded).
  @ViewChild('grid') set gridRef(el: ElementRef<HTMLDivElement> | undefined) {
    this.gridEl = el;
    if (el) queueMicrotask(() => this.initGrid(false));
  }
  private grid: GridStack | null = null;
  private gridKey = '';
  summaryCards = [
    { id: 'active_services', icon: 'services', tone: 'violet', fa: 'سرویس‌های فعال', en: 'Active Services', link: '/services' },
    { id: 'customers', icon: 'customers', tone: 'blue', fa: 'مشتریان', en: 'Customers', link: '/customers' },
    { id: 'devices', icon: 'devices', tone: 'green', fa: 'دستگاه‌ها', en: 'Devices', link: '/devices' },
    { id: 'monitors', icon: 'monitor', tone: 'rose', fa: 'پایشگرهای ترافیک', en: 'Traffic Monitors', link: '/monitors' },
  ];

  summaryValue(id: string): string {
    const v = this.data().cards?.[id];
    return v === undefined || v === null ? '—' : this.i18n.num(v);
  }

  private readCollapsed(): Set<string> {
    try {
      const raw = localStorage.getItem('flowds-dashboard-collapsed');
      if (raw) return new Set(JSON.parse(raw) as string[]);
    } catch { /* default: all expanded */ }
    return new Set();
  }

  toggleCollapse(id: string): void {
    // WHMCS/LMP behaviour: the eye/chevron collapses the widget body in
    // place (header stays) and the same button expands it again. The
    // widget is never removed; hiding is only via Customize checkboxes.
    const next = new Set(this.collapsed());
    const collapsing = !next.has(id);
    if (collapsing) next.add(id); else next.delete(id);
    this.collapsed.set(next);
    try { localStorage.setItem('flowds-dashboard-collapsed', JSON.stringify([...next])); } catch { /* ignore */ }
    const el = this.gridEl?.nativeElement.querySelector<HTMLElement>(`[gs-id="${id}"]`);
    if (this.grid && el) {
      if (collapsing) {
        this.expandedHeights.set(id, this.layoutOf(id).h);
        this.grid.update(el, { h: 1 });
      } else {
        this.grid.update(el, { h: this.expandedHeights.get(id) ?? this.layoutOf(id).h });
      }
      this.persistGridLayout();
    }
  }

  constructor() {
    autoRefresh(() => this.load(true), 30);
  }

  ngOnInit(): void { this.load(); }

  private loadedOnce = false;
  private layoutLoaded = false;

  load(silent = false): void {
    // Only the very first load may replace the page with a loading card.
    // Every later update (widget refresh, 30s auto-refresh) swaps data
    // in place: the grid, its height and the scroll position never move.
    const first = !this.loadedOnce && !silent;
    if (first) {
      this.loading.set(true);
      this.failed.set(false);
    }
    this.api.get<DashboardData>('dashboard/', {}, false).subscribe({
      next: (d) => {
        this.data.set(d); this.loadedOnce = true;
        this.loading.set(false); this.failed.set(false);
      },
      error: () => { this.loading.set(false); if (first) this.failed.set(true); },
    });
    if (!this.layoutLoaded) {
      this.layoutLoaded = true;
      this.api.get<{ widgets: WidgetLayout[] }>('dashboard/layout/', {}, false).subscribe({
        next: (r) => {
          if (r.widgets?.length) {
            const repaired = this.mergeLayout(r.widgets);
            this.layout.set(repaired);
            localStorage.setItem('flowds-dashboard-layout', JSON.stringify(repaired));
            // Persist a repaired layout so the corrupt one never returns.
            if (JSON.stringify(repaired) !== JSON.stringify(r.widgets)) this.saveLayout();
            requestAnimationFrame(() => this.initGrid(true));
          }
        },
        error: () => undefined,
      });
    }
  }

  visibleDefs() {
    // GridStack positions widgets absolutely from x/y; DOM order stays
    // the definition order so Angular never reorders managed nodes.
    return this.defs.filter((d) => this.layoutOf(d.id).visible);
  }

  private initGrid(force: boolean): void {
    const el = this.gridEl?.nativeElement;
    if (!el) return;
    const key = this.visibleDefs().map((d) => d.id).join(',');
    if (!force && this.grid && key === this.gridKey) return;
    // First render, or the visible set changed (hide/show): rebuild so
    // GridStack manages exactly the nodes Angular rendered.
    this.grid?.destroy(false);
    el.classList.remove('grid-ready');
    const grid = GridStack.init({
      column: 12,
      cellHeight: 98,
      margin: 8,
      handle: '.drag-handle',
      // GridStack's default drag-cancel list includes <button>, which
      // would make our button handle undraggable.
      draggable: { cancel: 'input,textarea,select,option' },
      rtl: document.dir === 'rtl',
      columnOpts: {
        breakpoints: [{ w: 900, c: 1, layout: 'list' }],
        breakpointForWindow: true,
      },
      resizable: { handles: 'se' },
    }, el);
    if (!grid) return;
    el.classList.add('grid-ready');
    this.grid = grid;
    this.gridKey = key;
    for (const id of this.collapsed()) {
      const el2 = el.querySelector<HTMLElement>(`[gs-id="${id}"]`);
      if (el2) { this.expandedHeights.set(id, this.layoutOf(id).h); grid.update(el2, { h: 1 }); }
    }
    this.syncGridPositions();
    const persist = (): void => this.persistGridLayout();
    grid.on('dragstop', persist);
    grid.on('resizestop', persist);
  }

  ngOnDestroy(): void {
    this.grid?.destroy(false);
    this.grid = null;
  }

  private syncGridPositions(): void {
    if (!this.grid || window.innerWidth <= 900) return;
    const items = this.grid.save(false) as GridStackWidget[];
    if (!items.length) return;
    const byId = new Map(items.filter((i) => i.id).map((i) => [String(i.id), i]));
    // One atomic update of every visible widget's real position, so the
    // saved layout always matches what is on screen. Hidden widgets keep
    // their own entry untouched; nothing is dropped.
    this.layout.update((list) => {
      const next = list.map((w) => {
        const item = byId.get(w.id);
        return item
          ? { ...w, x: item.x ?? w.x, y: item.y ?? w.y, w: item.w ?? w.w,
              // A collapsed widget's shrunk height is view state, not layout:
              // keep its expanded height so reopening after reload restores it.
              h: this.collapsed().has(w.id) ? w.h : (item.h ?? w.h), v: 8 }
          : { ...w, v: 8 };
      });
      localStorage.setItem('flowds-dashboard-layout', JSON.stringify(next));
      return next;
    });
  }

  private persistGridLayout(): void {
    this.syncGridPositions();
    this.saveLayout();
  }

  layoutOf(id: string): WidgetLayout {
    return this.layout().find((w) => w.id === id) ?? { id, x: 0, y: 99, w: 6, h: 4, visible: true };
  }

  chartOf(id: string) {
    const charts = this.data().charts ?? {};
    if (id === 'total-traffic') return charts['total'] ?? charts[id] ?? null;
    if (id === 'daily-traffic') return charts['daily'] ?? charts[id] ?? null;
    return charts[id] ?? null;
  }
  itemsOf(id: string) { return this.data().widgets?.find((w) => w.id === id)?.items ?? []; }
  valueOf(id: string): string {
    const w = this.data().widgets?.find((x) => x.id === id);
    const v = w?.value ?? this.data().cards?.[id];
    if (v === undefined || v === null) return '—';
    return typeof v === 'number' && id.includes('traffic') ? this.i18n.bytes(v) : this.i18n.num(v);
  }

  toggleVisible(id: string): void {
    const showing = !this.layoutOf(id).visible;
    // 1) Capture the exact on-screen positions first, then release the
    //    DOM from GridStack BEFORE Angular adds/removes the widget node.
    //    Destroying after the DOM change let GridStack drop/shuffle a
    //    different widget.
    this.syncGridPositions();
    this.grid?.destroy(false);
    this.grid = null;
    this.gridKey = '';
    this.gridEl?.nativeElement.classList.remove('grid-ready');
    // 2) Toggle only this widget. When showing, if its old spot is now
    //    occupied, place it in the first free slot instead of overlapping
    //    (overlap made GridStack push another widget out of sight).
    const patch: Partial<WidgetLayout> = { visible: showing };
    if (showing) {
      const me = this.layoutOf(id);
      const others = this.layout().filter((w) => w.visible && w.id !== id);
      const overlaps = (x: number, y: number): boolean => others.some((o) =>
        x < o.x + o.w && o.x < x + me.w && y < o.y + o.h && o.y < y + me.h);
      if (overlaps(me.x, me.y)) {
        outer: for (let y = 0; y <= 40; y++) {
          for (const x of [0, 6]) {
            if (x + me.w <= 12 && !overlaps(x, y)) { patch.x = x; patch.y = y; break outer; }
          }
        }
      }
    }
    this.updateLayout(id, patch);
    this.saveLayout();
    // 3) Rebuild GridStack over exactly the nodes Angular rendered.
    requestAnimationFrame(() => requestAnimationFrame(() => this.initGrid(true)));
  }


  private updateLayout(id: string, patch: Partial<WidgetLayout>): void {
    this.layout.update((list) => {
      const found = list.some((w) => w.id === id);
      const next = found
        ? list.map((w) => (w.id === id ? { ...w, ...patch } : w))
        : [...list, { ...this.layoutOf(id), ...patch }];
      next.forEach((w) => { w.v = 8; });
      localStorage.setItem('flowds-dashboard-layout', JSON.stringify(next));
      return next;
    });
  }

  private saveLayout(): void {
    this.api.put('dashboard/layout/', { widgets: this.layout() }).subscribe({ error: () => undefined });
  }

  private readLocalLayout(): WidgetLayout[] {
    try {
      const raw = localStorage.getItem('flowds-dashboard-layout');
      if (raw) return this.mergeLayout(JSON.parse(raw) as WidgetLayout[]);
    } catch { /* fall through to default */ }
    return [...DEFAULT_LAYOUT];
  }

  private mergeLayout(saved: WidgetLayout[]): WidgetLayout[] {
    // A layout is only trusted as a whole. The broken audit grid persisted
    // individually "sane" but collectively corrupt layouts (one/two
    // full-width widgets, the rest hidden or overlapping at 0,0), which
    // rendered as a single wide widget with everything else missing.
    // Legacy (unversioned) layouts that are not a complete, non-overlapping
    // set of all widgets are repaired to the healthy default, all visible.
    // Versioned layouts (saved by this code) keep the user's exact choices,
    // including hidden widgets and full-width charts.
    const byId = new Map<string, WidgetLayout>();
    let corrupt = !Array.isArray(saved) || saved.length !== DEFAULT_LAYOUT.length;
    for (const item of Array.isArray(saved) ? saved : []) {
      if (!item || byId.has(item.id) || !DEFAULT_LAYOUT.some((d) => d.id === item.id)) corrupt = true;
      else byId.set(item.id, item);
    }
    const normalized = DEFAULT_LAYOUT.map((d) => {
      const item = byId.get(d.id);
      if (!item) { corrupt = true; return { ...d }; }
      const x = Number(item.x), y = Number(item.y), w = Number(item.w), h = Number(item.h);
      const sane = [x, y, w, h].every(Number.isInteger)
        && w >= 3 && w <= 12 && h >= 1 && h <= 12
        && x >= 0 && x + w <= 12 && y >= 0 && y <= 80;
      if (!sane) corrupt = true;
      return sane
        ? { id: d.id, x, y, w, h, visible: item.visible !== false, v: item.v }
        : { ...d, visible: item.visible !== false, v: item.v };
    });
    const visible = normalized.filter((w) => w.visible);
    for (let i = 0; i < visible.length; i++) {
      for (let j = i + 1; j < visible.length; j++) {
        const a = visible[i], b = visible[j];
        if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) corrupt = true;
      }
    }
    const versioned = normalized.every((w) => w.v === 8);
    if (corrupt || (!versioned && visible.length !== DEFAULT_LAYOUT.length)) {
      return DEFAULT_LAYOUT.map((d) => ({ ...d }));
    }
    return normalized;
  }
}
