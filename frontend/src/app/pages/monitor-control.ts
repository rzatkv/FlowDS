import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, ApiError, Paged, Toasts } from '../core/api';
import { I18n } from '../core/i18n';
import { Icon } from '../shared/icon';
import { ConfirmDelete, Modal, Pager } from '../shared/ui';

interface MonitorOption {
  id: number; device_name: string; nfsen_ip: string; nfsen_domain: string;
}
interface MonitorInterface {
  router: string; router_name: string; ifindex: number;
  interface: string; interface_name: string; ifname: string;
  description: string; label: string;
}
interface InterfaceList {
  interfaces: MonitorInterface[]; source?: string;
  monitor?: { id: number; device_name: string };
}
interface InterfaceResult { ok: boolean; interface?: MonitorInterface; deleted?: MonitorInterface }

type SortKey = 'ifindex' | 'interface_name' | 'router_name' | 'description';

/* ------------------------------------------------------------------ */
/* Monitor control: interfaces of one NfSen server (list/add/edit/     */
/* delete through the panel backend proxy; the NfSen key never         */
/* reaches the frontend).                                              */
/* ------------------------------------------------------------------ */
@Component({
  selector: 'app-monitor-control-page',
  standalone: true,
  imports: [FormsModule, Icon, Modal, ConfirmDelete, Pager],
  template: `
  <div class="page">
    <div class="page-head">
      <span class="head-icon"><app-icon name="monitor-control" [size]="26" /></span>
      <h1>{{ i18n.d('monitorControl') }}</h1>
      <span class="spacer"></span>
      <button type="button" class="btn btn-primary" [disabled]="!selectedMonitor()" (click)="openAdd()">
        <app-icon name="plus" [size]="18" />{{ i18n.t('افزودن اینترفیس', 'Add interface') }}
      </button>
    </div>

    <div class="toolbar">
      <div class="field" style="flex:1 1 280px">
        <label>{{ i18n.t('سرور پایشگر', 'Monitor server') }}</label>
        <select class="input" style="flex:none;height:46px" [ngModel]="monitorId()" (ngModelChange)="monitorId.set($event); onMonitorChange()"
                [attr.aria-label]="i18n.t('سرور پایشگر', 'Monitor server')">
          <option [ngValue]="null">{{ i18n.t('سرور پایشگر را انتخاب کنید', 'Select a monitor server') }}</option>
          @for (m of monitors(); track m.id) {
            <option [ngValue]="m.id">{{ m.device_name }} — {{ m.nfsen_domain || m.nfsen_ip }}</option>
          }
        </select>
      </div>
      <button type="button" class="btn icon-btn" [disabled]="!selectedMonitor() || loading()"
              (click)="loadInterfaces()" [attr.aria-label]="i18n.t('بازنشانی', 'Refresh')"
              [title]="i18n.t('بازنشانی', 'Refresh')">
        <app-icon name="refresh" [size]="19" />
      </button>
    </div>

    @if (!monitorsLoading() && !monitors().length) {
      <div class="card"><div class="empty">{{ i18n.t('پایشگری ثبت نشده است.', 'No monitors are registered.') }}</div></div>
    } @else if (!selectedMonitor()) {
      <div class="card"><div class="empty">
        {{ i18n.t('سرور پایشگر را انتخاب کنید تا لیست اینترفیس‌هایش بارگذاری شود.',
                   'Select a monitor server to load its interfaces.') }}
      </div></div>
    } @else {
      <div class="toolbar">
        <input class="input" [(ngModel)]="search" (ngModelChange)="onFilterChange()"
               [placeholder]="i18n.t('جستجو: نام اینترفیس، توضیحات، برچسب…', 'Search: interface name, description, label…')"
               [attr.aria-label]="i18n.d('search')">
        <select class="input" [(ngModel)]="routerFilter" (ngModelChange)="onFilterChange()"
                [attr.aria-label]="i18n.t('روتر', 'Router')">
          <option value="">{{ i18n.t('همه روترها', 'All routers') }}</option>
          @for (r of routers(); track r) { <option [value]="r">{{ r }}</option> }
        </select>
        <select class="input" [(ngModel)]="descriptionFilter" (ngModelChange)="onFilterChange()"
                [attr.aria-label]="i18n.t('توضیحات', 'Description')">
          <option value="">{{ i18n.t('همه اینترفیس‌ها', 'All interfaces') }}</option>
          <option value="with">{{ i18n.t('دارای توضیحات', 'With description') }}</option>
          <option value="without">{{ i18n.t('بدون توضیحات', 'Without description') }}</option>
        </select>
        <input class="input" dir="ltr" type="number" min="1" [(ngModel)]="ifindexMin"
               (ngModelChange)="onFilterChange()"
               [placeholder]="i18n.t('کمترین شماره اینترفیس', 'Minimum ifIndex')"
               [attr.aria-label]="i18n.t('کمترین شماره اینترفیس', 'Minimum ifIndex')">
        <input class="input" dir="ltr" type="number" min="1" [(ngModel)]="ifindexMax"
               (ngModelChange)="onFilterChange()"
               [placeholder]="i18n.t('بیشترین شماره اینترفیس', 'Maximum ifIndex')"
               [attr.aria-label]="i18n.t('بیشترین شماره اینترفیس', 'Maximum ifIndex')">
        <select class="input" [(ngModel)]="ordering" (ngModelChange)="onOrderingChange()"
                [attr.aria-label]="i18n.t('مرتب‌سازی', 'Ordering')">
          <option value="ifindex">{{ i18n.t('ifIndex (صعودی)', 'ifIndex (ascending)') }}</option>
          <option value="-ifindex">{{ i18n.t('ifIndex (نزولی)', 'ifIndex (descending)') }}</option>
          <option value="interface_name">{{ i18n.t('نام اینترفیس (صعودی)', 'Interface name (ascending)') }}</option>
          <option value="-interface_name">{{ i18n.t('نام اینترفیس (نزولی)', 'Interface name (descending)') }}</option>
          <option value="router_name">{{ i18n.t('روتر (صعودی)', 'Router (ascending)') }}</option>
          <option value="-router_name">{{ i18n.t('روتر (نزولی)', 'Router (descending)') }}</option>
        </select>
        <select class="input" [(ngModel)]="pageSize" (ngModelChange)="onFilterChange()"
                [attr.aria-label]="i18n.t('تعداد در صفحه', 'Per page')">
          <option [ngValue]="10">10</option>
          <option [ngValue]="20">20</option>
          <option [ngValue]="50">50</option>
          <option [ngValue]="100">100</option>
        </select>
        <button type="button" class="btn" (click)="clearFilters()">
          <app-icon name="filter" [size]="17" />{{ i18n.t('پاک‌کردن فیلترها', 'Clear filters') }}
        </button>
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
        <span class="badge">{{ i18n.t('همه اینترفیس‌ها', 'All interfaces') }}: {{ i18n.num(interfaces().length) }}</span>
        <span class="badge ok">{{ i18n.t('نتیجه فیلتر', 'Filtered interfaces') }}: {{ i18n.num(filteredRows().length) }}</span>
        @if (source()) {
          <span class="badge warn">{{ i18n.t('منبع داده', 'Data source') }}:
            {{ source() === 'mysql' ? i18n.t('پایگاه داده', 'Database') : i18n.t('فایل تنظیمات', 'Settings file') }}</span>
        }
      </div>

      @if (loadError()) {
        <div class="card"><div class="empty">
          <p class="field-error">{{ loadError() }}</p>
          <button type="button" class="btn" (click)="loadInterfaces()">
            <app-icon name="refresh" [size]="17" />{{ i18n.t('تلاش دوباره', 'Try again') }}
          </button>
        </div></div>
      } @else {
        <div class="table-wrap">
          <table class="tbl">
            <thead><tr>
              <th><button type="button" class="btn btn-ghost btn-sm" style="background:transparent;border:none;box-shadow:none;padding:0" (click)="sortBy('ifindex')">ifIndex{{ sortMark('ifindex') }}</button></th>
              <th><button type="button" class="btn btn-ghost btn-sm" style="background:transparent;border:none;box-shadow:none;padding:0" (click)="sortBy('interface_name')">{{ i18n.t('نام اینترفیس', 'Interface name') }}{{ sortMark('interface_name') }}</button></th>
              <th><button type="button" class="btn btn-ghost btn-sm" style="background:transparent;border:none;box-shadow:none;padding:0" (click)="sortBy('router_name')">{{ i18n.t('روتر', 'Router') }}{{ sortMark('router_name') }}</button></th>
              <th><button type="button" class="btn btn-ghost btn-sm" style="background:transparent;border:none;box-shadow:none;padding:0" (click)="sortBy('description')">{{ i18n.t('توضیحات', 'Description') }}{{ sortMark('description') }}</button></th>
              <th>{{ i18n.d('operations') }}</th>
            </tr></thead>
            <tbody>
              @for (row of pageRows(); track row.router_name + ':' + row.ifindex) {
                <tr>
                  <td class="mono">{{ i18n.num(row.ifindex) }}</td>
                  <td>
                    <strong class="mono">{{ row.interface_name }}</strong>
                    @if (row.label && row.label !== row.interface_name) {
                      <div class="muted mono" style="font-size:12.5px">{{ row.label }}</div>
                    }
                  </td>
                  <td class="mono">{{ row.router_name }}</td>
                  <td>{{ row.description || '—' }}</td>
                  <td><div class="ops">
                    <button type="button" class="btn btn-sm" (click)="openEdit(row)">
                      <app-icon name="edit" [size]="16" />{{ i18n.d('edit') }}
                    </button>
                    <button type="button" class="btn btn-sm btn-danger" (click)="deleteTarget.set(row)">
                      <app-icon name="trash" [size]="16" />{{ i18n.d('remove') }}
                    </button>
                  </div></td>
                </tr>
              } @empty {
                <tr><td colspan="5"><div class="empty">
                  {{ loading() ? i18n.t('در حال بارگذاری اینترفیس‌ها…', 'Loading interfaces…')
                    : interfaces().length
                      ? i18n.t('اینترفیسی با این فیلترها پیدا نشد.', 'No interfaces match the filters.')
                      : i18n.t('برای این سرور پایشگر اینترفیسی پیدا نشد.', 'No interfaces found for this monitor server.') }}
                </div></td></tr>
              }
            </tbody>
          </table>
          <app-pager [page]="page()" [count]="filteredRows().length" [pageSize]="pageSize"
                     (pageChange)="page.set($event)" />
        </div>
      }
    }
  </div>

  <app-modal [open]="formOpen()"
             [title]="editing() ? i18n.t('ویرایش اینترفیس', 'Edit interface') : i18n.t('افزودن اینترفیس', 'Add interface')"
             (close)="formOpen.set(false)">
    <div class="form-grid">
      <div class="field">
        <label>ifIndex</label>
        <input class="input mono" dir="ltr" type="number" min="1" [(ngModel)]="form.ifindex"
               [class.invalid]="!!formError()" autocomplete="off">
      </div>
      <div class="field">
        <label>{{ i18n.t('نام اینترفیس', 'Interface name') }}</label>
        <input class="input mono" dir="ltr" [(ngModel)]="form.interface_name"
               [class.invalid]="!!formError()" autocomplete="off" placeholder="Port-channel2.2026">
      </div>
      <div class="field">
        <label>{{ i18n.t('نام روتر', 'Router name') }} ({{ i18n.t('اختیاری', 'Optional') }})</label>
        <input class="input mono" dir="ltr" [(ngModel)]="form.router_name" autocomplete="off"
               [placeholder]="selectedMonitor()?.device_name ?? ''">
      </div>
      <div class="field">
        <label>{{ i18n.t('توضیحات', 'Description') }} ({{ i18n.t('اختیاری', 'Optional') }})</label>
        <input class="input" [(ngModel)]="form.description" autocomplete="off">
      </div>
    </div>
    @if (formError()) { <p class="field-error" style="margin-top:12px">{{ formError() }}</p> }
    <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:20px;flex-wrap:wrap">
      <button type="button" class="btn" (click)="formOpen.set(false)">{{ i18n.d('cancel') }}</button>
      <button type="button" class="btn btn-primary" [disabled]="saving() || !formValid()" (click)="save()">
        <app-icon name="check" [size]="18" />{{ i18n.d('save') }}
      </button>
    </div>
  </app-modal>

  <app-confirm-delete [open]="!!deleteTarget()" [expected]="deleteTarget()?.interface_name ?? ''"
                      [busy]="deleteBusy()" (close)="deleteTarget.set(null)"
                      (confirm)="confirmDelete()" />
  `,
})
export class MonitorControlPage {
  i18n = inject(I18n);
  private api = inject(Api);
  private toasts = inject(Toasts);

  monitors = signal<MonitorOption[]>([]);
  monitorsLoading = signal(true);
  monitorId = signal<number | null>(null);

  interfaces = signal<MonitorInterface[]>([]);
  source = signal('');
  loading = signal(false);
  loadError = signal('');

  search = '';
  routerFilter = '';
  descriptionFilter = '';
  ifindexMin: number | null = null;
  ifindexMax: number | null = null;
  ordering = 'ifindex';
  sortKey = signal<SortKey>('ifindex');
  sortDir = signal<1 | -1>(1);
  page = signal(1);
  pageSize = 20;

  formOpen = signal(false);
  editing = signal<MonitorInterface | null>(null);
  form = { ifindex: null as number | null, interface_name: '', router_name: '', description: '' };
  formError = signal('');
  saving = signal(false);

  deleteTarget = signal<MonitorInterface | null>(null);
  deleteBusy = signal(false);

  selectedMonitor = computed(() =>
    this.monitors().find((m) => m.id === this.monitorId()) ?? null);
  routers = computed(() =>
    [...new Set(this.interfaces().map((r) => r.router_name).filter(Boolean))].sort());
  filteredRows(): MonitorInterface[] {
    const q = this.search.trim().toLowerCase();
    const rows = this.interfaces().filter((r) => {
      if (this.routerFilter && r.router_name !== this.routerFilter) return false;
      if (this.descriptionFilter === 'with' && !r.description) return false;
      if (this.descriptionFilter === 'without' && r.description) return false;
      if (this.ifindexMin !== null && this.ifindexMin !== undefined
          && r.ifindex < Number(this.ifindexMin)) return false;
      if (this.ifindexMax !== null && this.ifindexMax !== undefined
          && r.ifindex > Number(this.ifindexMax)) return false;
      if (q && ![r.interface_name, r.description, r.label, r.router_name,
                 String(r.ifindex)].join(' ').toLowerCase().includes(q)) return false;
      return true;
    });
    const key = this.sortKey();
    const dir = this.sortDir();
    return rows.sort((a, b) => {
      const av = a[key];
      const bv = b[key];
      const cmp = typeof av === 'number' && typeof bv === 'number'
        ? av - bv : String(av).localeCompare(String(bv));
      return cmp * dir;
    });
  }
  pageRows(): MonitorInterface[] {
    const start = (this.page() - 1) * this.pageSize;
    return this.filteredRows().slice(start, start + this.pageSize);
  }

  constructor() { this.loadMonitors(); }

  loadMonitors(): void {
    this.monitorsLoading.set(true);
    this.api.get<Paged<MonitorOption>>('monitors/', { page_size: 100, ordering: 'device_name' })
      .subscribe({
        next: (res) => { this.monitors.set(res.results); this.monitorsLoading.set(false); },
        error: () => { this.monitors.set([]); this.monitorsLoading.set(false); },
      });
  }

  onMonitorChange(): void {
    this.interfaces.set([]);
    this.source.set('');
    this.loadError.set('');
    this.clearFilters();
    if (this.selectedMonitor()) this.loadInterfaces();
  }

  loadInterfaces(): void {
    const monitor = this.selectedMonitor();
    if (!monitor) return;
    this.loading.set(true);
    this.loadError.set('');
    this.api.get<InterfaceList>(`monitors/${monitor.id}/interfaces/`, {}, false).subscribe({
      next: (res) => {
        this.interfaces.set(res.interfaces ?? []);
        this.source.set(res.source ?? '');
        this.page.set(1);
        this.loading.set(false);
      },
      error: (err: ApiError) => {
        this.interfaces.set([]);
        this.loadError.set(err.diagnostic || err.detail);
        this.loading.set(false);
      },
    });
  }

  onFilterChange(): void { this.page.set(1); }
  onOrderingChange(): void {
    const desc = this.ordering.startsWith('-');
    this.sortKey.set((desc ? this.ordering.slice(1) : this.ordering) as SortKey);
    this.sortDir.set(desc ? -1 : 1);
    this.page.set(1);
  }
  sortBy(key: SortKey): void {
    if (this.sortKey() === key) this.sortDir.set(this.sortDir() === 1 ? -1 : 1);
    else { this.sortKey.set(key); this.sortDir.set(1); }
    this.ordering = (this.sortDir() === -1 ? '-' : '') + key;
    this.page.set(1);
  }
  sortMark(key: SortKey): string {
    return this.sortKey() === key ? (this.sortDir() === 1 ? ' ↑' : ' ↓') : '';
  }
  clearFilters(): void {
    this.search = '';
    this.routerFilter = '';
    this.descriptionFilter = '';
    this.ifindexMin = null;
    this.ifindexMax = null;
    this.ordering = 'ifindex';
    this.sortKey.set('ifindex');
    this.sortDir.set(1);
    this.page.set(1);
  }

  formValid(): boolean {
    return Number.isInteger(Number(this.form.ifindex)) && Number(this.form.ifindex) >= 1
      && !!this.form.interface_name.trim();
  }

  openAdd(): void {
    this.editing.set(null);
    this.form = { ifindex: null, interface_name: '', router_name: '', description: '' };
    this.formError.set('');
    this.formOpen.set(true);
  }
  openEdit(row: MonitorInterface): void {
    this.editing.set(row);
    this.form = {
      ifindex: row.ifindex, interface_name: row.interface_name,
      router_name: row.router_name, description: row.description ?? '',
    };
    this.formError.set('');
    this.formOpen.set(true);
  }

  save(): void {
    const monitor = this.selectedMonitor();
    if (!monitor || !this.formValid()) return;
    const editing = this.editing();
    this.saving.set(true);
    this.formError.set('');
    const fail = (err: ApiError): void => {
      this.saving.set(false);
      this.formError.set(err.diagnostic || err.detail);
    };
    if (editing) {
      const payload: Record<string, string | number> = {
        interface_name: this.form.interface_name.trim(),
        description: this.form.description.trim(),
        router_name: editing.router_name,
      };
      if (Number(this.form.ifindex) !== editing.ifindex) {
        payload['new_ifindex'] = Number(this.form.ifindex);
      }
      if (this.form.router_name.trim()
          && this.form.router_name.trim() !== editing.router_name) {
        payload['new_router_name'] = this.form.router_name.trim();
      }
      this.api.put<InterfaceResult>(
        `monitors/${monitor.id}/interfaces/${editing.ifindex}/`, payload).subscribe({
        next: () => {
          this.saving.set(false);
          this.formOpen.set(false);
          this.toasts.ok(this.i18n.t('اینترفیس ویرایش شد.', 'Interface updated.'));
          this.loadInterfaces();
        },
        error: fail,
      });
    } else {
      const payload: Record<string, string | number> = {
        ifindex: Number(this.form.ifindex),
        interface_name: this.form.interface_name.trim(),
        description: this.form.description.trim(),
      };
      if (this.form.router_name.trim()) payload['router_name'] = this.form.router_name.trim();
      this.api.post<InterfaceResult>(`monitors/${monitor.id}/interfaces/`, payload).subscribe({
        next: () => {
          this.saving.set(false);
          this.formOpen.set(false);
          this.toasts.ok(this.i18n.t('اینترفیس افزوده شد.', 'Interface added.'));
          this.loadInterfaces();
        },
        error: fail,
      });
    }
  }

  confirmDelete(): void {
    const monitor = this.selectedMonitor();
    const row = this.deleteTarget();
    if (!monitor || !row) return;
    this.deleteBusy.set(true);
    this.api.delete<InterfaceResult>(
      `monitors/${monitor.id}/interfaces/${row.ifindex}/`,
      { router_name: row.router_name, interface_name: row.interface_name }).subscribe({
      next: () => {
        this.deleteBusy.set(false);
        this.deleteTarget.set(null);
        this.toasts.ok(this.i18n.t('اینترفیس حذف شد.', 'Interface deleted.'));
        this.loadInterfaces();
      },
      error: () => { this.deleteBusy.set(false); },
    });
  }
}
