import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, ApiError, Paged, Toasts } from '../core/api';
import { I18n } from '../core/i18n';
import { Icon } from '../shared/icon';
import { DatePicker } from '../shared/date-picker';
import { ChartCard, ChartKind, ConfirmDelete, Modal, Pager } from '../shared/ui';

interface Customer {
  id: number;
  customer_code: string;
  full_name: string;
  company_name: string | null;
  email: string | null;
  phone: string | null;
}

interface ChartData {
  labels: string[];
  series: { name: string; data: number[] }[];
}

const PAGE_SIZE = 20;

/** مشتریان — table, add/edit popups, delete by retyping the customer code. */
@Component({
  selector: 'app-customers-page',
  standalone: true,
  imports: [FormsModule, Icon, Modal, ConfirmDelete, Pager],
  template: `
    <div class="page">
      <div class="page-head">
        <span class="head-icon"><app-icon name="customers" [size]="26" /></span>
        <h1>{{ i18n.d('customers') }}</h1>
        <span class="spacer"></span>
        <button type="button" class="btn btn-primary" (click)="openAdd()">
          <app-icon name="plus" [size]="18" />{{ i18n.t('افزودن مشتری', 'Add customer') }}
        </button>
      </div>

      <section class="card">
        <div class="toolbar">
          <input class="input" type="search" [(ngModel)]="search" (ngModelChange)="onSearchChange()"
                 [placeholder]="i18n.t('جستجو بر اساس شناسه، نام، شرکت، ایمیل یا شماره همراه…', 'Search by code, name, company, email or phone…')"
                 [attr.aria-label]="i18n.d('search')">
          <select class="input" [(ngModel)]="hasCompany" (ngModelChange)="onFilterChange()"
                  [attr.aria-label]="i18n.t('شرکت', 'Company')">
            <option value="">{{ i18n.t('همه مشتریان', 'All customers') }}</option>
            <option value="true">{{ i18n.t('دارای شرکت', 'With company') }}</option>
            <option value="false">{{ i18n.t('بدون شرکت', 'Without company') }}</option>
          </select>
          <select class="input" [(ngModel)]="ordering" (ngModelChange)="onFilterChange()"
                  [attr.aria-label]="i18n.t('مرتب‌سازی', 'Ordering')">
            <option value="">{{ i18n.t('مرتب‌سازی پیش‌فرض', 'Default ordering') }}</option>
            <option value="customer_code">{{ i18n.t('شناسه مشتری (صعودی)', 'Customer code (ascending)') }}</option>
            <option value="-customer_code">{{ i18n.t('شناسه مشتری (نزولی)', 'Customer code (descending)') }}</option>
            <option value="full_name">{{ i18n.t('نام و نام خانوادگی (صعودی)', 'Full name (ascending)') }}</option>
            <option value="-full_name">{{ i18n.t('نام و نام خانوادگی (نزولی)', 'Full name (descending)') }}</option>
            <option value="company_name">{{ i18n.t('نام شرکت', 'Company name') }}</option>
          </select>
        </div>

        <div class="table-wrap">
          <table class="tbl">
            <thead>
              <tr>
                <th>{{ i18n.t('شناسه مشتری', 'Customer code') }}</th>
                <th>{{ i18n.t('نام و نام خانوادگی', 'Full name') }}</th>
                <th>{{ i18n.t('نام شرکت', 'Company name') }}</th>
                <th>{{ i18n.t('ایمیل', 'Email') }}</th>
                <th>{{ i18n.t('شماره همراه', 'Phone') }}</th>
                <th>{{ i18n.d('operations') }}</th>
              </tr>
            </thead>
            <tbody>
              @for (c of rows(); track c.id) {
                <tr>
                  <td class="mono" dir="ltr">{{ c.customer_code }}</td>
                  <td>{{ c.full_name }}</td>
                  <td>{{ c.company_name || '—' }}</td>
                  <td class="mono" dir="ltr">{{ c.email || '—' }}</td>
                  <td class="mono" dir="ltr">{{ c.phone ? i18n.num(c.phone) : '—' }}</td>
                  <td>
                    <div class="ops">
                      <button type="button" class="btn btn-sm icon-btn" (click)="openEdit(c)"
                              [attr.aria-label]="i18n.d('edit')" [title]="i18n.d('edit')">
                        <app-icon name="edit" [size]="17" />
                      </button>
                      <button type="button" class="btn btn-sm icon-btn" (click)="deleting.set(c)"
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

      <app-modal [open]="formOpen()" (close)="formOpen.set(false)"
                 [title]="formId === null ? i18n.t('افزودن مشتری', 'Add customer') : i18n.t('ویرایش مشتری', 'Edit customer')">
        <div class="form-grid">
          <div class="field">
            <label>{{ i18n.t('شناسه مشتری', 'Customer code') }}</label>
            <input class="input" dir="ltr" [(ngModel)]="form.customer_code" [class.invalid]="err('customer_code')"
                   autocomplete="off">
            @if (err('customer_code')) { <span class="field-error">{{ err('customer_code') }}</span> }
          </div>
          <div class="field">
            <label>{{ i18n.t('نام و نام خانوادگی', 'Full name') }}</label>
            <input class="input" [(ngModel)]="form.full_name" [class.invalid]="err('full_name')" autocomplete="name"
                   (ngModelChange)="onNameChange()" (blur)="applyNamePreview()">
            @if (namePreview() && namePreview() !== form.full_name.trim()) {
              <span class="muted" style="font-size:12.5px">
                {{ i18n.t('نام انگلیسی:', 'English name:') }}
                <bdi dir="ltr" style="font-weight:700">{{ namePreview() }}</bdi>
              </span>
            }
            @if (err('full_name')) { <span class="field-error">{{ err('full_name') }}</span> }
          </div>
          <div class="field">
            <label>{{ i18n.t('نام شرکت (حقوقی)', 'Company name (legal)') }}</label>
            <input class="input" [(ngModel)]="form.company_name" [class.invalid]="err('company_name')"
                   autocomplete="organization">
            @if (err('company_name')) { <span class="field-error">{{ err('company_name') }}</span> }
          </div>
          <div class="field">
            <label>{{ i18n.t('ایمیل', 'Email') }}</label>
            <input class="input" type="email" dir="ltr" [(ngModel)]="form.email" [class.invalid]="err('email')"
                   autocomplete="email">
            @if (err('email')) { <span class="field-error">{{ err('email') }}</span> }
          </div>
          <div class="field">
            <label>{{ i18n.t('شماره همراه', 'Phone') }}</label>
            <input class="input" type="tel" dir="ltr" [(ngModel)]="form.phone" [class.invalid]="err('phone')"
                   autocomplete="tel">
            @if (err('phone')) { <span class="field-error">{{ err('phone') }}</span> }
          </div>
        </div>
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

      <app-confirm-delete [open]="deleting() !== null" [expected]="deleting()?.customer_code ?? ''"
                          [busy]="deletingBusy()" (close)="deleting.set(null)" (confirm)="confirmDelete()" />
    </div>`,
})
export class CustomersPage {
  i18n = inject(I18n);
  private api = inject(Api);
  private toasts = inject(Toasts);

  readonly pageSize = PAGE_SIZE;
  rows = signal<Customer[]>([]);
  count = signal(0);
  page = signal(1);
  loading = signal(false);
  formOpen = signal(false);
  saving = signal(false);
  deleting = signal<Customer | null>(null);
  deletingBusy = signal(false);
  errors = signal<Record<string, string[]>>({});
  namePreview = signal('');

  search = '';
  hasCompany = '';
  ordering = '';
  formId: number | null = null;
  form = { customer_code: '', full_name: '', company_name: '', email: '', phone: '' };

  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private nameTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() { this.load(); }

  err(field: string): string | undefined { return this.errors()[field]?.[0]; }

  load(): void {
    this.loading.set(true);
    this.api.get<Paged<Customer>>('customers/', {
      search: this.search.trim(),
      has_company: this.hasCompany,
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

  /** Live English-spelling preview; the backend transliterates Persian names. */
  onNameChange(): void {
    if (this.nameTimer) clearTimeout(this.nameTimer);
    const value = this.form.full_name.trim();
    if (!value) { this.namePreview.set(''); return; }
    this.nameTimer = setTimeout(() => {
      this.api.post<{ full_name: string }>('customers/preview-name/', { full_name: value }).subscribe({
        next: (res) => { if (this.form.full_name.trim() === value) this.namePreview.set(res.full_name); },
        error: () => this.namePreview.set(''),
      });
    }, 300);
  }

  /** Leaving the field converts it to the English spelling shown in preview. */
  applyNamePreview(): void {
    const preview = this.namePreview();
    if (preview && preview !== this.form.full_name.trim()) {
      this.form.full_name = preview;
    }
  }

  goPage(p: number): void { this.page.set(p); this.load(); }

  openAdd(): void {
    this.formId = null;
    this.form = { customer_code: '', full_name: '', company_name: '', email: '', phone: '' };
    this.errors.set({});
    this.namePreview.set('');
    this.formOpen.set(true);
  }

  openEdit(c: Customer): void {
    this.formId = c.id;
    this.form = {
      customer_code: c.customer_code,
      full_name: c.full_name,
      company_name: c.company_name ?? '',
      email: c.email ?? '',
      phone: c.phone ?? '',
    };
    this.errors.set({});
    this.namePreview.set('');
    this.formOpen.set(true);
  }

  save(): void {
    const local: Record<string, string[]> = {};
    if (!this.form.customer_code.trim()) {
      local['customer_code'] = [this.i18n.t('شناسه مشتری الزامی است.', 'Customer code is required.')];
    }
    if (!this.form.full_name.trim()) {
      local['full_name'] = [this.i18n.t('نام و نام خانوادگی الزامی است.', 'Full name is required.')];
    }
    const email = this.form.email.trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      local['email'] = [this.i18n.t('ایمیل معتبر نیست.', 'Enter a valid email address.')];
    }
    if (Object.keys(local).length) { this.errors.set(local); return; }

    const payload = {
      customer_code: this.form.customer_code.trim(),
      full_name: this.form.full_name.trim(),
      company_name: this.form.company_name.trim(),
      email,
      phone: this.form.phone.trim(),
    };
    this.saving.set(true);
    this.errors.set({});
    const req = this.formId === null
      ? this.api.post<Customer>('customers/', payload)
      : this.api.patch<Customer>(`customers/${this.formId}/`, payload);
    req.subscribe({
      next: () => {
        this.saving.set(false);
        this.formOpen.set(false);
        this.toasts.ok(this.formId === null
          ? this.i18n.t('مشتری افزوده شد.', 'Customer added.')
          : this.i18n.t('مشتری ویرایش شد.', 'Customer updated.'));
        this.load();
      },
      error: (e: unknown) => {
        this.saving.set(false);
        this.errors.set((e as ApiError).fields ?? {});
      },
    });
  }

  confirmDelete(): void {
    const target = this.deleting();
    if (!target) return;
    this.deletingBusy.set(true);
    this.api.delete(`customers/${target.id}/`, { confirm_code: target.customer_code }).subscribe({
      next: () => {
        this.deletingBusy.set(false);
        this.deleting.set(null);
        this.toasts.ok(this.i18n.t('مشتری حذف شد.', 'Customer deleted.'));
        if (this.rows().length === 1 && this.page() > 1) this.page.update((p) => p - 1);
        this.load();
      },
      error: () => this.deletingBusy.set(false),
    });
  }
}

/** کنترل مشتریان — report downloads (Excel / text / PDF fa / PDF en) + preview. */
@Component({
  selector: 'app-customer-control-page',
  standalone: true,
  imports: [FormsModule, Icon, Pager, DatePicker],
  template: `
    <div class="page">
      <div class="page-head">
        <span class="head-icon"><app-icon name="customer-control" [size]="26" /></span>
        <h1>{{ i18n.d('customerControl') }}</h1>
      </div>

      <section class="card" style="margin-bottom:16px">
        <div class="toolbar">
          <input class="input" type="search" [(ngModel)]="search" (ngModelChange)="onSearchChange()"
                 [placeholder]="i18n.t('جستجو بر اساس شناسه، نام، شرکت، ایمیل یا شماره همراه…', 'Search by code, name, company, email or phone…')"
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
            <input type="checkbox" [(ngModel)]="activeOnly">
            {{ i18n.t('مشتریان دارای سرویس فعال', 'Customers with an active service') }}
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
                <th>{{ i18n.t('شناسه مشتری', 'Customer code') }}</th>
                <th>{{ i18n.t('نام و نام خانوادگی', 'Full name') }}</th>
                <th>{{ i18n.t('نام شرکت', 'Company name') }}</th>
                <th>{{ i18n.t('ایمیل', 'Email') }}</th>
                <th>{{ i18n.t('شماره همراه', 'Phone') }}</th>
              </tr>
            </thead>
            <tbody>
              @for (c of rows(); track c.id) {
                <tr>
                  <td class="mono" dir="ltr">{{ c.customer_code }}</td>
                  <td>{{ c.full_name }}</td>
                  <td>{{ c.company_name || '—' }}</td>
                  <td class="mono" dir="ltr">{{ c.email || '—' }}</td>
                  <td class="mono" dir="ltr">{{ c.phone ? i18n.num(c.phone) : '—' }}</td>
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
export class CustomerControlPage {
  i18n = inject(I18n);
  private api = inject(Api);

  readonly pageSize = PAGE_SIZE;
  rows = signal<Customer[]>([]);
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
    this.api.get<Paged<Customer>>('customers/', {
      search: this.search.trim(),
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

  goPage(p: number): void { this.page.set(p); this.loadPreview(); }

  download(format: 'xlsx' | 'txt' | 'pdf', lang: 'fa' | 'en'): void {
    const filename = format === 'pdf'
      ? `customers-report-${lang}.pdf`
      : `customers-report.${format}`;
    this.api.download('reports/customers/', {
      format,
      lang,
      active_only: this.activeOnly ? true : undefined,
      date_from: this.dateFrom,
      date_to: this.dateTo,
      search: this.search.trim(),
    }, filename);
  }
}

/** ترافیک مشتری — pick a customer, see the traffic chart + summary. */
@Component({
  selector: 'app-customer-traffic-page',
  standalone: true,
  imports: [FormsModule, Icon, ChartCard],
  template: `
    <div class="page">
      <div class="page-head">
        <span class="head-icon"><app-icon name="customer-traffic" [size]="26" /></span>
        <h1>{{ i18n.d('customerTraffic') }}</h1>
      </div>

      <section class="card" style="margin-bottom:16px">
        <div class="field" style="max-width:420px">
          <label>{{ i18n.t('انتخاب مشتری', 'Select customer') }}</label>
          <select class="input" [ngModel]="selectedId()" (ngModelChange)="onSelect($event)">
            <option [ngValue]="null">{{ i18n.t('مشتری را انتخاب کنید', 'Choose a customer') }}</option>
            @for (c of customers(); track c.id) {
              <option [ngValue]="c.id">{{ c.full_name }} ({{ c.customer_code }})</option>
            }
          </select>
        </div>
      </section>

      @if (selected(); as c) {
        <div class="stat-grid" style="margin-bottom:16px">
          <div class="card stat-card">
            <span class="muted">{{ i18n.t('شناسه مشتری', 'Customer code') }}</span>
            <div class="value mono" dir="ltr">{{ c.customer_code }}</div>
          </div>
          <div class="card stat-card">
            <span class="muted">{{ i18n.t('نام و نام خانوادگی', 'Full name') }}</span>
            <div class="value">{{ c.full_name }}</div>
          </div>
          <div class="card stat-card">
            <span class="muted">{{ i18n.t('نام شرکت', 'Company name') }}</span>
            <div class="value">{{ c.company_name || '—' }}</div>
          </div>
          <div class="card stat-card">
            <span class="muted">{{ i18n.t('ایمیل', 'Email') }}</span>
            <div class="value mono" dir="ltr">{{ c.email || '—' }}</div>
          </div>
          <div class="card stat-card">
            <span class="muted">{{ i18n.t('شماره همراه', 'Phone') }}</span>
            <div class="value mono" dir="ltr">{{ c.phone ? i18n.num(c.phone) : '—' }}</div>
          </div>
        </div>

        <app-chart-card [title]="chartTitle()" icon="customer-traffic"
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
          <div class="empty">{{ i18n.t('برای مشاهده نمودار ترافیک، یک مشتری انتخاب کنید.', 'Select a customer to view the traffic chart.') }}</div>
        </section>
      }
    </div>`,
})
export class CustomerTrafficPage {
  i18n = inject(I18n);
  private api = inject(Api);

  customers = signal<Customer[]>([]);
  selected = signal<Customer | null>(null);
  labels = signal<string[]>([]);
  series = signal<{ name: string; data: number[] }[]>([]);
  kind = signal<ChartKind>('area');
  range = signal('30d');
  chartLoading = signal(false);

  selectedId = signal<number | null>(null);

  constructor() {
    this.api.get<Paged<Customer>>('customers/', { page_size: 100 }).subscribe({
      next: (res) => {
        this.customers.set(res.results);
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

  chartTitle(): string {
    const c = this.selected();
    return c
      ? `${this.i18n.t('ترافیک مشتری', 'Customer traffic')} — ${c.full_name}`
      : this.i18n.d('customerTraffic');
  }

  onSelect(id: number | null): void {
    this.selectedId.set(id);
    this.selected.set(this.customers().find((c) => c.id === id) ?? null);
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
    this.api.get<ChartData>('stats/charts/', { kind: 'total', customer: id, range: this.range() }).subscribe({
      next: (res) => {
        this.labels.set(res.labels ?? []);
        this.series.set(res.series ?? []);
        this.chartLoading.set(false);
      },
      error: () => { this.labels.set([]); this.series.set([]); this.chartLoading.set(false); },
    });
  }
}
