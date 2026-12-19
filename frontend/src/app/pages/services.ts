import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, ApiError, Paged, Toasts } from '../core/api';
import { I18n } from '../core/i18n';
import { Icon } from '../shared/icon';
import { DatePicker } from '../shared/date-picker';
import { ChartCard, ChartKind, ConfirmDelete, Modal, Pager } from '../shared/ui';

interface ServiceItem {
  id: number;
  service_code: string;
  server_name: string;
  ip_addresses: string;
  interface_type: string;
  interface_name: string;
  bandwidth_mbps: number;
  monthly_traffic_bytes: number;
  monthly_traffic_gb?: number;
  used_gb?: number;
  remaining_gb?: number;
  traffic_calc: string;
  device: number | null;
  device_name?: string | null;
  monitor: number | null;
  monitor_name?: string | null;
  customer: number | null;
  customer_name?: string | null;
  customer_code?: string | null;
  reset_monthly: boolean;
  status: string;
  used_bytes: number;
  remaining_bytes: number;
  percent_used: number;
  initial_execution?: {
    ok?: boolean;
    status?: string;
    error?: string | null;
    output?: string | null;
  } | null;
}

interface DeviceOption { id: number; name: string }
interface MonitorOption { id: number; device_name: string }
interface CustomerOption { id: number; customer_code: string; full_name: string }

interface ChartData {
  labels: string[];
  series: { name: string; data: number[] }[];
}


const PAGE_SIZE = 20;
const UNIT_BYTES = { GiB: 1024 ** 3 };
const INTERFACE_NAME_RE = /^[0-9]+([/.][0-9]+)*$/;
const ENGLISH_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/** سرویس‌ها — table, add/edit popups, add-traffic popup, delete by server name. */
@Component({
  selector: 'app-services-page',
  standalone: true,
  imports: [FormsModule, Icon, Modal, ConfirmDelete, Pager ],
  template: `
    <div class="page">
      <div class="page-head">
        <span class="head-icon"><app-icon name="services" [size]="26" /></span>
        <h1>{{ i18n.d('services') }}</h1>
        <span class="spacer"></span>
        <button type="button" class="btn btn-primary" (click)="openAdd()">
          <app-icon name="plus" [size]="18" />{{ i18n.t('افزودن سرویس', 'Add service') }}
        </button>
      </div>

      <section class="card">
        <div class="toolbar">
          <input class="input" type="search" [(ngModel)]="search" (ngModelChange)="onSearchChange()"
                 [placeholder]="i18n.t('جستجو بر اساس شناسه سرویس، نام سرور، آی‌پی یا مشتری…', 'Search by service code, server name, IP or customer…')"
                 [attr.aria-label]="i18n.d('search')">
          <select class="input" [(ngModel)]="status" (ngModelChange)="onFilterChange()"
                  [attr.aria-label]="i18n.t('وضعیت', 'Status')">
            <option value="">{{ i18n.t('همه وضعیت‌ها', 'All statuses') }}</option>
            <option value="active">{{ i18n.t('فعال', 'Active') }}</option>
            <option value="limited">{{ i18n.t('محدودشده', 'Limited') }}</option>
            <option value="blocked">{{ i18n.t('مسدود', 'Blocked') }}</option>
            <option value="inactive">{{ i18n.t('غیرفعال', 'Inactive') }}</option>
          </select>
          <select class="input" [(ngModel)]="deviceFilter" (ngModelChange)="onFilterChange()"
                  [attr.aria-label]="i18n.t('دستگاه', 'Device')">
            <option [ngValue]="null">{{ i18n.t('همه دستگاه‌ها', 'All devices') }}</option>
            @for (d of devices(); track d.id) {
              <option [ngValue]="d.id">{{ d.name }}</option>
            }
          </select>
          <select class="input" [(ngModel)]="monitorFilter" (ngModelChange)="onFilterChange()"
                  [attr.aria-label]="i18n.t('پایشگر ترافیک', 'Traffic monitor')">
            <option [ngValue]="null">{{ i18n.t('همه پایشگرها', 'All monitors') }}</option>
            @for (m of monitors(); track m.id) {
              <option [ngValue]="m.id">{{ m.device_name }}</option>
            }
          </select>
          <select class="input" [(ngModel)]="ordering" (ngModelChange)="onFilterChange()"
                  [attr.aria-label]="i18n.t('مرتب‌سازی', 'Ordering')">
            <option value="">{{ i18n.t('مرتب‌سازی پیش‌فرض', 'Default ordering') }}</option>
            <option value="service_code">{{ i18n.t('شناسه سرویس (صعودی)', 'Service code (ascending)') }}</option>
            <option value="-service_code">{{ i18n.t('شناسه سرویس (نزولی)', 'Service code (descending)') }}</option>
            <option value="server_name">{{ i18n.t('نام سرور اختصاصی (صعودی)', 'Server name (ascending)') }}</option>
            <option value="-server_name">{{ i18n.t('نام سرور اختصاصی (نزولی)', 'Server name (descending)') }}</option>
            <option value="-percent_used">{{ i18n.t('بیشترین درصد مصرف', 'Highest usage percent') }}</option>
            <option value="-monthly_traffic_bytes">{{ i18n.t('بیشترین ترافیک ماهیانه', 'Highest monthly traffic') }}</option>
          </select>
        </div>

        <div class="table-wrap">
          <table class="tbl">
            <thead>
              <tr>
                <th>{{ i18n.t('شناسه سرویس', 'Service code') }}</th>
                <th>{{ i18n.t('نام سرور اختصاصی', 'Server name') }}</th>
                <th>{{ i18n.t('مشتری', 'Customer') }}</th>
                <th>{{ i18n.t('اینترفیس', 'Interface') }}</th>
                <th>{{ i18n.t('پهنای باند', 'Bandwidth') }}</th>
                <th>{{ i18n.t('ترافیک ماهیانه', 'Monthly traffic') }}</th>
                <th>{{ i18n.t('مصرف‌شده / باقی‌مانده', 'Used / remaining') }}</th>
                <th>{{ i18n.t('وضعیت', 'Status') }}</th>
                <th>{{ i18n.t('دستگاه / پایشگر', 'Device / monitor') }}</th>
                <th>{{ i18n.d('operations') }}</th>
              </tr>
            </thead>
            <tbody>
              @for (s of rows(); track s.id) {
                <tr>
                  <td class="mono" dir="ltr">{{ s.service_code }}</td>
                  <td class="mono" dir="ltr">{{ s.server_name }}</td>
                  <td>
                    @if (customerLabel(s)) {
                      {{ customerLabel(s) }}
                      @if (customerCode(s)) {
                        <div class="muted mono" dir="ltr">{{ customerCode(s) }}</div>
                      }
                    } @else { — }
                  </td>
                  <td class="mono" dir="ltr" style="white-space:nowrap">{{ s.interface_type }}{{ s.interface_name }}</td>
                  <td class="mono" dir="ltr">{{ i18n.num(s.bandwidth_mbps) }}m</td>
                  <td><bdi dir="ltr">{{ i18n.bytes(s.monthly_traffic_bytes) }}</bdi></td>
                  <td style="min-width:170px">
                    <div><bdi dir="ltr">{{ i18n.bytes(s.used_bytes) }} / {{ remainingText(s) }}</bdi></div>
                    <div class="usage-bar" role="progressbar" [attr.aria-valuenow]="pct(s)" aria-valuemin="0" aria-valuemax="100">
                      <span class="usage-fill" [class.warn]="pct(s) >= 70 && pct(s) < 90" [class.full]="pct(s) >= 90"
                            [style.width.%]="pct(s)"></span>
                    </div>
                    <span class="usage-pct">{{ i18n.num(pctText(s)) }}{{ i18n.t('٪', '%') }}</span>
                  </td>
                  <td><span class="badge" [class]="statusClass(s.status)">{{ statusLabel(s.status) }}</span></td>
                  <td>
                    <div>{{ deviceLabel(s) || '—' }}</div>
                    <div class="muted">{{ monitorLabel(s) || '—' }}</div>
                  </td>
                  <td>
                    <div class="ops">
                      <button type="button" class="btn btn-sm icon-btn" (click)="openAddTraffic(s)"
                              [attr.aria-label]="i18n.t('اضافه کردن ترافیک', 'Add traffic')"
                              [title]="i18n.t('اضافه کردن ترافیک', 'Add traffic')">
                        <app-icon name="wallet" [size]="17" />
                      </button>
                      <button type="button" class="btn btn-sm icon-btn" (click)="openEdit(s)"
                              [attr.aria-label]="i18n.d('edit')" [title]="i18n.d('edit')">
                        <app-icon name="edit" [size]="17" />
                      </button>
                      <button type="button" class="btn btn-sm icon-btn" (click)="deleting.set(s)"
                              [attr.aria-label]="i18n.d('remove')" [title]="i18n.d('remove')">
                        <app-icon name="trash" [size]="17" />
                      </button>
                    </div>
                  </td>
                </tr>
              }
            </tbody>
          </table>
          @if (loading() && !rows().length) {
            <div class="empty">{{ i18n.d('loading') }}</div>
          } @else if (!rows().length) {
            <div class="empty">{{ i18n.d('noData') }}</div>
          }
        </div>
        <app-pager [page]="page()" [count]="count()" [pageSize]="pageSize" (pageChange)="goPage($event)" />
      </section>

      <app-modal [open]="formOpen()" [wide]="true" (close)="formOpen.set(false)"
                 [title]="formId === null ? i18n.t('افزودن سرویس', 'Add service') : i18n.t('ویرایش سرویس', 'Edit service')">
        <div class="form-grid">
          <div class="field">
            <label>{{ i18n.t('شناسه سرویس', 'Service code') }}</label>
            <input class="input" dir="ltr" [(ngModel)]="form.service_code" [class.invalid]="err('service_code')"
                   autocomplete="off">
            @if (err('service_code')) { <span class="field-error">{{ err('service_code') }}</span> }
          </div>
          <div class="field">
            <label>{{ i18n.t('نام سرور اختصاصی (انگلیسی)', 'Server name (English)') }}</label>
            <input class="input" dir="ltr" [(ngModel)]="form.server_name" [class.invalid]="err('server_name')"
                   autocomplete="off">
            @if (err('server_name')) { <span class="field-error">{{ err('server_name') }}</span> }
          </div>
          <div class="field">
            <label>{{ i18n.t('نوع اینترفیس', 'Interface type') }}</label>
            <select class="input" dir="ltr" [(ngModel)]="form.interface_type" [class.invalid]="err('interface_type')">
              <option value="Port-channel">Port-channel</option>
              <option value="vlan">vlan</option>
              <option value="Ethernet">Ethernet</option>
            </select>
            @if (err('interface_type')) { <span class="field-error">{{ err('interface_type') }}</span> }
          </div>
          <div class="field">
            <label>{{ i18n.t('نام اینترفیس (عددی با / یا .)', 'Interface name (numeric with / or .)') }}</label>
            <input class="input" dir="ltr" [(ngModel)]="form.interface_name" [class.invalid]="err('interface_name')"
                   placeholder="2.1351" autocomplete="off">
            @if (err('interface_name')) { <span class="field-error">{{ err('interface_name') }}</span> }
          </div>
          <div class="field">
            <label>{{ i18n.t('پهنای باند (مگابیت)', 'Bandwidth (Mbps)') }}</label>
            <div dir="ltr" style="display:flex;align-items:center;gap:8px">
              <input class="input" type="number" min="0" step="1" style="flex:1;min-width:0"
                     [(ngModel)]="form.bandwidth_mbps" [class.invalid]="err('bandwidth_mbps')">
              <span class="badge mono">m</span>
            </div>
            @if (err('bandwidth_mbps')) { <span class="field-error">{{ err('bandwidth_mbps') }}</span> }
          </div>
          <div class="field">
            <label>{{ i18n.t('کل ترافیک ماهیانه (GiB)', 'Total monthly traffic (GiB)') }}</label>
            <div style="display:flex;gap:8px">
              <input class="input" type="number" min="0" step="any" dir="ltr" style="flex:1;min-width:0"
                     [(ngModel)]="form.monthly_amount" [class.invalid]="err('monthly_traffic_bytes')">
              <span class="badge">{{ i18n.t('GiB', 'GiB') }}</span>
            </div>
            @if (monthlyBytes() > 0) {
              <span class="muted">{{ i18n.bytes(monthlyBytes()) }}</span>
            }
            @if (err('monthly_traffic_bytes')) { <span class="field-error">{{ err('monthly_traffic_bytes') }}</span> }
          </div>
          <div class="field">
            <label>{{ i18n.t('نوع محاسبه ترافیک', 'Traffic calculation') }}</label>
            <select class="input" [(ngModel)]="form.traffic_calc" [class.invalid]="err('traffic_calc')">
              <option value="download">{{ i18n.t('دانلود', 'Download') }}</option>
              <option value="upload">{{ i18n.t('آپلود', 'Upload') }}</option>
              <option value="both">{{ i18n.t('آپلود + دانلود', 'Upload + Download') }}</option>
            </select>
            @if (err('traffic_calc')) { <span class="field-error">{{ err('traffic_calc') }}</span> }
          </div>
          <div class="field">
            <label>{{ i18n.t('دستگاه', 'Device') }}</label>
            <select class="input" [(ngModel)]="form.device" [class.invalid]="err('device')">
              <option [ngValue]="null">{{ i18n.t('دستگاه را انتخاب کنید', 'Choose a device') }}</option>
              @for (d of devices(); track d.id) {
                <option [ngValue]="d.id">{{ d.name }}</option>
              }
            </select>
            @if (err('device')) { <span class="field-error">{{ err('device') }}</span> }
          </div>
          <div class="field">
            <label>{{ i18n.t('سرور پایشگر ترافیک', 'Traffic monitor server') }}</label>
            <select class="input" [(ngModel)]="form.monitor" [class.invalid]="err('monitor')">
              <option [ngValue]="null">{{ i18n.t('پایشگر را انتخاب کنید', 'Choose a monitor') }}</option>
              @for (m of monitors(); track m.id) {
                <option [ngValue]="m.id">{{ m.device_name }}</option>
              }
            </select>
            @if (err('monitor')) { <span class="field-error">{{ err('monitor') }}</span> }
          </div>
          <div class="field">
            <label>{{ i18n.t('مشتری', 'Customer') }}</label>
            <select class="input" [(ngModel)]="form.customer" [class.invalid]="err('customer')">
              <option [ngValue]="null">{{ i18n.t('بدون مشتری', 'No customer') }}</option>
              @for (c of customers(); track c.id) {
                <option [ngValue]="c.id">{{ c.full_name }} ({{ c.customer_code }})</option>
              }
            </select>
            @if (err('customer')) { <span class="field-error">{{ err('customer') }}</span> }
          </div>
        </div>

        <div class="field" style="margin-top:16px">
          <label>{{ i18n.t('آی‌پی‌های سرویس (با , جدا کنید)', 'Service IP addresses (comma separated)') }}</label>
          <textarea class="input" dir="ltr" rows="4" [(ngModel)]="form.ip_addresses"
                    [class.invalid]="err('ip_addresses')"
                    placeholder="192.168.1.1/24, 192.168.1.2/24"></textarea>
          @if (err('ip_addresses')) { <span class="field-error">{{ err('ip_addresses') }}</span> }
        </div>

        <label class="check" style="margin-top:16px">
          <input type="checkbox" [(ngModel)]="form.reset_monthly">
          {{ i18n.t('ریست ترافیک در پایان ماه', 'Reset traffic at the end of the month') }}
        </label>
        @if (err('reset_monthly')) { <p class="field-error">{{ err('reset_monthly') }}</p> }
        @if (err('non_field_errors')) {
          <p class="field-error" style="margin-top:14px">{{ err('non_field_errors') }}</p>
        }

        <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:20px;flex-wrap:wrap">
          <button type="button" class="btn" (click)="formOpen.set(false)">{{ i18n.d('cancel') }}</button>
          <button type="button" class="btn btn-primary" [disabled]="saving()" (click)="save()">
            <app-icon name="check" [size]="18" />{{ i18n.d('save') }}
          </button>
        </div>
      </app-modal>

      <app-modal [open]="trafficOpen()" (close)="trafficOpen.set(false)"
                 [title]="i18n.t('اضافه کردن ترافیک', 'Add traffic')">
        @if (trafficTarget(); as s) {
          <p class="muted" style="margin-top:0">
            <span class="mono" dir="ltr">{{ s.server_name }}</span>
            ({{ i18n.t('شناسه سرویس', 'Service code') }}:
            <span class="mono" dir="ltr">{{ s.service_code }}</span>)
          </p>
        }
        <div class="form-grid">
          <div class="field">
            <label>{{ i18n.t('مقدار ترافیک (GiB)', 'Traffic amount (GiB)') }}</label>
            <div style="display:flex;gap:8px">
              <input class="input" type="number" min="0" step="any" dir="ltr" style="flex:1;min-width:0"
                     [(ngModel)]="trafficForm.amount" [class.invalid]="trafficErr('bytes')">
              <span class="badge">{{ i18n.t('GiB', 'GiB') }}</span>
            </div>
            @if (trafficBytes() > 0) {
              <span class="muted">{{ i18n.bytes(trafficBytes()) }}</span>
            }
            @if (trafficErr('bytes')) { <span class="field-error">{{ trafficErr('bytes') }}</span> }
          </div>
          <div class="field">
            <label>{{ i18n.t('توضیح', 'Note') }}</label>
            <input class="input" [(ngModel)]="trafficForm.note" [class.invalid]="trafficErr('note')">
            @if (trafficErr('note')) { <span class="field-error">{{ trafficErr('note') }}</span> }
          </div>
        </div>
        @if (trafficErr('non_field_errors')) {
          <p class="field-error" style="margin-top:14px">{{ trafficErr('non_field_errors') }}</p>
        }
        <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:20px;flex-wrap:wrap">
          <button type="button" class="btn" (click)="trafficOpen.set(false)">{{ i18n.d('cancel') }}</button>
          <button type="button" class="btn btn-primary" [disabled]="trafficSaving()" (click)="saveTraffic()">
            <app-icon name="check" [size]="18" />{{ i18n.d('save') }}
          </button>
        </div>
      </app-modal>

      <app-confirm-delete [open]="deleting() !== null" [expected]="deleting()?.server_name ?? ''"
                          [busy]="deletingBusy()" (close)="deleting.set(null)" (confirm)="confirmDelete()" />
    </div>`,
})
export class ServicesPage {
  i18n = inject(I18n);
  private api = inject(Api);
  private toasts = inject(Toasts);

  readonly pageSize = PAGE_SIZE;
  rows = signal<ServiceItem[]>([]);
  count = signal(0);
  page = signal(1);
  loading = signal(false);
  devices = signal<DeviceOption[]>([]);
  monitors = signal<MonitorOption[]>([]);
  customers = signal<CustomerOption[]>([]);
  formOpen = signal(false);
  saving = signal(false);
  errors = signal<Record<string, string[]>>({});
  trafficOpen = signal(false);
  trafficTarget = signal<ServiceItem | null>(null);
  trafficSaving = signal(false);
  trafficErrors = signal<Record<string, string[]>>({});
  deleting = signal<ServiceItem | null>(null);
  deletingBusy = signal(false);

  search = '';
  status = '';
  deviceFilter: number | null = null;
  monitorFilter: number | null = null;
  ordering = '';

  formId: number | null = null;
  form = {
    service_code: '',
    server_name: '',
    ip_addresses: '',
    interface_type: 'Port-channel',
    interface_name: '',
    bandwidth_mbps: null as number | null,
    monthly_amount: null as number | null,
    traffic_calc: 'both',
    device: null as number | null,
    monitor: null as number | null,
    customer: null as number | null,
    reset_monthly: false,
  };
  trafficForm = { amount: null as number | null, note: '' };

  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.load();
    this.api.get<Paged<DeviceOption>>('devices/', { page_size: 100 }).subscribe({
      next: (res) => this.devices.set(res.results), error: () => undefined,
    });
    this.api.get<Paged<MonitorOption>>('monitors/', { page_size: 100 }).subscribe({
      next: (res) => this.monitors.set(res.results), error: () => undefined,
    });
    this.api.get<Paged<CustomerOption>>('customers/', { page_size: 100 }).subscribe({
      next: (res) => this.customers.set(res.results), error: () => undefined,
    });
  }

  err(field: string): string | undefined { return this.errors()[field]?.[0]; }
  trafficErr(field: string): string | undefined { return this.trafficErrors()[field]?.[0]; }

  load(): void {
    this.loading.set(true);
    this.api.get<Paged<ServiceItem>>('services/', {
      search: this.search.trim(),
      status: this.status,
      device: this.deviceFilter,
      monitor: this.monitorFilter,
      ordering: this.ordering,
      page: this.page(),
      page_size: this.pageSize,
    }).subscribe({
      next: (res) => { this.rows.set(res.results); this.count.set(res.count); this.loading.set(false); },
      error: () => this.loading.set(false),
    });
  }

  onSearchChange(): void {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => { this.page.set(1); this.load(); }, 350);
  }

  onFilterChange(): void { this.page.set(1); this.load(); }

  goPage(p: number): void { this.page.set(p); this.load(); }

  customerLabel(s: ServiceItem): string {
    return s.customer_name
      ?? this.customers().find((c) => c.id === s.customer)?.full_name
      ?? '';
  }

  customerCode(s: ServiceItem): string {
    return s.customer_code
      ?? this.customers().find((c) => c.id === s.customer)?.customer_code
      ?? '';
  }

  deviceLabel(s: ServiceItem): string {
    return s.device_name
      ?? this.devices().find((d) => d.id === s.device)?.name
      ?? '';
  }

  monitorLabel(s: ServiceItem): string {
    return s.monitor_name
      ?? this.monitors().find((m) => m.id === s.monitor)?.device_name
      ?? '';
  }

  pct(s: ServiceItem): number {
    if (!Number.isFinite(s.percent_used)) return 0;
    return Math.min(100, Math.max(0, s.percent_used));
  }

  pctText(s: ServiceItem): string { return this.pct(s).toFixed(1); }

  remainingText(s: ServiceItem): string {
    const text = this.i18n.bytes(s.remaining_bytes);
    return s.remaining_bytes < 0 ? `−${text}` : text;
  }

  statusLabel(status: string): string {
    switch (status) {
      case 'active': return this.i18n.t('فعال', 'Active');
      case 'limited': return this.i18n.t('محدود شده', 'Limited');
      case 'blocked': return this.i18n.t('مسدود شده', 'Blocked');
      case 'inactive': return this.i18n.t('غیرفعال', 'Inactive');
      default: return status;
    }
  }

  statusClass(status: string): string {
    switch (status) {
      case 'active': return 'badge ok';
      case 'limited': return 'badge warn';
      case 'blocked': return 'badge bad';
      default: return 'badge';
    }
  }

  monthlyBytes(): number {
    const amount = this.form.monthly_amount;
    if (amount === null || !Number.isFinite(amount) || amount <= 0) return 0;
    return Math.round(amount * UNIT_BYTES.GiB);
  }

  trafficBytes(): number {
    const amount = this.trafficForm.amount;
    if (amount === null || !Number.isFinite(amount) || amount <= 0) return 0;
    return Math.round(amount * UNIT_BYTES.GiB);
  }

  openAdd(): void {
    this.formId = null;
    this.form = {
      service_code: '',
      server_name: '',
      ip_addresses: '',
      interface_type: 'Port-channel',
      interface_name: '',
      bandwidth_mbps: null,
      monthly_amount: null,
      traffic_calc: 'both',
      device: null,
      monitor: null,
      customer: null,
      reset_monthly: false,
    };
    this.errors.set({});
    this.formOpen.set(true);
  }

  openEdit(s: ServiceItem): void {
    this.formId = s.id;
    this.form = {
      service_code: s.service_code,
      server_name: s.server_name,
      ip_addresses: s.ip_addresses ?? '',
      interface_type: s.interface_type,
      interface_name: s.interface_name,
      bandwidth_mbps: s.bandwidth_mbps,
      monthly_amount: s.monthly_traffic_gb ?? (s.monthly_traffic_bytes
        ? s.monthly_traffic_bytes / UNIT_BYTES.GiB
        : null),
      traffic_calc: s.traffic_calc,
      device: s.device,
      monitor: s.monitor,
      customer: s.customer,
      reset_monthly: s.reset_monthly,
    };
    this.errors.set({});
    this.formOpen.set(true);
  }

  save(): void {
    const local: Record<string, string[]> = {};
    if (!this.form.service_code.trim()) {
      local['service_code'] = [this.i18n.t('شناسه سرویس الزامی است.', 'Service code is required.')];
    }
    if (!ENGLISH_NAME_RE.test(this.form.server_name.trim())) {
      local['server_name'] = [this.i18n.t(
        'نام سرور اختصاصی باید انگلیسی باشد.',
        'Server name must be in English (letters, digits, dot, dash or underscore).',
      )];
    }
    if (!this.form.ip_addresses.trim()) {
      local['ip_addresses'] = [this.i18n.t('آی‌پی‌های سرویس الزامی است.', 'Service IP addresses are required.')];
    }
    if (!INTERFACE_NAME_RE.test(this.form.interface_name.trim())) {
      local['interface_name'] = [this.i18n.t(
        'نام اینترفیس باید عددی با / یا . باشد.',
        'Interface name must be numeric with / or . separators.',
      )];
    }
    if (this.form.bandwidth_mbps === null || !Number.isFinite(this.form.bandwidth_mbps)
        || this.form.bandwidth_mbps <= 0) {
      local['bandwidth_mbps'] = [this.i18n.t('پهنای باند باید عددی بزرگ‌تر از صفر باشد.', 'Bandwidth must be a number greater than zero.')];
    }
    if (this.monthlyBytes() <= 0) {
      local['monthly_traffic_bytes'] = [this.i18n.t('کل ترافیک ماهیانه باید بزرگ‌تر از صفر باشد.', 'Total monthly traffic must be greater than zero.')];
    }
    if (this.form.device === null) {
      local['device'] = [this.i18n.t('دستگاه را انتخاب کنید.', 'Choose a device.')];
    }
    if (this.form.monitor === null) {
      local['monitor'] = [this.i18n.t('سرور پایشگر ترافیک را انتخاب کنید.', 'Choose a traffic monitor server.')];
    }
    if (Object.keys(local).length) { this.errors.set(local); return; }

    const payload = {
      service_code: this.form.service_code.trim(),
      server_name: this.form.server_name.trim(),
      ip_addresses: this.form.ip_addresses.trim(),
      interface_type: this.form.interface_type,
      interface_name: this.form.interface_name.trim(),
      bandwidth_mbps: Math.round(this.form.bandwidth_mbps as number),
      monthly_traffic_bytes: this.monthlyBytes(),
      monthly_traffic_gb: this.form.monthly_amount,
      traffic_calc: this.form.traffic_calc,
      device: this.form.device,
      monitor: this.form.monitor,
      customer: this.form.customer,
      reset_monthly: this.form.reset_monthly,
    };
    const isCreate = this.formId === null;
    this.saving.set(true);
    this.errors.set({});
    const req = isCreate
      ? this.api.post<ServiceItem>('services/', payload)
      : this.api.patch<ServiceItem>(`services/${this.formId}/`, payload);
    req.subscribe({
      next: (res) => {
        this.saving.set(false);
        this.formOpen.set(false);
        if (isCreate) this.toastInitialExecution(res);
        else this.toasts.ok(this.i18n.t('سرویس ویرایش شد.', 'Service updated.'));
        this.load();
      },
      error: (e: unknown) => {
        this.saving.set(false);
        this.errors.set((e as ApiError).fields ?? {});
      },
    });
  }

  private toastInitialExecution(res: ServiceItem): void {
    const exec = res.initial_execution;
    if (!exec) {
      this.toasts.ok(this.i18n.t('سرویس افزوده شد.', 'Service added.'));
      return;
    }
    const failed = exec.ok === false
      || (exec.status !== undefined && ['failed', 'error'].includes(exec.status.toLowerCase()));
    if (failed) {
      const detail = exec.error?.trim();
      this.toasts.err(detail
        ? `${this.i18n.t('راه‌اندازی اولیه ناموفق بود؛ سرویس ساخته نشد:', 'Initial operation failed; the service was not created:')} ${detail}`
        : this.i18n.t('راه‌اندازی اولیه ناموفق بود؛ سرویس ساخته نشد.', 'Initial operation failed; the service was not created.'));
    } else {
      this.toasts.ok(this.i18n.t(
        'سرویس افزوده شد و عملیات ایجاد اولیه اجرا شد.',
        'Service added and the initial operation was executed.',
      ));
    }
  }

  openAddTraffic(s: ServiceItem): void {
    this.trafficTarget.set(s);
    this.trafficForm = { amount: null, note: '' };
    this.trafficErrors.set({});
    this.trafficOpen.set(true);
  }

  saveTraffic(): void {
    const target = this.trafficTarget();
    if (!target) return;
    if (this.trafficBytes() <= 0) {
      this.trafficErrors.set({
        bytes: [this.i18n.t('مقدار ترافیک باید بزرگ‌تر از صفر باشد.', 'Traffic amount must be greater than zero.')],
      });
      return;
    }
    this.trafficSaving.set(true);
    this.trafficErrors.set({});
    this.api.post(`services/${target.id}/add-traffic/`, {
      bytes: this.trafficBytes(),
      gb: this.trafficForm.amount,
      note: this.trafficForm.note.trim(),
    }).subscribe({
      next: () => {
        this.trafficSaving.set(false);
        this.trafficOpen.set(false);
        this.toasts.ok(this.i18n.t('ترافیک به سرویس اضافه شد.', 'Traffic added to the service.'));
        this.load();
      },
      error: (e: unknown) => {
        this.trafficSaving.set(false);
        this.trafficErrors.set((e as ApiError).fields ?? {});
      },
    });
  }

  confirmDelete(): void {
    const target = this.deleting();
    if (!target) return;
    this.deletingBusy.set(true);
    this.api.delete(`services/${target.id}/`, { confirm_server_name: target.server_name }).subscribe({
      next: () => {
        this.deletingBusy.set(false);
        this.deleting.set(null);
        this.toasts.ok(this.i18n.t('سرویس حذف شد.', 'Service deleted.'));
        if (this.rows().length === 1 && this.page() > 1) this.page.update((p) => p - 1);
        this.load();
      },
      error: () => this.deletingBusy.set(false),
    });
  }
}

/** کنترل سرویس‌ها — report downloads (Excel / text / PDF fa / PDF en) + preview. */
@Component({
  selector: 'app-service-control-page',
  standalone: true,
  imports: [FormsModule, Icon, Pager, DatePicker ],
  template: `
    <div class="page">
      <div class="page-head">
        <span class="head-icon"><app-icon name="service-control" [size]="26" /></span>
        <h1>{{ i18n.d('serviceControl') }}</h1>
      </div>

      <section class="card" style="margin-bottom:16px">
        <div class="toolbar">
          <input class="input" type="search" [(ngModel)]="search" (ngModelChange)="onSearchChange()"
                 [placeholder]="i18n.t('جستجو بر اساس شناسه سرویس، نام سرور، آی‌پی یا مشتری…', 'Search by service code, server name, IP or customer…')"
                 [attr.aria-label]="i18n.d('search')">
          <div class="field" style="flex:0 1 200px">
            <label>{{ i18n.t('از تاریخ', 'From date') }}</label>
            <app-date-picker [value]="dateFrom" (valueChange)="dateFrom = $event"></app-date-picker>
          </div>
          <div class="field" style="flex:0 1 200px">
            <label>{{ i18n.t('تا تاریخ', 'To date') }}</label>
            <app-date-picker [value]="dateTo" (valueChange)="dateTo = $event"></app-date-picker>
          </div>
          <label class="check">
            <input type="checkbox" [(ngModel)]="activeOnly" (ngModelChange)="onActiveChange()">
            {{ i18n.t('فقط سرویس‌های فعال', 'Active services only') }}
          </label>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <button type="button" class="btn btn-primary" (click)="download('xlsx', i18n.lang() === 'fa' ? 'fa' : 'en')">
            <app-icon name="excel" [size]="18" />{{ i18n.t('گزارش اکسل', 'Excel report') }}
          </button>
          <button type="button" class="btn" (click)="download('txt', i18n.lang() === 'fa' ? 'fa' : 'en')">
            <app-icon name="txt" [size]="18" />{{ i18n.t('فایل تکست', 'Text file') }}
          </button>
          <button type="button" class="btn" (click)="download('pdf', 'fa')">
            <app-icon name="pdf" [size]="18" />{{ i18n.t('PDF فارسی', 'Persian PDF') }}
          </button>
          <button type="button" class="btn" (click)="download('pdf', 'en')">
            <app-icon name="pdf" [size]="18" />{{ i18n.t('PDF انگلیسی', 'English PDF') }}
          </button>
        </div>
      </section>

      <section class="card">
        <div class="table-wrap">
          <table class="tbl">
            <thead>
              <tr>
                <th>{{ i18n.t('شناسه سرویس', 'Service code') }}</th>
                <th>{{ i18n.t('نام سرور اختصاصی', 'Server name') }}</th>
                <th>{{ i18n.t('مشتری', 'Customer') }}</th>
                <th>{{ i18n.t('اینترفیس', 'Interface') }}</th>
                <th>{{ i18n.t('پهنای باند', 'Bandwidth') }}</th>
                <th>{{ i18n.t('ترافیک ماهیانه', 'Monthly traffic') }}</th>
                <th>{{ i18n.t('مصرف‌شده / باقی‌مانده', 'Used / remaining') }}</th>
                <th>{{ i18n.t('وضعیت', 'Status') }}</th>
              </tr>
            </thead>
            <tbody>
              @for (s of rows(); track s.id) {
                <tr>
                  <td class="mono" dir="ltr">{{ s.service_code }}</td>
                  <td class="mono" dir="ltr">{{ s.server_name }}</td>
                  <td>{{ s.customer_name || s.customer_code || '—' }}</td>
                  <td class="mono" dir="ltr" style="white-space:nowrap">{{ s.interface_type }}{{ s.interface_name }}</td>
                  <td class="mono" dir="ltr">{{ i18n.num(s.bandwidth_mbps) }}m</td>
                  <td><bdi dir="ltr">{{ i18n.bytes(s.monthly_traffic_bytes) }}</bdi></td>
                  <td style="min-width:170px">
                    <div><bdi dir="ltr">{{ i18n.bytes(s.used_bytes) }} / {{ remainingText(s) }}</bdi></div>
                    <div class="usage-bar" role="progressbar" [attr.aria-valuenow]="pct(s)" aria-valuemin="0" aria-valuemax="100">
                      <span class="usage-fill" [class.warn]="pct(s) >= 70 && pct(s) < 90" [class.full]="pct(s) >= 90"
                            [style.width.%]="pct(s)"></span>
                    </div>
                    <span class="usage-pct">{{ i18n.num(pct(s).toFixed(1)) }}{{ i18n.t('٪', '%') }}</span>
                  </td>
                  <td><span class="badge" [class]="statusClass(s.status)">{{ statusLabel(s.status) }}</span></td>
                </tr>
              }
            </tbody>
          </table>
          @if (loading() && !rows().length) {
            <div class="empty">{{ i18n.d('loading') }}</div>
          } @else if (!rows().length) {
            <div class="empty">{{ i18n.d('noData') }}</div>
          }
        </div>
        <app-pager [page]="page()" [count]="count()" [pageSize]="pageSize" (pageChange)="goPage($event)" />
      </section>
    </div>`,
})
export class ServiceControlPage {
  i18n = inject(I18n);
  private api = inject(Api);

  readonly pageSize = PAGE_SIZE;
  rows = signal<ServiceItem[]>([]);
  count = signal(0);
  page = signal(1);
  loading = signal(false);

  search = '';
  dateFrom = '';
  dateTo = '';
  activeOnly = false;

  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() { this.loadPreview(); }

  loadPreview(): void {
    this.loading.set(true);
    this.api.get<Paged<ServiceItem>>('services/', {
      search: this.search.trim(),
      status: this.activeOnly ? 'active' : undefined,
      page: this.page(),
      page_size: this.pageSize,
    }).subscribe({
      next: (res) => { this.rows.set(res.results); this.count.set(res.count); this.loading.set(false); },
      error: () => this.loading.set(false),
    });
  }

  onSearchChange(): void {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => { this.page.set(1); this.loadPreview(); }, 350);
  }

  onActiveChange(): void { this.page.set(1); this.loadPreview(); }

  goPage(p: number): void { this.page.set(p); this.loadPreview(); }

  pct(s: ServiceItem): number {
    if (!Number.isFinite(s.percent_used)) return 0;
    return Math.min(100, Math.max(0, s.percent_used));
  }

  remainingText(s: ServiceItem): string {
    const text = this.i18n.bytes(s.remaining_bytes);
    return s.remaining_bytes < 0 ? `−${text}` : text;
  }

  statusLabel(status: string): string {
    switch (status) {
      case 'active': return this.i18n.t('فعال', 'Active');
      case 'limited': return this.i18n.t('محدود شده', 'Limited');
      case 'blocked': return this.i18n.t('مسدود شده', 'Blocked');
      case 'inactive': return this.i18n.t('غیرفعال', 'Inactive');
      default: return status;
    }
  }

  statusClass(status: string): string {
    switch (status) {
      case 'active': return 'badge ok';
      case 'limited': return 'badge warn';
      case 'blocked': return 'badge bad';
      default: return 'badge';
    }
  }

  download(format: 'xlsx' | 'txt' | 'pdf', lang: 'fa' | 'en'): void {
    const filename = format === 'pdf'
      ? `services-report-${lang}.pdf`
      : `services-report.${format}`;
    this.api.download('reports/services/', {
      format,
      lang,
      active_only: this.activeOnly ? true : undefined,
      date_from: this.dateFrom,
      date_to: this.dateTo,
      search: this.search.trim(),
    }, filename);
  }
}

/** ترافیک سرویس — pick a service, see the traffic chart. */
@Component({
  selector: 'app-service-traffic-page',
  standalone: true,
  imports: [FormsModule, Icon, ChartCard],
  template: `
    <div class="page">
      <div class="page-head">
        <span class="head-icon"><app-icon name="service-traffic" [size]="26" /></span>
        <h1>{{ i18n.d('serviceTraffic') }}</h1>
      </div>

      <section class="card" style="margin-bottom:16px">
        <div class="field" style="max-width:420px">
          <label>{{ i18n.t('انتخاب سرویس', 'Select service') }}</label>
          <select class="input" [ngModel]="selectedId()" (ngModelChange)="onSelect($event)">
            <option [ngValue]="null">{{ i18n.t('سرویس را انتخاب کنید', 'Choose a service') }}</option>
            @for (s of services(); track s.id) {
              <option [ngValue]="s.id">{{ s.server_name }} ({{ s.service_code }})</option>
            }
          </select>
        </div>
      </section>

      @if (selected(); as s) {
        <app-chart-card [title]="chartTitle(s)" icon="service-traffic"
                        [labels]="labels()" [series]="series()"
                        [kind]="kind()" [range]="range()"
                        (kindChange)="kind.set($event)" (rangeChange)="onRange($event)" />
        @if (chartLoading() && !labels().length) {
          <div class="empty">{{ i18n.d('loading') }}</div>
        } @else if (!labels().length) {
          <div class="empty">{{ i18n.d('noData') }}</div>
        }
      } @else {
        <section class="card">
          <div class="empty">{{ i18n.t('برای مشاهده نمودار ترافیک، یک سرویس انتخاب کنید.', 'Select a service to view the traffic chart.') }}</div>
        </section>
      }
    </div>`,
})
export class ServiceTrafficPage {
  i18n = inject(I18n);
  private api = inject(Api);

  services = signal<ServiceItem[]>([]);
  selected = signal<ServiceItem | null>(null);
  labels = signal<string[]>([]);
  series = signal<{ name: string; data: number[] }[]>([]);
  kind = signal<ChartKind>('area');
  range = signal('30d');
  chartLoading = signal(false);

  selectedId = signal<number | null>(null);

  constructor() {
    this.api.get<Paged<ServiceItem>>('services/', { page_size: 100 }).subscribe({
      next: (res) => {
        this.services.set(res.results);
        const first = res.results[0];
        if (first) {
          this.selectedId.set(first.id);
          this.selected.set(first);
          this.loadChart();
        }
      },
      error: () => undefined,
    });
  }

  chartTitle(s: ServiceItem): string {
    return `${this.i18n.t('ترافیک سرویس', 'Service traffic')} — ${s.server_name}`;
  }

  onSelect(id: number | null): void {
    this.selectedId.set(id);
    this.selected.set(this.services().find((s) => s.id === id) ?? null);
    this.labels.set([]);
    this.series.set([]);
    if (id !== null) this.loadChart();
  }

  onRange(range: string): void {
    this.range.set(range);
    this.loadChart();
  }

  loadChart(): void {
    const id = this.selectedId();
    if (id === null) return;
    this.chartLoading.set(true);
    this.api.get<ChartData>('stats/charts/', { kind: 'total', service: id, range: this.range() }).subscribe({
      next: (res) => {
        this.labels.set(res.labels ?? []);
        this.series.set(res.series ?? []);
        this.chartLoading.set(false);
      },
      error: () => { this.labels.set([]); this.series.set([]); this.chartLoading.set(false); },
    });
  }
}
