import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, ApiError, Paged, Toasts } from '../core/api';
import { autoRefresh } from '../core/auto-refresh';
import { I18n } from '../core/i18n';
import { isEnglishName } from '../core/shell-validation';
import { Icon } from '../shared/icon';
import { DatePicker } from '../shared/date-picker';
import { CodeEditor } from '../shared/code-editor';
import { ChartCard, ChartKind, ConfirmDelete, Modal, Pager } from '../shared/ui';

interface Monitor {
  id: number; device_name: string; nfsen_ip: string; nfsen_domain: string;
  has_api_key: boolean; collect_interval_minutes: number;
  last_test_ok: boolean | null; last_test_at: string | null; last_collected_at: string | null;
  collect_degraded?: boolean; degraded_since?: string | null; degraded_reason?: string;
  last_gap_started_at?: string | null; last_gap_ended_at?: string | null;
  disk_used_percent?: number | null; disk_critical?: boolean;
}
interface MonitorTestResult {
  ok: boolean; output?: string | null; error?: string | null; detail?: string | null;
}
interface CollectResult {
  ok: boolean; detail?: string | null; services?: number; updated?: number;
  last_collected_at?: string | null; error?: string | null; degraded?: boolean;
}
interface Purchase {
  id: number; service: number | string | null; service_code: string | null;
  server_name: string | null; customer: number | string | null; bytes: number;
  added_by: string | null; source: string; created_at: string; applied_at: string | null;
}
interface StatCardData { name: string | null; bytes: number | null }
interface StatsCards {
  top_consumer: StatCardData | null; lowest_consumer: StatCardData | null;
  top_daily: StatCardData | null; lowest_daily: StatCardData | null;
  top_buyer: StatCardData | null;
}
interface ChartData { labels: string[]; series: { name: string; data: number[] }[] }
interface ChartState { data: ChartData; range: string; kind: ChartKind }
interface MonitorChart { monitor: Monitor; data: ChartData; range: string; kind: ChartKind }
interface TrafficAlert {
  id: number; percent: number; action: 'limit' | 'block' | 'none';
  device_operation: boolean; email_template: number | null;
  send_email: boolean; send_sms: boolean; enabled: boolean;
}
interface EmailTemplate { id: number; name: string; subject: string; body_html: string }

const EMPTY_CHART: ChartData = { labels: [], series: [] };

/* ------------------------------------------------------------------ */
/* Traffic monitors (NfSen servers)                                    */
/* ------------------------------------------------------------------ */
@Component({
  selector: 'app-monitors-page',
  standalone: true,
  imports: [FormsModule, Icon, Modal, ConfirmDelete, Pager],
  template: `
  <div class="page">
    <div class="page-head">
      <span class="head-icon"><app-icon name="monitor" [size]="26" /></span>
      <h1>{{ i18n.d('monitors') }}</h1>
      <span class="spacer"></span>
      <button type="button" class="btn btn-primary" (click)="openAdd()">
        <app-icon name="plus" [size]="18" />{{ i18n.t('افزودن پایشگر', 'Add monitor') }}
      </button>
    </div>

    <div class="toolbar">
      <input class="input" [(ngModel)]="search" (ngModelChange)="onFilterChange()"
             [placeholder]="i18n.t('جستجو: نام دستگاه، آی‌پی، دامنه…', 'Search: device name, IP, domain…')"
             [attr.aria-label]="i18n.d('search')">
      <select class="input" [(ngModel)]="testFilter" (ngModelChange)="onFilterChange(true)"
              [attr.aria-label]="i18n.t('وضعیت آخرین تست', 'Last test status')">
        <option value="">{{ i18n.t('همه وضعیت‌های تست', 'All test statuses') }}</option>
        <option value="true">{{ i18n.t('تست موفق', 'Test succeeded') }}</option>
        <option value="false">{{ i18n.t('تست ناموفق', 'Test failed') }}</option>
      </select>
      <select class="input" [(ngModel)]="ordering" (ngModelChange)="onFilterChange(true)"
              [attr.aria-label]="i18n.t('مرتب‌سازی', 'Ordering')">
        <option value="device_name">{{ i18n.t('نام دستگاه (صعودی)', 'Device name (ascending)') }}</option>
        <option value="-device_name">{{ i18n.t('نام دستگاه (نزولی)', 'Device name (descending)') }}</option>
        <option value="nfsen_ip">{{ i18n.t('آی‌پی', 'IP') }}</option>
        <option value="collect_interval_minutes">{{ i18n.t('زمان جمع‌آوری', 'Collect interval') }}</option>
        <option value="-last_collected_at">{{ i18n.t('آخرین جمع‌آوری', 'Last collected') }}</option>
      </select>
      <button type="button" class="btn icon-btn" (click)="load()" [attr.aria-label]="i18n.t('بازنشانی', 'Refresh')">
        <app-icon name="refresh" [size]="19" />
      </button>
    </div>

    <div class="table-wrap">
      <table class="tbl">
        <thead><tr>
          <th>{{ i18n.t('نام دستگاه در سرور NfSen', 'Device name on NfSen server') }}</th>
          <th>{{ i18n.t('آی‌پی سرور NfSen', 'NfSen server IP') }}</th>
          <th>{{ i18n.t('دامنه سرور NfSen', 'NfSen server domain') }}</th>
          <th>{{ i18n.t('زمان جمع‌آوری (دقیقه)', 'Collect interval (minutes)') }}</th>
          <th>{{ i18n.t('آخرین تست', 'Last test') }}</th>
          <th>{{ i18n.t('آخرین جمع‌آوری', 'Last collected') }}</th>
          <th>{{ i18n.d('operations') }}</th>
        </tr></thead>
        <tbody>
          @for (m of monitors(); track m.id) {
            <tr>
              <td><strong>{{ m.device_name }}</strong>
                @if (m.collect_degraded) {
                  <div style="margin-top:6px"><span class="badge bad">{{ i18n.t('اختلال در جمع‌آوری', 'Collection degraded') }}</span></div>
                  <div class="muted" style="margin-top:4px;font-size:12px">
                    {{ i18n.t('شروع اختلال:', 'Outage started:') }} {{ i18n.date(m.degraded_since) }}
                    @if (m.disk_critical) {
                      · {{ i18n.t('دیسک:', 'Disk:') }} {{ diskText(m) }}
                    }
                  </div>
                  @if (m.degraded_reason) {
                    <div class="field-error" style="margin-top:2px;font-size:12px">{{ m.degraded_reason }}</div>
                  }
                } @else if (m.last_gap_ended_at) {
                  <div class="muted" style="margin-top:4px;font-size:12px">
                    {{ i18n.t('آخرین اختلال:', 'Last outage:') }}
                    {{ i18n.date(m.last_gap_started_at) }} {{ i18n.t('تا', 'to') }} {{ i18n.date(m.last_gap_ended_at) }}
                  </div>
                }
              </td>
              <td class="mono">{{ m.nfsen_ip }}</td>
              <td class="mono">{{ m.nfsen_domain || '—' }}</td>
              <td>{{ i18n.num(m.collect_interval_minutes) }}</td>
              <td>
                @if (m.last_test_ok === true) { <span class="badge ok">{{ i18n.t('موفق', 'Succeeded') }}</span> }
                @else if (m.last_test_ok === false) { <span class="badge bad">{{ i18n.t('ناموفق', 'Failed') }}</span> }
                @else { <span class="badge warn">{{ i18n.t('تست نشده', 'Not tested') }}</span> }
              </td>
              <td>{{ i18n.date(m.last_collected_at) }}</td>
              <td><div class="ops">
                <button type="button" class="btn btn-sm" (click)="testConfirm.set(m)">
                  <app-icon name="test" [size]="16" />{{ i18n.t('تست اتصال', 'Test connection') }}
                </button>
                <button type="button" class="btn btn-sm" [disabled]="collectBusyId() === m.id"
                        (click)="runCollect(m)">
                  <app-icon name="download" [size]="16" />{{ collectBusyId() === m.id
                    ? i18n.t('در حال جمع‌آوری…', 'Collecting…')
                    : i18n.t('جمع‌آوری اجباری', 'Force collect') }}
                </button>
                <button type="button" class="btn btn-sm" (click)="openEdit(m)">
                  <app-icon name="edit" [size]="16" />{{ i18n.d('edit') }}
                </button>
                <button type="button" class="btn btn-sm btn-danger" (click)="deleteTarget.set(m)">
                  <app-icon name="trash" [size]="16" />{{ i18n.d('remove') }}
                </button>
              </div></td>
            </tr>
          } @empty {
            <tr><td colspan="7"><div class="empty">{{ loading() ? i18n.d('loading') : i18n.d('noData') }}</div></td></tr>
          }
        </tbody>
      </table>
      <app-pager [page]="page()" [count]="count()" [pageSize]="20" (pageChange)="goPage($event)" />
    </div>
  </div>

  <app-modal [open]="formOpen()" [title]="editing() ? i18n.t('ویرایش پایشگر', 'Edit monitor') : i18n.t('افزودن پایشگر', 'Add monitor')"
             (close)="formOpen.set(false)">
    <div class="form-grid">
      <div class="field">
        <label>{{ i18n.t('نام دستگاه در سرور NfSen', 'Device name on NfSen server') }}</label>
        <input class="input" [(ngModel)]="form.device_name" [class.invalid]="!!fe('device_name')" autocomplete="off">
        @if (fe('device_name')) { <span class="field-error">{{ fe('device_name') }}</span> }
      </div>
      <div class="field">
        <label>{{ i18n.t('آی‌پی سرور NfSen', 'NfSen server IP') }}</label>
        <input class="input mono" dir="ltr" [(ngModel)]="form.nfsen_ip" [class.invalid]="!!fe('nfsen_ip')" autocomplete="off" placeholder="192.168.1.10">
        @if (fe('nfsen_ip')) { <span class="field-error">{{ fe('nfsen_ip') }}</span> }
      </div>
      <div class="field">
        <label>{{ i18n.t('دامنه سرور NfSen', 'NfSen server domain') }}</label>
        <input class="input mono" dir="ltr" [(ngModel)]="form.nfsen_domain" [class.invalid]="!!fe('nfsen_domain')" autocomplete="off" placeholder="nfsen.example.com">
        @if (fe('nfsen_domain')) { <span class="field-error">{{ fe('nfsen_domain') }}</span> }
      </div>
      <div class="field">
        <label>{{ i18n.t('کلید وب‌سرویس NfSen', 'NfSen web service key') }}</label>
        <input class="input mono" dir="ltr" type="password" [(ngModel)]="form.api_key" [class.invalid]="!!fe('api_key')"
               autocomplete="new-password"
               [placeholder]="editing()?.has_api_key ? i18n.t('برای نگه‌داشتن کلید فعلی خالی بگذارید', 'Leave blank to keep current key') : ''">
        @if (fe('api_key')) { <span class="field-error">{{ fe('api_key') }}</span> }
      </div>
      <div class="field">
        <label>{{ i18n.t('زمان جمع‌آوری اطلاعات (دقیقه)', 'Collect interval (minutes)') }}</label>
        <input class="input mono" dir="ltr" type="number" min="1" [(ngModel)]="form.collect_interval_minutes"
               [class.invalid]="!!fe('collect_interval_minutes')">
        @if (fe('collect_interval_minutes')) { <span class="field-error">{{ fe('collect_interval_minutes') }}</span> }
      </div>
    </div>
    <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:20px;flex-wrap:wrap">
      <button type="button" class="btn" (click)="formOpen.set(false)">{{ i18n.d('cancel') }}</button>
      <button type="button" class="btn btn-primary" [disabled]="saving() || !formValid()" (click)="save()">
        <app-icon name="check" [size]="18" />{{ i18n.d('save') }}
      </button>
    </div>
  </app-modal>

  <app-modal [open]="!!testConfirm()" [title]="i18n.t('تست اتصال', 'Test connection')" (close)="testConfirm.set(null)">
    <p>{{ i18n.t('اتصال به سرور NfSen زیر تست شود؟', 'Test the connection to this NfSen server?') }}</p>
    <p><strong>{{ testConfirm()?.device_name }}</strong> <span class="mono muted">{{ testConfirm()?.nfsen_domain || testConfirm()?.nfsen_ip }}</span></p>
    <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:20px;flex-wrap:wrap">
      <button type="button" class="btn" (click)="testConfirm.set(null)">{{ i18n.d('cancel') }}</button>
      <button type="button" class="btn btn-primary" (click)="runTest()">
        <app-icon name="test" [size]="18" />{{ i18n.d('confirm') }}
      </button>
    </div>
  </app-modal>

  <app-modal [open]="testOpen()" [title]="i18n.t('نتیجه تست اتصال', 'Connection test result')" [wide]="true" (close)="testOpen.set(false)">
    @if (testBusy()) {
      <div class="empty">{{ i18n.t('در حال تست اتصال…', 'Testing connection…') }}</div>
    } @else if (testResult(); as r) {
      <p><span class="badge" [class.ok]="r.ok" [class.bad]="!r.ok">
        {{ r.ok ? i18n.t('اتصال موفق', 'Connection succeeded') : i18n.t('اتصال ناموفق', 'Connection failed') }}
      </span></p>
      @if (r.error || r.detail) { <p class="field-error">{{ r.error || r.detail }}</p> }
      @if (r.output) { <div class="terminal">{{ r.output }}</div> }
    }
    <div style="display:flex;justify-content:flex-end;margin-top:20px">
      <button type="button" class="btn" (click)="testOpen.set(false)">{{ i18n.d('close') }}</button>
    </div>
  </app-modal>

  <app-modal [open]="collectOpen()" [title]="i18n.t('نتیجه جمع‌آوری اجباری', 'Force collection result')"
             [wide]="true" (close)="collectOpen.set(false)">
    @if (collectBusyId() !== null) {
      <div class="empty">{{ i18n.t('در حال جمع‌آوری از سرور…', 'Collecting from server…') }}</div>
    } @else if (collectResult(); as r) {
      <p><span class="badge" [class.ok]="r.ok" [class.bad]="!r.ok">
        {{ r.ok ? i18n.t('جمع‌آوری انجام شد', 'Collection completed') : i18n.t('جمع‌آوری ناموفق', 'Collection failed') }}
      </span></p>
      @if (r.ok) {
        <p>{{ i18n.t('سرویس‌های به‌روزشده:', 'Updated services:') }}
          <strong>{{ i18n.num(r.updated ?? 0) }}</strong>
          {{ i18n.t('از', 'of') }} <strong>{{ i18n.num(r.services ?? 0) }}</strong></p>
        <p>{{ i18n.t('آخرین جمع‌آوری:', 'Last collected:') }} {{ i18n.date(r.last_collected_at) }}</p>
        @if (r.degraded) {
          <p><span class="badge bad">{{ i18n.t('اختلال در جمع‌آوری', 'Collection degraded') }}</span></p>
        }
      }
      @if (r.error || r.detail) { <p class="field-error">{{ r.error || r.detail }}</p> }
    }
    <div style="display:flex;justify-content:flex-end;margin-top:20px">
      <button type="button" class="btn" (click)="collectOpen.set(false)">{{ i18n.d('close') }}</button>
    </div>
  </app-modal>

  <app-confirm-delete [open]="!!deleteTarget()" [expected]="deleteTarget()?.device_name ?? ''" [busy]="deleteBusy()"
                      (close)="deleteTarget.set(null)" (confirm)="confirmDelete()" />
  `,
})
export class MonitorsPage {
  i18n = inject(I18n);
  private api = inject(Api);
  private toasts = inject(Toasts);

  monitors = signal<Monitor[]>([]);
  count = signal(0);
  page = signal(1);
  loading = signal(false);
  search = '';
  testFilter = '';
  ordering = 'device_name';
  private filterTimer: ReturnType<typeof setTimeout> | null = null;

  formOpen = signal(false);
  editing = signal<Monitor | null>(null);
  form = { device_name: '', nfsen_ip: '', nfsen_domain: '', api_key: '', collect_interval_minutes: 5 };
  formErrors = signal<Record<string, string[]>>({});
  saving = signal(false);

  testConfirm = signal<Monitor | null>(null);
  testOpen = signal(false);
  testBusy = signal(false);
  testResult = signal<MonitorTestResult | null>(null);
  collectBusyId = signal<number | null>(null);
  collectOpen = signal(false);
  collectResult = signal<CollectResult | null>(null);

  deleteTarget = signal<Monitor | null>(null);
  deleteBusy = signal(false);

  private fieldLabels: Record<string, { fa: string; en: string }> = {
    device_name: { fa: 'نام دستگاه در سرور NfSen', en: 'Device name on NfSen server' },
    nfsen_ip: { fa: 'آی‌پی سرور NfSen', en: 'NfSen server IP' },
    nfsen_domain: { fa: 'دامنه سرور NfSen', en: 'NfSen server domain' },
    api_key: { fa: 'کلید وب‌سرویس NfSen', en: 'NfSen web service key' },
    collect_interval_minutes: { fa: 'زمان جمع‌آوری اطلاعات', en: 'Collect interval' },
  };

  constructor() { this.load(); }

  fe(field: string): string { return this.formErrors()[field]?.[0] ?? ''; }
  diskText(m: Monitor): string {
    if (m.disk_used_percent === null || m.disk_used_percent === undefined) return '—';
    return this.i18n.lang() === 'fa'
      ? `${this.i18n.num(m.disk_used_percent)}٪`
      : `${m.disk_used_percent}%`;
  }
  formValid(): boolean {
    return !!this.form.device_name.trim()
      && (!!this.form.nfsen_ip.trim() || !!this.form.nfsen_domain.trim())
      && this.form.collect_interval_minutes >= 1
      && (!!this.editing() || !!this.form.api_key.trim());
  }

  load(): void {
    this.loading.set(true);
    this.api.get<Paged<Monitor>>('monitors/', {
      search: this.search, last_test_ok: this.testFilter,
      page: this.page(), page_size: 20, ordering: this.ordering,
    }).subscribe({
      next: (res) => { this.monitors.set(res.results); this.count.set(res.count); this.loading.set(false); },
      error: () => { this.monitors.set([]); this.count.set(0); this.loading.set(false); },
    });
  }
  onFilterChange(immediate = false): void {
    this.page.set(1);
    if (this.filterTimer) clearTimeout(this.filterTimer);
    if (immediate) { this.load(); return; }
    this.filterTimer = setTimeout(() => this.load(), 350);
  }
  goPage(p: number): void { this.page.set(p); this.load(); }

  openAdd(): void {
    this.editing.set(null);
    this.form = { device_name: '', nfsen_ip: '', nfsen_domain: '', api_key: '', collect_interval_minutes: 5 };
    this.formErrors.set({});
    this.formOpen.set(true);
  }
  openEdit(m: Monitor): void {
    this.editing.set(m);
    this.form = {
      device_name: m.device_name, nfsen_ip: m.nfsen_ip, nfsen_domain: m.nfsen_domain ?? '',
      api_key: '', collect_interval_minutes: m.collect_interval_minutes,
    };
    this.formErrors.set({});
    this.formOpen.set(true);
  }
  save(): void {
    const editing = this.editing();
    const payload: Record<string, string | number> = {
      device_name: this.form.device_name.trim(),
      nfsen_ip: this.form.nfsen_ip.trim(),
      nfsen_domain: this.form.nfsen_domain.trim(),
      collect_interval_minutes: this.form.collect_interval_minutes,
    };
    if (this.form.api_key.trim()) payload['api_key'] = this.form.api_key.trim();
    this.saving.set(true);
    this.formErrors.set({});
    const fail = (err: ApiError): void => {
      // Stay in the popup; mark the offending field(s) red and name the bad field.
      this.saving.set(false);
      this.formErrors.set(err.fields ?? {});
      const badField = Object.keys(err.fields ?? {})[0];
      const label = badField ? this.fieldLabels[badField] : undefined;
      if (label) {
        this.toasts.err(this.i18n.t(
          `ورودی «${label.fa}» اشتباه است.`,
          `The "${label.en}" field is invalid.`,
        ));
      }
    };
    if (editing) {
      this.api.put<Monitor>(`monitors/${editing.id}/`, payload).subscribe({
        next: () => {
          this.saving.set(false); this.formOpen.set(false);
          this.toasts.ok(this.i18n.t('پایشگر ذخیره شد و تست اتصال موفق بود.', 'Monitor saved and the connection test succeeded.'));
          this.load();
        },
        error: fail,
      });
    } else {
      this.api.post<Monitor>('monitors/', payload).subscribe({
        next: () => {
          this.saving.set(false); this.formOpen.set(false);
          this.toasts.ok(this.i18n.t('پایشگر افزوده شد و تست اتصال موفق بود.', 'Monitor added and the connection test succeeded.'));
          this.load();
        },
        error: fail,
      });
    }
  }

  runTest(): void {
    const m = this.testConfirm();
    if (!m) return;
    this.testConfirm.set(null);
    this.testResult.set(null);
    this.testBusy.set(true);
    this.testOpen.set(true);
    this.api.post<MonitorTestResult>(`monitors/${m.id}/test-connection/`, {}).subscribe({
      next: (res) => { this.testResult.set(res); this.testBusy.set(false); this.load(); },
      error: (err: ApiError) => {
        this.testResult.set({ ok: false, error: err.detail });
        this.testBusy.set(false);
        this.load();
      },
    });
  }

  runCollect(m: Monitor): void {
    if (this.collectBusyId() !== null) return;
    this.collectResult.set(null);
    this.collectBusyId.set(m.id);
    this.collectOpen.set(true);
    this.api.post<CollectResult>(`monitors/${m.id}/collect/`, {}, false).subscribe({
      next: (res) => {
        this.collectResult.set(res);
        this.collectBusyId.set(null);
        this.toasts.ok(this.i18n.t('جمع‌آوری اجباری انجام شد.', 'Force collection completed.'));
        this.load();
      },
      error: (err: ApiError) => {
        this.collectResult.set({ ok: false, error: err.diagnostic || err.detail });
        this.collectBusyId.set(null);
        this.load();
      },
    });
  }

  confirmDelete(): void {
    const m = this.deleteTarget();
    if (!m) return;
    this.deleteBusy.set(true);
    this.api.delete(`monitors/${m.id}/`, { confirm_name: m.device_name }).subscribe({
      next: () => {
        this.deleteBusy.set(false); this.deleteTarget.set(null);
        this.toasts.ok(this.i18n.t('پایشگر حذف شد.', 'Monitor deleted.'));
        this.load();
      },
      error: () => this.deleteBusy.set(false),
    });
  }
}

/* ------------------------------------------------------------------ */
/* Traffic purchase report                                             */
/* ------------------------------------------------------------------ */
@Component({
  selector: 'app-purchases-page',
  standalone: true,
  imports: [FormsModule, Icon, Pager, DatePicker],
  template: `
  <div class="page">
    <div class="page-head">
      <span class="head-icon"><app-icon name="purchases" [size]="26" /></span>
      <h1>{{ i18n.d('purchases') }}</h1>
    </div>

    <div class="toolbar">
      <input class="input" [(ngModel)]="search" (ngModelChange)="onFilterChange()"
             [placeholder]="i18n.t('جستجو…', 'Search…')" [attr.aria-label]="i18n.d('search')">
      <input class="input" [(ngModel)]="serviceFilter" (ngModelChange)="onFilterChange()"
             [placeholder]="i18n.t('شناسه سرویس', 'Service ID')" [attr.aria-label]="i18n.t('سرویس', 'Service')">
      <input class="input" [(ngModel)]="customerFilter" (ngModelChange)="onFilterChange()"
             [placeholder]="i18n.t('شناسه مشتری', 'Customer ID')" [attr.aria-label]="i18n.t('مشتری', 'Customer')">
      <span style="flex:0 1 200px"><app-date-picker [value]="dateFrom" [label]="i18n.t('از تاریخ', 'From date')" (valueChange)="dateFrom = $event; onFilterChange(true)"></app-date-picker></span>
      <span style="flex:0 1 200px"><app-date-picker [value]="dateTo" [label]="i18n.t('تا تاریخ', 'To date')" (valueChange)="dateTo = $event; onFilterChange(true)"></app-date-picker></span>
      <select class="input" [(ngModel)]="sourceFilter" (ngModelChange)="onFilterChange(true)"
              [attr.aria-label]="i18n.t('منبع', 'Source')">
        <option value="">{{ i18n.t('همه منابع', 'All sources') }}</option>
        <option value="admin">{{ i18n.t('مدیر', 'Admin') }}</option>
        <option value="api">{{ i18n.t('وب‌سرویس', 'Web service') }}</option>
      </select>
      <select class="input" [(ngModel)]="ordering" (ngModelChange)="onFilterChange(true)"
              [attr.aria-label]="i18n.t('مرتب‌سازی', 'Ordering')">
        <option value="-created_at">{{ i18n.t('جدیدترین', 'Newest first') }}</option>
        <option value="created_at">{{ i18n.t('قدیمی‌ترین', 'Oldest first') }}</option>
        <option value="-bytes">{{ i18n.t('بیشترین حجم', 'Largest volume') }}</option>
        <option value="bytes">{{ i18n.t('کمترین حجم', 'Smallest volume') }}</option>
      </select>
      <select class="input" [(ngModel)]="pageSize" (ngModelChange)="onFilterChange(true)"
              [attr.aria-label]="i18n.t('تعداد در صفحه', 'Per page')">
        <option [ngValue]="10">10</option>
        <option [ngValue]="20">20</option>
        <option [ngValue]="50">50</option>
        <option [ngValue]="100">100</option>
      </select>
      <button type="button" class="btn icon-btn" (click)="load()" [attr.aria-label]="i18n.t('بازنشانی', 'Refresh')">
        <app-icon name="refresh" [size]="19" />
      </button>
    </div>

    <div class="table-wrap">
      <div class="purchases-scroll">
      <table class="tbl">
        <thead><tr>
          <th>{{ i18n.t('سرویس', 'Service') }}</th>
          <th>{{ i18n.t('مشتری', 'Customer') }}</th>
          <th>{{ i18n.t('حجم ترافیک', 'Traffic volume') }}</th>
          <th>{{ i18n.t('افزوده‌شده توسط', 'Added by') }}</th>
          <th>{{ i18n.t('منبع', 'Source') }}</th>
          <th>{{ i18n.t('زمان خرید', 'Purchase time') }}</th>
          <th>{{ i18n.t('زمان اعمال', 'Applied at') }}</th>
        </tr></thead>
        <tbody>
          @for (p of purchases(); track p.id) {
            <tr>
              <td><strong>{{ p.server_name || p.service_code || '—' }}</strong>
                @if (p.server_name && p.service_code) { <span class="mono muted" dir="ltr"> ({{ p.service_code }})</span> }</td>
              <td>{{ p.customer ?? '—' }}</td>
              <td><bdi dir="ltr">{{ i18n.bytes(p.bytes) }}</bdi></td>
              <td>{{ p.added_by || '—' }}</td>
              <td><span class="badge">{{ sourceLabel(p.source) }}</span></td>
              <td>{{ i18n.date(p.created_at) }}</td>
              <td>{{ i18n.date(p.applied_at) }}</td>
            </tr>
          } @empty {
            <tr><td colspan="7"><div class="empty">{{ loading() ? i18n.d('loading') : i18n.d('noData') }}</div></td></tr>
          }
        </tbody>
      </table>
      </div>
      <app-pager [page]="page()" [count]="count()" [pageSize]="pageSize" (pageChange)="goPage($event)" />
    </div>
  </div>
  `,
  styles: [`
    .purchases-scroll{max-height:min(58dvh,620px);overflow:auto;overscroll-behavior:contain}
    .purchases-scroll thead th{position:sticky;top:0;z-index:2}
  `],
})
export class PurchasesPage {
  i18n = inject(I18n);
  private api = inject(Api);

  purchases = signal<Purchase[]>([]);
  count = signal(0);
  page = signal(1);
  loading = signal(false);
  search = '';
  serviceFilter = '';
  customerFilter = '';
  dateFrom = '';
  dateTo = '';
  sourceFilter = '';
  ordering = '-created_at';
  pageSize = 20;
  private filterTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() { this.load(); }

  sourceLabel(source: string): string {
    if (source === 'admin') return this.i18n.t('مدیر', 'Admin');
    if (source === 'api') return this.i18n.t('وب‌سرویس', 'Web service');
    return source || '—';
  }
  load(): void {
    this.loading.set(true);
    this.api.get<Paged<Purchase>>('traffic-purchases/', {
      search: this.search, service: this.serviceFilter, customer: this.customerFilter,
      date_from: this.dateFrom, date_to: this.dateTo, source: this.sourceFilter,
      page: this.page(), page_size: this.pageSize, ordering: this.ordering,
    }).subscribe({
      next: (res) => { this.purchases.set(res.results); this.count.set(res.count); this.loading.set(false); },
      error: () => { this.purchases.set([]); this.count.set(0); this.loading.set(false); },
    });
  }
  onFilterChange(immediate = false): void {
    this.page.set(1);
    if (this.filterTimer) clearTimeout(this.filterTimer);
    if (immediate) { this.load(); return; }
    this.filterTimer = setTimeout(() => this.load(), 350);
  }
  goPage(p: number): void { this.page.set(p); this.load(); }
}

/* ------------------------------------------------------------------ */
/* Statistics cards & charts                                           */
/* ------------------------------------------------------------------ */
@Component({
  selector: 'app-stats-page',
  standalone: true,
  imports: [Icon, ChartCard],
  template: `
  <div class="page">
    <div class="page-head">
      <span class="head-icon"><app-icon name="stats" [size]="26" /></span>
      <h1>{{ i18n.d('stats') }}</h1>
      <span class="spacer"></span>
      <button type="button" class="btn icon-btn" (click)="reloadAll()" [attr.aria-label]="i18n.t('بازنشانی', 'Refresh')">
        <app-icon name="refresh" [size]="19" />
      </button>
    </div>

    <div class="stat-grid" style="margin-bottom:18px">
      @for (def of cardDefs; track def.key) {
        <section class="card stat-card">
          <span class="head-icon" style="width:42px;height:42px;border-radius:13px">
            <app-icon [name]="def.icon" [size]="21" />
          </span>
          <p class="muted" style="margin:12px 0 0;font-weight:700">{{ i18n.t(def.fa, def.en) }}</p>
          <p class="value">{{ cards()?.[def.key]?.name || '—' }}</p>
          <p class="muted" style="margin:0"><bdi dir="ltr">{{ i18n.bytes(cards()?.[def.key]?.bytes) }}</bdi></p>
          <span class="stat-deco"><app-icon [name]="def.icon" [size]="76" /></span>
        </section>
      }
    </div>
    @if (dbSize(); as db) {
      <section class="card" style="margin-bottom:18px;padding:16px 18px">
        <p style="margin:0 0 6px;font-weight:800">{{ i18n.t('حجم دیتابیس و نگهداری مصرف', 'Database size and usage retention') }}</p>
        <p class="muted" style="margin:0 0 10px">{{ i18n.t('مصرف‌های قدیمی هرگز پاک نمی‌شوند: نمونه خام 14 روز، ساعتی 400 روز و روزانه برای همیشه نگه داشته می‌شود؛ ماهانه و سالانه از روزانه ساخته می‌شود و پاک‌سازی فقط بعد از تأیید دقیق مجموع انجام می‌شود.', 'Old consumption is never deleted: raw samples 14 days, hourly 400 days, daily forever; monthly/yearly derive from daily and pruning happens only after exact verification.') }}</p>
        <p class="muted" style="margin:0">
          {{ i18n.t('نمونه خام', 'Raw samples') }}: <bdi dir="ltr">{{ db.tables['raw_samples']?.rows ?? 0 }}</bdi> ·
          {{ i18n.t('ساعتی', 'Hourly') }}: <bdi dir="ltr">{{ db.tables['hourly_usage']?.rows ?? 0 }}</bdi> ·
          {{ i18n.t('روزانه', 'Daily') }}: <bdi dir="ltr">{{ db.tables['daily_usage']?.rows ?? 0 }}</bdi> ·
          {{ i18n.t('حجم جدول‌های ترافیک', 'Traffic tables size') }}: <bdi dir="ltr">{{ i18n.bytes(db.traffic_tables_bytes) }}</bdi>
        </p>
      </section>
    }
    @if (!cards() && !cardsLoading()) {
      <div class="card empty" style="margin-bottom:18px">{{ i18n.d('noData') }}</div>
    }

    <div style="display:flex;flex-direction:column;gap:18px">
      <app-chart-card [title]="i18n.t('کل ترافیک مصرفی', 'Total consumed traffic')" icon="chart-area"
                      [labels]="totalChart().data.labels" [series]="totalChart().data.series"
                      [kind]="totalChart().kind" [range]="totalChart().range"
                      (kindChange)="onTotalKind($event)" (rangeChange)="onTotalRange($event)" />
      <app-chart-card [title]="i18n.t('کل ترافیک مصرف روزانه', 'Total daily consumed traffic')" icon="calendar"
                      [labels]="dailyChart().data.labels" [series]="dailyChart().data.series"
                      [kind]="dailyChart().kind" [range]="dailyChart().range"
                      (kindChange)="onDailyKind($event)" (rangeChange)="onDailyRange($event)" />
      @for (mc of monitorCharts(); track mc.monitor.id; let idx = $index) {
        <app-chart-card [title]="i18n.t('ترافیک اینترفیس‌های پایشگر', 'Monitor interface traffic') + ' — ' + mc.monitor.device_name"
                        icon="interface"
                        [labels]="mc.data.labels" [series]="mc.data.series"
                        [kind]="mc.kind" [range]="mc.range"
                        (kindChange)="onMonitorKind(idx, $event)" (rangeChange)="onMonitorRange(idx, $event)" />
      } @empty {
        @if (!monitorsLoading()) {
          <div class="card empty">{{ i18n.t('پایشگری ثبت نشده است.', 'No monitors are registered.') }}</div>
        }
      }
    </div>
  </div>
  `,
})
export class StatsPage {
  i18n = inject(I18n);
  private api = inject(Api);

  readonly cardDefs: { key: keyof StatsCards; fa: string; en: string; icon: string }[] = [
    { key: 'top_consumer', fa: 'بیشترین مصرف‌کننده ترافیک', en: 'Top traffic consumer', icon: 'crown' },
    { key: 'lowest_consumer', fa: 'کمترین مصرف‌کننده ترافیک', en: 'Lowest traffic consumer', icon: 'gauge' },
    { key: 'top_daily', fa: 'بیشترین مصرف‌کننده روزانه', en: 'Top daily consumer', icon: 'chart-line' },
    { key: 'lowest_daily', fa: 'کمترین مصرف‌کننده روزانه', en: 'Lowest daily consumer', icon: 'percent' },
    { key: 'top_buyer', fa: 'بیشترین خریدار ترافیک', en: 'Top traffic buyer', icon: 'wallet' },
  ];

  cards = signal<StatsCards | null>(null);
  dbSize = signal<{ tables: Record<string, { rows: number; bytes: number }>; traffic_tables_bytes: number } | null>(null);
  cardsLoading = signal(false);
  totalChart = signal<ChartState>({ data: EMPTY_CHART, range: '30d', kind: 'area' });
  dailyChart = signal<ChartState>({ data: EMPTY_CHART, range: '30d', kind: 'bar' });
  monitorCharts = signal<MonitorChart[]>([]);
  monitorsLoading = signal(false);

  constructor() {
    this.reloadAll();
    autoRefresh(() => this.reloadAll(true), 30);
  }

  reloadAll(silent = false): void {
    this.loadCards(silent);
    this.loadChart('total');
    this.loadChart('daily');
    this.loadMonitors(silent);
  }
  loadCards(silent = false): void {
    if (!silent) this.cardsLoading.set(true);
    this.api.get<{ tables: Record<string, { rows: number; bytes: number }>; traffic_tables_bytes: number }>('stats/db-size/').subscribe({
      next: (res) => this.dbSize.set(res), error: () => this.dbSize.set(null),
    });
    this.api.get<StatsCards>('stats/cards/').subscribe({
      next: (res) => { this.cards.set(res); this.cardsLoading.set(false); },
      error: () => { this.cards.set(null); this.cardsLoading.set(false); },
    });
  }
  private chartSignal(kind: 'total' | 'daily') {
    return kind === 'total' ? this.totalChart : this.dailyChart;
  }
  loadChart(kind: 'total' | 'daily'): void {
    const sig = this.chartSignal(kind);
    this.api.get<ChartData>('stats/charts/', { kind, range: sig().range }).subscribe({
      next: (res) => sig.update((s) => ({ ...s, data: { labels: res.labels ?? [], series: res.series ?? [] } })),
      error: () => undefined,
    });
  }
  onTotalRange(range: string): void {
    this.totalChart.update((s) => ({ ...s, range })); this.loadChart('total');
  }
  onTotalKind(kind: ChartKind): void {
    this.totalChart.update((s) => ({ ...s, kind }));
  }
  onDailyRange(range: string): void {
    this.dailyChart.update((s) => ({ ...s, range })); this.loadChart('daily');
  }
  onDailyKind(kind: ChartKind): void {
    this.dailyChart.update((s) => ({ ...s, kind }));
  }

  loadMonitors(silent = false): void {
    if (!silent) this.monitorsLoading.set(true);
    this.api.get<Paged<Monitor>>('monitors/', { page: 1, page_size: 100, ordering: 'device_name' }).subscribe({
      next: (res) => {
        this.monitorsLoading.set(false);
        const previous = new Map(this.monitorCharts().map((mc) => [mc.monitor.id, mc]));
        this.monitorCharts.set(res.results.map((monitor) => {
          const old = previous.get(monitor.id);
          return old
            ? { ...old, monitor }
            : { monitor, data: EMPTY_CHART, range: '30d', kind: 'area' as ChartKind };
        }));
        this.monitorCharts().forEach((_, idx) => this.loadMonitorChart(idx));
      },
      error: () => { this.monitorCharts.set([]); this.monitorsLoading.set(false); },
    });
  }
  loadMonitorChart(idx: number): void {
    const mc = this.monitorCharts()[idx];
    if (!mc) return;
    this.api.get<ChartData>('stats/charts/', { kind: 'monitor', monitor: mc.monitor.id, range: mc.range }).subscribe({
      next: (res) => this.patchMonitorChart(idx, { data: { labels: res.labels ?? [], series: res.series ?? [] } }),
      error: () => undefined,
    });
  }
  private patchMonitorChart(idx: number, patch: Partial<MonitorChart>): void {
    this.monitorCharts.update((list) => list.map((mc, i) => (i === idx ? { ...mc, ...patch } : mc)));
  }
  onMonitorRange(idx: number, range: string): void {
    this.patchMonitorChart(idx, { range }); this.loadMonitorChart(idx);
  }
  onMonitorKind(idx: number, kind: ChartKind): void {
    this.patchMonitorChart(idx, { kind });
  }
}

/* ------------------------------------------------------------------ */
/* Traffic alerts                                                      */
/* ------------------------------------------------------------------ */
@Component({
  selector: 'app-alerts-page',
  standalone: true,
  imports: [FormsModule, Icon, Modal, ConfirmDelete, Pager],
  template: `
  <div class="page">
    <div class="page-head">
      <span class="head-icon"><app-icon name="alerts" [size]="26" /></span>
      <h1>{{ i18n.d('alerts') }}</h1>
      <span class="spacer"></span>
      <button type="button" class="btn btn-primary" (click)="openAdd()">
        <app-icon name="plus" [size]="18" />{{ i18n.t('افزودن اعلان', 'Add alert') }}
      </button>
    </div>

    <div class="toolbar">
      <input class="input" [(ngModel)]="search" (ngModelChange)="onFilterChange()"
             [placeholder]="i18n.t('جستجو…', 'Search…')" [attr.aria-label]="i18n.d('search')">
      <select class="input" [(ngModel)]="actionFilter" (ngModelChange)="onFilterChange(true)"
              [attr.aria-label]="i18n.t('عملیات', 'Action')">
        <option value="">{{ i18n.t('همه عملیات‌ها', 'All actions') }}</option>
        <option value="limit">{{ i18n.t('محدودسازی', 'Limit') }}</option>
        <option value="block">{{ i18n.t('مسدودسازی', 'Block') }}</option>
        <option value="none">{{ i18n.t('بدون عملیات دستگاه', 'No device action') }}</option>
      </select>
      <select class="input" [(ngModel)]="enabledFilter" (ngModelChange)="onFilterChange(true)"
              [attr.aria-label]="i18n.t('وضعیت', 'Status')">
        <option value="">{{ i18n.t('همه وضعیت‌ها', 'All statuses') }}</option>
        <option value="true">{{ i18n.t('فعال', 'Enabled') }}</option>
        <option value="false">{{ i18n.t('غیرفعال', 'Disabled') }}</option>
      </select>
      <select class="input" [(ngModel)]="ordering" (ngModelChange)="onFilterChange(true)"
              [attr.aria-label]="i18n.t('مرتب‌سازی', 'Ordering')">
        <option value="percent">{{ i18n.t('درصد (صعودی)', 'Percent (ascending)') }}</option>
        <option value="-percent">{{ i18n.t('درصد (نزولی)', 'Percent (descending)') }}</option>
      </select>
      <button type="button" class="btn icon-btn" (click)="load()" [attr.aria-label]="i18n.t('بازنشانی', 'Refresh')">
        <app-icon name="refresh" [size]="19" />
      </button>
    </div>

    <div class="table-wrap">
      <table class="tbl">
        <thead><tr>
          <th>{{ i18n.t('درصد مصرف', 'Usage percent') }}</th>
          <th>{{ i18n.t('عملیات', 'Action') }}</th>
          <th>{{ i18n.t('عملیات روی دستگاه', 'Device operation') }}</th>
          <th>{{ i18n.t('ایمیل', 'Email') }}</th>
          <th>{{ i18n.t('پیامک', 'SMS') }}</th>
          <th>{{ i18n.t('وضعیت', 'Status') }}</th>
          <th>{{ i18n.d('operations') }}</th>
        </tr></thead>
        <tbody>
          @for (a of alerts(); track a.id) {
            <tr>
              <td><strong>{{ percentText(a.percent) }}</strong></td>
              <td>
                @if (a.action === 'block') { <span class="badge bad"><app-icon name="block" [size]="14" />{{ i18n.t('مسدودسازی', 'Block') }}</span> }
                @else if (a.action === 'limit') { <span class="badge warn"><app-icon name="limit" [size]="14" />{{ i18n.t('محدودسازی', 'Limit') }}</span> }
                @else { <span class="badge">{{ i18n.t('بدون عملیات', 'None') }}</span> }
              </td>
              <td>
                @if (a.device_operation) { <span class="badge ok">{{ i18n.t('انجام شود', 'Run') }}</span> }
                @else { <span class="badge">{{ i18n.t('انجام نشود', 'Do not run') }}</span> }
              </td>
              <td>
                @if (a.send_email) { <span class="badge ok"><app-icon name="mail-send" [size]="14" />{{ templateName(a.email_template) }}</span> }
                @else { <span class="badge">{{ i18n.t('ارسال نشود', 'Do not send') }}</span> }
              </td>
              <td>
                @if (a.send_sms) { <span class="badge ok"><app-icon name="sms" [size]="14" />{{ i18n.t('ارسال شود', 'Send') }}</span> }
                @else { <span class="badge">{{ i18n.t('ارسال نشود', 'Do not send') }}</span> }
              </td>
              <td>
                @if (a.enabled) { <span class="badge ok">{{ i18n.t('فعال', 'Enabled') }}</span> }
                @else { <span class="badge bad">{{ i18n.t('غیرفعال', 'Disabled') }}</span> }
              </td>
              <td><div class="ops">
                <button type="button" class="btn btn-sm" (click)="openEdit(a)">
                  <app-icon name="edit" [size]="16" />{{ i18n.d('edit') }}
                </button>
                <button type="button" class="btn btn-sm btn-danger" (click)="deleteTarget.set(a)">
                  <app-icon name="trash" [size]="16" />{{ i18n.d('remove') }}
                </button>
              </div></td>
            </tr>
          } @empty {
            <tr><td colspan="7"><div class="empty">{{ loading() ? i18n.d('loading') : i18n.d('noData') }}</div></td></tr>
          }
        </tbody>
      </table>
      <app-pager [page]="page()" [count]="count()" [pageSize]="20" (pageChange)="goPage($event)" />
    </div>
  </div>

  <app-modal [open]="formOpen()" [title]="editing() ? i18n.t('ویرایش اعلان ترافیک', 'Edit traffic alert') : i18n.t('افزودن اعلان ترافیک', 'Add traffic alert')"
             (close)="formOpen.set(false)">
    <div class="form-grid">
      <div class="field">
        <label>{{ i18n.t('درصد مصرف', 'Usage percent') }}</label>
        <input class="input mono" dir="ltr" type="number" min="1" [(ngModel)]="form.percent" [class.invalid]="!!fe('percent')">
        @if (fe('percent')) { <span class="field-error">{{ fe('percent') }}</span> }
      </div>
      <div class="field">
        <label>{{ i18n.t('عملیات', 'Action') }}</label>
        <select class="input" [(ngModel)]="form.action" [class.invalid]="!!fe('action')">
          <option value="limit">{{ i18n.t('محدودسازی', 'Limit') }}</option>
          <option value="block">{{ i18n.t('مسدودسازی', 'Block') }}</option>
          <option value="none">{{ i18n.t('بدون عملیات دستگاه', 'No device action') }}</option>
        </select>
        @if (fe('action')) { <span class="field-error">{{ fe('action') }}</span> }
      </div>
      <div class="field">
        <label>{{ i18n.t('قالب ایمیل', 'Email template') }}</label>
        <select class="input" [(ngModel)]="form.email_template" [disabled]="!form.send_email"
                [class.invalid]="!!fe('email_template')">
          <option [ngValue]="null">{{ i18n.t('— انتخاب نشده —', '— Not selected —') }}</option>
          @for (tpl of templates(); track tpl.id) {
            <option [ngValue]="tpl.id">{{ tpl.name }}</option>
          }
        </select>
        @if (fe('email_template')) { <span class="field-error">{{ fe('email_template') }}</span> }
      </div>
    </div>
    <div style="display:flex;flex-direction:column;gap:12px;margin-top:18px">
      <label class="check">
        <input type="checkbox" [(ngModel)]="form.device_operation">
        {{ i18n.t('عملیات انتخاب‌شده روی دستگاه انجام شود', 'Run the selected operation on the device') }}
      </label>
      <label class="check">
        <input type="checkbox" [(ngModel)]="form.send_email">
        {{ i18n.t('ارسال ایمیل به کاربر', 'Send email to the user') }}
      </label>
      <label class="check">
        <input type="checkbox" [(ngModel)]="form.send_sms">
        {{ i18n.t('ارسال پیامک', 'Send SMS') }}
      </label>
      <label class="check">
        <input type="checkbox" [(ngModel)]="form.enabled">
        {{ i18n.t('فعال', 'Enabled') }}
      </label>
    </div>
    <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:20px;flex-wrap:wrap">
      <button type="button" class="btn" (click)="formOpen.set(false)">{{ i18n.d('cancel') }}</button>
      <button type="button" class="btn btn-primary" [disabled]="saving() || !formValid()" (click)="save()">
        <app-icon name="check" [size]="18" />{{ i18n.d('save') }}
      </button>
    </div>
  </app-modal>

  <app-confirm-delete [open]="!!deleteTarget()" [expected]="deleteTarget() ? String(deleteTarget()!.percent) : ''"
                      [busy]="deleteBusy()" (close)="deleteTarget.set(null)" (confirm)="confirmDelete()" />
  `,
})
export class AlertsPage {
  i18n = inject(I18n);
  private api = inject(Api);
  private toasts = inject(Toasts);
  readonly String = String;

  alerts = signal<TrafficAlert[]>([]);
  templates = signal<EmailTemplate[]>([]);
  count = signal(0);
  page = signal(1);
  loading = signal(false);
  search = '';
  actionFilter = '';
  enabledFilter = '';
  ordering = 'percent';
  private filterTimer: ReturnType<typeof setTimeout> | null = null;

  formOpen = signal(false);
  editing = signal<TrafficAlert | null>(null);
  form: {
    percent: number; action: 'limit' | 'block' | 'none'; device_operation: boolean;
    email_template: number | null; send_email: boolean; send_sms: boolean; enabled: boolean;
  } = {
    percent: 80, action: 'limit', device_operation: true,
    email_template: null, send_email: false, send_sms: false, enabled: true,
  };
  formErrors = signal<Record<string, string[]>>({});
  saving = signal(false);
  deleteTarget = signal<TrafficAlert | null>(null);
  deleteBusy = signal(false);

  constructor() { this.load(); this.loadTemplates(); }

  fe(field: string): string { return this.formErrors()[field]?.[0] ?? ''; }
  percentText(percent: number): string {
    return this.i18n.lang() === 'fa' ? `${this.i18n.num(percent)}٪` : `${percent}%`;
  }
  templateName(id: number | null): string {
    if (id === null) return this.i18n.t('ارسال شود', 'Send');
    return this.templates().find((t) => t.id === id)?.name
      ?? this.i18n.t('ارسال شود', 'Send');
  }
  formValid(): boolean {
    return this.form.percent >= 1
      && (!this.form.send_email || this.form.email_template !== null);
  }

  load(): void {
    this.loading.set(true);
    this.api.get<Paged<TrafficAlert>>('traffic-alerts/', {
      search: this.search, action: this.actionFilter, enabled: this.enabledFilter,
      page: this.page(), page_size: 20, ordering: this.ordering,
    }).subscribe({
      next: (res) => { this.alerts.set(res.results); this.count.set(res.count); this.loading.set(false); },
      error: () => { this.alerts.set([]); this.count.set(0); this.loading.set(false); },
    });
  }
  loadTemplates(): void {
    this.api.get<Paged<EmailTemplate>>('email-templates/', { page: 1, page_size: 100, ordering: 'name' }).subscribe({
      next: (res) => this.templates.set(res.results),
      error: () => this.templates.set([]),
    });
  }
  onFilterChange(immediate = false): void {
    this.page.set(1);
    if (this.filterTimer) clearTimeout(this.filterTimer);
    if (immediate) { this.load(); return; }
    this.filterTimer = setTimeout(() => this.load(), 350);
  }
  goPage(p: number): void { this.page.set(p); this.load(); }

  openAdd(): void {
    this.editing.set(null);
    this.form = {
      percent: 80, action: 'limit', device_operation: true,
      email_template: null, send_email: false, send_sms: false, enabled: true,
    };
    this.formErrors.set({});
    this.loadTemplates();
    this.formOpen.set(true);
  }
  openEdit(a: TrafficAlert): void {
    this.editing.set(a);
    this.form = {
      percent: a.percent, action: a.action, device_operation: a.device_operation,
      email_template: a.email_template, send_email: a.send_email,
      send_sms: a.send_sms, enabled: a.enabled,
    };
    this.formErrors.set({});
    this.loadTemplates();
    this.formOpen.set(true);
  }
  save(): void {
    const editing = this.editing();
    const payload = { ...this.form };
    this.saving.set(true);
    this.formErrors.set({});
    const done = (): void => {
      this.saving.set(false); this.formOpen.set(false);
      this.toasts.ok(this.i18n.t('اعلان ترافیک ذخیره شد.', 'Traffic alert saved.'));
      this.load();
    };
    const fail = (err: ApiError): void => {
      this.saving.set(false); this.formErrors.set(err.fields ?? {});
    };
    if (editing) {
      this.api.put<TrafficAlert>(`traffic-alerts/${editing.id}/`, payload).subscribe({ next: done, error: fail });
    } else {
      this.api.post<TrafficAlert>('traffic-alerts/', payload).subscribe({ next: done, error: fail });
    }
  }
  confirmDelete(): void {
    const a = this.deleteTarget();
    if (!a) return;
    this.deleteBusy.set(true);
    this.api.delete(`traffic-alerts/${a.id}/`, { confirm_percent: a.percent }).subscribe({
      next: () => {
        this.deleteBusy.set(false); this.deleteTarget.set(null);
        this.toasts.ok(this.i18n.t('اعلان ترافیک حذف شد.', 'Traffic alert deleted.'));
        this.load();
      },
      error: () => this.deleteBusy.set(false),
    });
  }
}

/* ------------------------------------------------------------------ */
/* Email templates                                                     */
/* ------------------------------------------------------------------ */
@Component({
  selector: 'app-email-templates-page',
  standalone: true,
  imports: [FormsModule, Icon, Modal, ConfirmDelete, Pager, CodeEditor],
  template: `
  <div class="page">
    <div class="page-head">
      <span class="head-icon"><app-icon name="email" [size]="26" /></span>
      <h1>{{ i18n.d('emailTemplates') }}</h1>
      <span class="spacer"></span>
      <button type="button" class="btn btn-primary" (click)="openAdd()">
        <app-icon name="plus" [size]="18" />{{ i18n.t('افزودن قالب', 'Add template') }}
      </button>
    </div>

    <div class="toolbar">
      <input class="input" [(ngModel)]="search" (ngModelChange)="onFilterChange()"
             [placeholder]="i18n.t('جستجو: نام قالب، موضوع…', 'Search: template name, subject…')"
             [attr.aria-label]="i18n.d('search')">
      <select class="input" [(ngModel)]="ordering" (ngModelChange)="onFilterChange(true)"
              [attr.aria-label]="i18n.t('مرتب‌سازی', 'Ordering')">
        <option value="name">{{ i18n.t('نام (صعودی)', 'Name (ascending)') }}</option>
        <option value="-name">{{ i18n.t('نام (نزولی)', 'Name (descending)') }}</option>
        <option value="subject">{{ i18n.t('موضوع', 'Subject') }}</option>
      </select>
      <button type="button" class="btn icon-btn" (click)="load()" [attr.aria-label]="i18n.t('بازنشانی', 'Refresh')">
        <app-icon name="refresh" [size]="19" />
      </button>
    </div>

    <div class="table-wrap">
      <table class="tbl">
        <thead><tr>
          <th>{{ i18n.t('نام قالب', 'Template name') }}</th>
          <th>{{ i18n.d('operations') }}</th>
        </tr></thead>
        <tbody>
          @for (tpl of templates(); track tpl.id) {
            <tr>
              <td class="mono" dir="ltr"><strong>{{ tpl.name }}</strong></td>
              <td><div class="ops">
                <button type="button" class="btn btn-sm" (click)="openEdit(tpl)">
                  <app-icon name="edit" [size]="16" />{{ i18n.d('edit') }}
                </button>
                <button type="button" class="btn btn-sm btn-danger" (click)="deleteTarget.set(tpl)">
                  <app-icon name="trash" [size]="16" />{{ i18n.d('remove') }}
                </button>
              </div></td>
            </tr>
          } @empty {
            <tr><td colspan="2"><div class="empty">{{ loading() ? i18n.d('loading') : i18n.d('noData') }}</div></td></tr>
          }
        </tbody>
      </table>
      <app-pager [page]="page()" [count]="count()" [pageSize]="20" (pageChange)="goPage($event)" />
    </div>
  </div>

  <app-modal [open]="formOpen()" [wide]="true"
             [title]="editing() ? i18n.t('ویرایش قالب ایمیل', 'Edit email template') : i18n.t('افزودن قالب ایمیل', 'Add email template')"
             (close)="formOpen.set(false)">
    <div class="form-grid" style="margin-bottom:14px">
      <div class="field">
        <label>{{ i18n.t('نام قالب (حتماً انگلیسی)', 'Template name (English only)') }}</label>
        <input class="input mono" dir="ltr" [(ngModel)]="form.name" autocomplete="off"
               [class.invalid]="(form.name.trim() !== '' && !nameValid()) || !!fe('name')">
        @if (form.name.trim() !== '' && !nameValid()) {
          <span class="field-error">{{ i18n.t('نام قالب باید انگلیسی باشد.', 'Template name must be in English.') }}</span>
        }
        @if (fe('name')) { <span class="field-error">{{ fe('name') }}</span> }
      </div>
      <div class="field">
        <label>{{ i18n.t('موضوع ایمیل', 'Email subject') }}</label>
        <input class="input" [(ngModel)]="form.subject" [class.invalid]="!!fe('subject')" autocomplete="off">
        @if (fe('subject')) { <span class="field-error">{{ fe('subject') }}</span> }
      </div>
    </div>

    <div class="field">
      <label>{{ i18n.t('متن قالب (HTML)', 'Template body (HTML)') }}</label>
      <app-code-editor language="html" [value]="form.body_html"
                       (valueChange)="form.body_html = $event"
                       [label]="i18n.t('متن قالب (HTML)', 'Template body (HTML)')"
                       placeholder="<p>Hello %clientname%, your server %servername% reached %percentage%.</p>" />
      @if (fe('body_html')) { <span class="field-error">{{ fe('body_html') }}</span> }
    </div>

    <p class="muted" style="margin:16px 0 8px">{{ i18n.t('متغیرهای قابل استفاده (برای درج کلیک کنید):', 'Available variables (click to insert):') }}</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      @for (v of variables; track v) {
        <button type="button" class="btn btn-sm mono" dir="ltr" (click)="insertVariable(v)">{{ v }}</button>
      }
    </div>

    <p class="muted" style="margin:18px 0 8px;font-weight:700">{{ i18n.t('پیش‌نمایش زنده', 'Live preview') }}</p>
    <div class="card" style="padding:16px;overflow-wrap:anywhere" [innerHTML]="form.body_html"></div>

    <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:20px;flex-wrap:wrap">
      <button type="button" class="btn" (click)="formOpen.set(false)">{{ i18n.d('cancel') }}</button>
      <button type="button" class="btn btn-primary" [disabled]="saving() || !formValid()" (click)="save()">
        <app-icon name="check" [size]="18" />{{ i18n.d('save') }}
      </button>
    </div>
  </app-modal>

  <app-confirm-delete [open]="!!deleteTarget()" [expected]="deleteTarget()?.name ?? ''" [busy]="deleteBusy()"
                      (close)="deleteTarget.set(null)" (confirm)="confirmDelete()" />
  `,
})
export class EmailTemplatesPage {
  i18n = inject(I18n);
  private api = inject(Api);
  private toasts = inject(Toasts);

  readonly variables = ['%servername%', '%percentage%', '%clientname%'];

  templates = signal<EmailTemplate[]>([]);
  count = signal(0);
  page = signal(1);
  loading = signal(false);
  search = '';
  ordering = 'name';
  private filterTimer: ReturnType<typeof setTimeout> | null = null;

  formOpen = signal(false);
  editing = signal<EmailTemplate | null>(null);
  form = { name: '', subject: '', body_html: '' };
  formErrors = signal<Record<string, string[]>>({});
  saving = signal(false);
  deleteTarget = signal<EmailTemplate | null>(null);
  deleteBusy = signal(false);

  constructor() { this.load(); }

  fe(field: string): string { return this.formErrors()[field]?.[0] ?? ''; }
  nameValid(): boolean { return isEnglishName(this.form.name); }
  formValid(): boolean {
    return this.nameValid() && !!this.form.subject.trim() && !!this.form.body_html.trim();
  }
  insertVariable(v: string): void {
    this.form.body_html = this.form.body_html ? `${this.form.body_html} ${v}` : v;
  }

  load(): void {
    this.loading.set(true);
    this.api.get<Paged<EmailTemplate>>('email-templates/', {
      search: this.search, page: this.page(), page_size: 20, ordering: this.ordering,
    }).subscribe({
      next: (res) => { this.templates.set(res.results); this.count.set(res.count); this.loading.set(false); },
      error: () => { this.templates.set([]); this.count.set(0); this.loading.set(false); },
    });
  }
  onFilterChange(immediate = false): void {
    this.page.set(1);
    if (this.filterTimer) clearTimeout(this.filterTimer);
    if (immediate) { this.load(); return; }
    this.filterTimer = setTimeout(() => this.load(), 350);
  }
  goPage(p: number): void { this.page.set(p); this.load(); }

  openAdd(): void {
    this.editing.set(null);
    this.form = { name: '', subject: '', body_html: '' };
    this.formErrors.set({});
    this.formOpen.set(true);
  }
  openEdit(tpl: EmailTemplate): void {
    this.editing.set(tpl);
    this.form = { name: tpl.name, subject: tpl.subject, body_html: tpl.body_html };
    this.formErrors.set({});
    this.formOpen.set(true);
  }
  save(): void {
    const editing = this.editing();
    const payload = {
      name: this.form.name.trim(), subject: this.form.subject.trim(), body_html: this.form.body_html,
    };
    this.saving.set(true);
    this.formErrors.set({});
    const done = (): void => {
      this.saving.set(false); this.formOpen.set(false);
      this.toasts.ok(this.i18n.t('قالب ایمیل ذخیره شد.', 'Email template saved.'));
      this.load();
    };
    const fail = (err: ApiError): void => {
      this.saving.set(false); this.formErrors.set(err.fields ?? {});
    };
    if (editing) {
      this.api.put<EmailTemplate>(`email-templates/${editing.id}/`, payload).subscribe({ next: done, error: fail });
    } else {
      this.api.post<EmailTemplate>('email-templates/', payload).subscribe({ next: done, error: fail });
    }
  }
  confirmDelete(): void {
    const tpl = this.deleteTarget();
    if (!tpl) return;
    this.deleteBusy.set(true);
    this.api.delete(`email-templates/${tpl.id}/`, { confirm_name: tpl.name }).subscribe({
      next: () => {
        this.deleteBusy.set(false); this.deleteTarget.set(null);
        this.toasts.ok(this.i18n.t('قالب ایمیل حذف شد.', 'Email template deleted.'));
        this.load();
      },
      error: () => this.deleteBusy.set(false),
    });
  }
}
