import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, ApiError, Paged, Toasts } from '../core/api';
import { I18n } from '../core/i18n';
import { panelDateIso, panelEndOfDayIso } from '../core/jalali';
import { Icon } from '../shared/icon';
import { DatePicker } from '../shared/date-picker';
import { ConfirmDelete, Modal, Pager } from '../shared/ui';

interface ApiRole { id: number; name: string; permissions: string[] }
interface ApiKey {
  id: number; name: string; key: string; status: 'forever' | 'expires';
  expires_at: string | null; role: number; role_name?: string; last_used_at: string | null;
}

export const API_PERMISSIONS: { code: string; fa: string; en: string }[] = [
  { code: 'customers.read', fa: 'مشاهده مشتریان', en: 'Read customers' },
  { code: 'customers.write', fa: 'ایجاد و ویرایش مشتریان', en: 'Create and edit customers' },
  { code: 'services.read', fa: 'مشاهده سرویس‌ها و لیست دستگاه‌ها و پایشگرهای ترافیک', en: 'Read services and list devices and traffic monitors' },
  { code: 'services.write', fa: 'ایجاد و ویرایش سرویس‌ها، تمدید و اصلاح تاریخ پایان دوره', en: 'Create and edit services, renew and update the period end date' },
  { code: 'services.add_traffic', fa: 'افزودن ترافیک به سرویس', en: 'Add traffic to a service' },
  { code: 'services.control', fa: 'محدودسازی، مسدودسازی، رفع محدودی، رفع مسدودی و پایان‌یافته کردن سرویس', en: 'Limit, block, unlimit, unblock and end services' },
  { code: 'charts.read', fa: 'مشاهده داده نمودارها (فقط برای GET /api/v1/charts/؛ برای مصرف سرویس لازم نیست)', en: 'Read chart data (only for GET /api/v1/charts/; not required for service usage)' },
  { code: 'purchases.read', fa: 'مشاهده خریدهای ترافیک', en: 'Read traffic purchases' },
];

function copyText(text: string, toasts: Toasts, i18n: I18n): void {
  void navigator.clipboard.writeText(text).then(
    () => toasts.ok(i18n.t('کپی شد.', 'Copied.')),
    () => toasts.err(i18n.t('کپی انجام نشد.', 'Copy failed.')),
  );
}

@Component({
  selector: 'app-api-keys-page', standalone: true,
  imports: [FormsModule, Icon, Modal, ConfirmDelete, Pager, DatePicker],
  template: `
  <section class="page">
    <div class="page-head">
      <span class="head-icon"><app-icon name="api-keys" [size]="26" /></span>
      <div style="flex:1;min-width:160px">
        <h1>{{ i18n.d('apiKeys') }}</h1>
        <p class="muted">{{ i18n.t('کلید وب‌سرویس به‌صورت توکن Bearer در هدر Authorization ارسال می‌شود.', 'The web-service key is sent as a Bearer token in the Authorization header.') }}</p>
      </div>
      <button type="button" class="btn btn-primary" (click)="openAdd()"><app-icon name="plus" [size]="18" />{{ i18n.d('add') }}</button>
    </div>

    <div class="card">
      <div class="toolbar">
        <input class="input" [placeholder]="i18n.d('search')" [value]="search"
               (input)="search = $any($event.target).value; page = 1; load()">
        <select class="input" [value]="statusFilter" (change)="statusFilter = $any($event.target).value; page = 1; load()"
                [attr.aria-label]="i18n.t('وضعیت', 'Status')">
          <option value="">{{ i18n.t('همه وضعیت‌ها', 'All statuses') }}</option>
          <option value="forever">{{ i18n.t('جاودانه', 'Forever') }}</option>
          <option value="expires">{{ i18n.t('دارای تاریخ انقضا', 'Has expiry date') }}</option>
        </select>
        <select class="input" [value]="roleFilter" (change)="roleFilter = $any($event.target).value; page = 1; load()"
                [attr.aria-label]="i18n.t('نقش وب‌سرویس', 'Web service role')">
          <option value="">{{ i18n.t('همه نقش‌ها', 'All roles') }}</option>
          @for (r of roles(); track r.id) { <option [value]="r.id">{{ r.name }}</option> }
        </select>
      </div>

      @if (loading() && !rows().length) { <p class="empty">{{ i18n.d('loading') }}</p> }
      @else if (!rows().length) { <p class="empty">{{ i18n.d('noData') }}</p> }
      @else {
        <div class="table-wrap"><table class="tbl">
          <thead><tr>
            <th>{{ i18n.t('نام کلید', 'Key name') }}</th>
            <th>{{ i18n.t('کلید وب‌سرویس', 'Web service key') }}</th>
            <th>{{ i18n.t('وضعیت', 'Status') }}</th>
            <th>{{ i18n.t('نقش وب‌سرویس', 'Web service role') }}</th>
            <th>{{ i18n.t('آخرین استفاده', 'Last used') }}</th>
            <th>{{ i18n.d('operations') }}</th>
          </tr></thead>
          <tbody>
            @for (row of rows(); track row.id) {
              <tr>
                <td class="mono" dir="ltr">{{ row.name }}</td>
                <td>
                  <span style="display:inline-flex;align-items:center;gap:6px;max-width:100%">
                    <span class="mono" dir="ltr" style="word-break:break-all">{{ row.key }}</span>
                    <button type="button" class="btn btn-sm icon-btn" (click)="copy(row.key)"
                            [attr.aria-label]="i18n.t('کپی کلید', 'Copy key')"><app-icon name="copy" [size]="16" /></button>
                  </span>
                </td>
                <td>
                  @if (row.status === 'forever') { <span class="badge ok">{{ i18n.t('جاودانه', 'Forever') }}</span> }
                  @else {
                    <span class="badge warn">{{ i18n.t('دارای تاریخ انقضا', 'Expires') }}</span>
                    <div class="muted">{{ i18n.date(row.expires_at) }}</div>
                  }
                </td>
                <td>{{ row.role_name || roleName(row.role) }}</td>
                <td>{{ i18n.date(row.last_used_at) }}</td>
                <td><div class="ops">
                  <button type="button" class="btn btn-sm icon-btn" (click)="openEdit(row)"
                          [attr.aria-label]="i18n.d('edit')"><app-icon name="edit" [size]="17" /></button>
                  <button type="button" class="btn btn-sm icon-btn" (click)="deleting.set(row)"
                          [attr.aria-label]="i18n.d('remove')"><app-icon name="trash" [size]="17" /></button>
                </div></td>
              </tr>
            }
          </tbody>
        </table></div>
        <app-pager [page]="page" [count]="count()" [pageSize]="pageSize" (pageChange)="page = $event; load()" />
      }
    </div>

    <app-modal [open]="formOpen()" [title]="editing() ? i18n.t('ویرایش کلید', 'Edit key') : i18n.t('افزودن کلید', 'Add key')"
               (close)="formOpen.set(false)">
      <form (ngSubmit)="save()">
        <div class="form-grid">
          <div class="field">
            <label>{{ i18n.t('نام کلید (انگلیسی)', 'Key name (English)') }}</label>
            <input class="input" dir="ltr" [(ngModel)]="form.name" name="name" required
                   pattern="[A-Za-z0-9 _\\-]+" [class.invalid]="!!errors()['name']" autocomplete="off">
            @if (errors()['name']) { <span class="field-error">{{ errors()['name'][0] }}</span> }
          </div>
          <div class="field">
            <label>{{ i18n.t('نقش وب‌سرویس', 'Web service role') }}</label>
            <select class="input" [(ngModel)]="form.role" name="role" required [class.invalid]="!!errors()['role']">
              <option [ngValue]="null">{{ i18n.t('انتخاب کنید', 'Select') }}</option>
              @for (r of roles(); track r.id) { <option [ngValue]="r.id">{{ r.name }}</option> }
            </select>
            @if (errors()['role']) { <span class="field-error">{{ errors()['role'][0] }}</span> }
          </div>
          <div class="field">
            <label>{{ i18n.t('تاریخ انقضا (اختیاری؛ خالی یعنی جاودانه)', 'Expiry date (optional; empty means forever)') }}</label>
            <app-date-picker [value]="form.expires_at" [invalid]="!!errors()['expires_at']"
                             (valueChange)="form.expires_at = $event"></app-date-picker>
            @if (errors()['expires_at']) { <span class="field-error">{{ errors()['expires_at'][0] }}</span> }
          </div>
        </div>
        <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:20px;flex-wrap:wrap">
          <button type="button" class="btn" (click)="formOpen.set(false)">{{ i18n.d('cancel') }}</button>
          <button type="submit" class="btn btn-primary" [disabled]="busy() || !form.name.trim() || form.role === null">
            <app-icon name="check" [size]="18" />{{ i18n.d('save') }}
          </button>
        </div>
      </form>
    </app-modal>

    <app-confirm-delete [open]="!!deleting()" [expected]="deleting()?.name ?? ''" [busy]="busy()"
                        (close)="deleting.set(null)" (confirm)="remove()" />
  </section>`,
})
export class ApiKeysPage implements OnInit {
  i18n = inject(I18n);
  private api = inject(Api);
  private toasts = inject(Toasts);
  rows = signal<ApiKey[]>([]);
  roles = signal<ApiRole[]>([]);
  count = signal(0);
  loading = signal(true);
  busy = signal(false);
  formOpen = signal(false);
  editing = signal<ApiKey | null>(null);
  deleting = signal<ApiKey | null>(null);
  errors = signal<Record<string, string[]>>({});
  search = ''; statusFilter = ''; roleFilter = '';
  page = 1; pageSize = 20;
  form: { name: string; role: number | null; expires_at: string } = { name: '', role: null, expires_at: '' };

  ngOnInit(): void {
    this.api.get<Paged<ApiRole>>('api-roles/', { page_size: 200 }).subscribe({
      next: (r) => this.roles.set(r.results), error: () => undefined,
    });
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.api.get<Paged<ApiKey>>('api-keys/', {
      search: this.search, status: this.statusFilter, role: this.roleFilter,
      page: this.page, page_size: this.pageSize,
    }).subscribe({
      next: (r) => { this.rows.set(r.results); this.count.set(r.count); this.loading.set(false); },
      error: () => this.loading.set(false),
    });
  }

  roleName(id: number): string { return this.roles().find((r) => r.id === id)?.name ?? '—'; }
  copy(key: string): void { copyText(key, this.toasts, this.i18n); }

  openAdd(): void {
    this.editing.set(null); this.errors.set({});
    this.form = { name: '', role: null, expires_at: '' };
    this.formOpen.set(true);
  }

  openEdit(row: ApiKey): void {
    this.editing.set(row); this.errors.set({});
    this.form = {
      name: row.name, role: row.role,
      expires_at: row.expires_at ? panelDateIso(row.expires_at) : '',
    };
    this.formOpen.set(true);
  }

  save(): void {
    if (this.busy() || this.form.role === null) return;
    this.busy.set(true); this.errors.set({});
    const body: Record<string, unknown> = { name: this.form.name.trim(), role: this.form.role };
    if (this.form.expires_at) body['expires_at'] = panelEndOfDayIso(this.form.expires_at);
    else if (this.editing()) body['expires_at'] = null;
    const req = this.editing()
      ? this.api.patch<ApiKey>(`api-keys/${this.editing()!.id}/`, body)
      : this.api.post<ApiKey>('api-keys/', body);
    req.subscribe({
      next: () => {
        this.busy.set(false); this.formOpen.set(false);
        this.toasts.ok(this.i18n.t('ذخیره شد.', 'Saved.')); this.load();
      },
      error: (e: ApiError) => { this.busy.set(false); this.errors.set(e.fields ?? {}); },
    });
  }

  remove(): void {
    const row = this.deleting();
    if (!row || this.busy()) return;
    this.busy.set(true);
    this.api.delete(`api-keys/${row.id}/`, { confirm_name: row.name }).subscribe({
      next: () => {
        this.busy.set(false); this.deleting.set(null);
        this.toasts.ok(this.i18n.t('حذف شد.', 'Deleted.')); this.load();
      },
      error: () => this.busy.set(false),
    });
  }
}

@Component({
  selector: 'app-api-roles-page', standalone: true,
  imports: [FormsModule, Icon, Modal, ConfirmDelete, Pager],
  template: `
  <section class="page">
    <div class="page-head">
      <span class="head-icon"><app-icon name="api-roles" [size]="26" /></span>
      <div style="flex:1;min-width:160px"><h1>{{ i18n.d('apiRoles') }}</h1></div>
      <button type="button" class="btn btn-primary" (click)="openAdd()"><app-icon name="plus" [size]="18" />{{ i18n.d('add') }}</button>
    </div>
    <div class="card">
      <div class="toolbar">
        <input class="input" [placeholder]="i18n.d('search')" [value]="search"
               (input)="search = $any($event.target).value; page = 1; load()">
        <select class="input" [value]="permFilter" (change)="permFilter = $any($event.target).value; page = 1; load()"
                [attr.aria-label]="i18n.t('دسترسی', 'Permission')">
          <option value="">{{ i18n.t('همه دسترسی‌ها', 'All permissions') }}</option>
          @for (p of permissions; track p.code) { <option [value]="p.code">{{ i18n.t(p.fa, p.en) }}</option> }
        </select>
      </div>
      @if (loading() && !rows().length) { <p class="empty">{{ i18n.d('loading') }}</p> }
      @else if (!rows().length) { <p class="empty">{{ i18n.d('noData') }}</p> }
      @else {
        <div class="table-wrap"><table class="tbl">
          <thead><tr>
            <th>{{ i18n.t('نام نقش', 'Role name') }}</th>
            <th>{{ i18n.t('دسترسی‌ها', 'Permissions') }}</th>
            <th>{{ i18n.d('operations') }}</th>
          </tr></thead>
          <tbody>
            @for (row of rows(); track row.id) {
              <tr>
                <td>{{ row.name }}</td>
                <td><div style="display:flex;gap:6px;flex-wrap:wrap">
                  @for (code of row.permissions; track code) {
                    <span class="badge">{{ permLabel(code) }}</span>
                  } @empty { <span class="muted">—</span> }
                </div></td>
                <td><div class="ops">
                  <button type="button" class="btn btn-sm icon-btn" (click)="openEdit(row)"
                          [attr.aria-label]="i18n.d('edit')"><app-icon name="edit" [size]="17" /></button>
                  <button type="button" class="btn btn-sm icon-btn" (click)="deleting.set(row)"
                          [attr.aria-label]="i18n.d('remove')"><app-icon name="trash" [size]="17" /></button>
                </div></td>
              </tr>
            }
          </tbody>
        </table></div>
        <app-pager [page]="page" [count]="count()" [pageSize]="pageSize" (pageChange)="page = $event; load()" />
      }
    </div>

    <app-modal [open]="formOpen()" [title]="editing() ? i18n.t('ویرایش نقش وب‌سرویس', 'Edit web service role') : i18n.t('افزودن نقش وب‌سرویس', 'Add web service role')"
               (close)="formOpen.set(false)">
      <form (ngSubmit)="save()">
        <div class="field">
          <label>{{ i18n.t('نام نقش', 'Role name') }}</label>
          <input class="input" [(ngModel)]="form.name" name="name" required
                 [class.invalid]="!!errors()['name']" autocomplete="off">
          @if (errors()['name']) { <span class="field-error">{{ errors()['name'][0] }}</span> }
        </div>
        <div class="field" style="margin-top:16px">
          <label>{{ i18n.t('دسترسی‌ها', 'Permissions') }}</label>
          <div style="display:grid;gap:10px">
            @for (p of permissions; track p.code) {
              <label class="check">
                <input type="checkbox" [checked]="form.permissions.includes(p.code)"
                       (change)="toggle(p.code, $any($event.target).checked)">
                <span>{{ i18n.t(p.fa, p.en) }} <span class="muted mono" dir="ltr">({{ p.code }})</span></span>
              </label>
            }
          </div>
          @if (errors()['permissions']) { <span class="field-error">{{ errors()['permissions'][0] }}</span> }
        </div>
        <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:20px;flex-wrap:wrap">
          <button type="button" class="btn" (click)="formOpen.set(false)">{{ i18n.d('cancel') }}</button>
          <button type="submit" class="btn btn-primary" [disabled]="busy() || !form.name.trim()">
            <app-icon name="check" [size]="18" />{{ i18n.d('save') }}
          </button>
        </div>
      </form>
    </app-modal>

    <app-confirm-delete [open]="!!deleting()" [expected]="deleting()?.name ?? ''" [busy]="busy()"
                        (close)="deleting.set(null)" (confirm)="remove()" />
  </section>`,
})
export class ApiRolesPage implements OnInit {
  i18n = inject(I18n);
  private api = inject(Api);
  private toasts = inject(Toasts);
  readonly permissions = API_PERMISSIONS;
  rows = signal<ApiRole[]>([]);
  count = signal(0);
  loading = signal(true);
  busy = signal(false);
  formOpen = signal(false);
  editing = signal<ApiRole | null>(null);
  deleting = signal<ApiRole | null>(null);
  errors = signal<Record<string, string[]>>({});
  search = ''; permFilter = '';
  page = 1; pageSize = 20;
  form: { name: string; permissions: string[] } = { name: '', permissions: [] };

  ngOnInit(): void { this.load(); }

  load(): void {
    this.loading.set(true);
    this.api.get<Paged<ApiRole>>('api-roles/', {
      search: this.search, permission: this.permFilter, page: this.page, page_size: this.pageSize,
    }).subscribe({
      next: (r) => { this.rows.set(r.results); this.count.set(r.count); this.loading.set(false); },
      error: () => this.loading.set(false),
    });
  }

  permLabel(code: string): string {
    const p = API_PERMISSIONS.find((x) => x.code === code);
    return p ? this.i18n.t(p.fa, p.en) : code;
  }

  toggle(code: string, on: boolean): void {
    this.form.permissions = on
      ? [...this.form.permissions, code]
      : this.form.permissions.filter((c) => c !== code);
  }

  openAdd(): void {
    this.editing.set(null); this.errors.set({});
    this.form = { name: '', permissions: [] };
    this.formOpen.set(true);
  }

  openEdit(row: ApiRole): void {
    this.editing.set(row); this.errors.set({});
    this.form = { name: row.name, permissions: [...row.permissions] };
    this.formOpen.set(true);
  }

  save(): void {
    if (this.busy()) return;
    this.busy.set(true); this.errors.set({});
    const body = { name: this.form.name.trim(), permissions: this.form.permissions };
    const req = this.editing()
      ? this.api.patch<ApiRole>(`api-roles/${this.editing()!.id}/`, body)
      : this.api.post<ApiRole>('api-roles/', body);
    req.subscribe({
      next: () => {
        this.busy.set(false); this.formOpen.set(false);
        this.toasts.ok(this.i18n.t('ذخیره شد.', 'Saved.')); this.load();
      },
      error: (e: ApiError) => { this.busy.set(false); this.errors.set(e.fields ?? {}); },
    });
  }

  remove(): void {
    const row = this.deleting();
    if (!row || this.busy()) return;
    this.busy.set(true);
    this.api.delete(`api-roles/${row.id}/`, { confirm_name: row.name }).subscribe({
      next: () => {
        this.busy.set(false); this.deleting.set(null);
        this.toasts.ok(this.i18n.t('حذف شد.', 'Deleted.')); this.load();
      },
      error: () => this.busy.set(false),
    });
  }
}

/* ------------------------------ API docs ------------------------------ */

interface Endpoint {
  id: string; method: 'GET' | 'POST' | 'PATCH'; path: string; permission: string;
  titleFa: string; titleEn: string; descFa: string; descEn: string;
  request: Record<string, unknown> | null; response: unknown;
}

const BASE = 'https://panel.example.com/api/v1/';
const TOKEN = 'YOUR_TOKEN';

const ENDPOINTS: Endpoint[] = [
  {
    id: 'list-devices', method: 'GET', path: 'devices/?search=&page=1&page_size=20', permission: 'services.read',
    titleFa: 'لیست دستگاه‌ها', titleEn: 'List devices',
    descFa: 'لیست دستگاه‌ها به‌صورت فقط‌خواندنی و صفحه‌بندی‌شده؛ شناسه عددی دستگاه برای فیلد device در افزودن سرویس از همین لیست گرفته می‌شود. هر ردیف فقط شناسه، نام، مدل، نام میزبان و نسخه سیستم‌عامل دارد و آی‌پی، اطلاعات SSH و رمز دستگاه هرگز برگردانده نمی‌شود.',
    descEn: 'Lists devices read-only and paginated; the numeric device id for the device field of create-service comes from this list. Every row carries only the id, name, model, hostname and OS version, and the device IP, SSH details and password are never returned.',
    request: null,
    response: { count: 1, next: null, previous: null, results: [{ id: 1, name: 'core1', model: 'CISCO7606', hostname: 'Router1', os_version: 'IOS 15.2(4)S7' }] },
  },
  {
    id: 'list-monitors', method: 'GET', path: 'monitors/?search=&page=1&page_size=20', permission: 'services.read',
    titleFa: 'لیست پایشگرهای ترافیک', titleEn: 'List traffic monitors',
    descFa: 'لیست پایشگرهای ترافیک به‌صورت فقط‌خواندنی و صفحه‌بندی‌شده؛ شناسه عددی پایشگر برای فیلد monitor در افزودن سرویس از همین لیست گرفته می‌شود. هر ردیف فقط شناسه، نام دستگاه پایشگر، بازه جمع‌آوری و وضعیت آخرین تست و جمع‌آوری دارد و آی‌پی و دامنه سرور NfSen و کلید آن هرگز برگردانده نمی‌شود. پایشگر در مدل داده به دستگاه وصل نیست: فیلد device_name فقط برچسب نام منبع NfSen است و پایشگر برای هر سرویس جدا و مستقل از دستگاه انتخاب می‌شود، پس پایشگری را انتخاب کنید که device_name آن با نام منبع NfSen روتر یکی باشد.',
    descEn: 'Lists traffic monitors read-only and paginated; the numeric monitor id for the monitor field of create-service comes from this list. Every row carries only the id, monitor device name, collection interval and last test and collection status, and the NfSen server IP and domain and its key are never returned. A monitor is not linked to a device in the data model: device_name is only the NfSen source name label, and the monitor is selected separately for each service, independently of the device, so pick the monitor whose device_name matches the router NfSen source name.',
    request: null,
    response: { count: 1, next: null, previous: null, results: [{ id: 1, device_name: 'Cisco7606', collect_interval_minutes: 5, last_test_ok: true, last_collected_at: '2026-12-22T10:00:00+03:30' }] },
  },
  {
    id: 'create-customer', method: 'POST', path: 'customers/', permission: 'customers.write',
    titleFa: 'ایجاد مشتری', titleEn: 'Create customer',
    descFa: 'یک مشتری جدید از راه دور ایجاد می‌کند. شناسه مشتری توسط شما تعیین می‌شود و باید یکتا باشد.',
    descEn: 'Creates a new customer remotely. The customer code is chosen by you and must be unique.',
    request: { customer_code: 'CUST-1001', full_name: 'Ali Rezaei', company_name: '', email: 'ali@example.com', phone: '09120000000' },
    response: { id: 1, customer_code: 'CUST-1001', full_name: 'Ali Rezaei', company_name: '', email: 'ali@example.com', phone: '09120000000' },
  },
  {
    id: 'list-customers', method: 'GET', path: 'customers/?search=&page=1&page_size=20', permission: 'customers.read',
    titleFa: 'لیست مشتریان', titleEn: 'List customers',
    descFa: 'لیست مشتریان با جستجو و صفحه‌بندی. پارامترهای search و page و page_size و ordering پشتیبانی می‌شوند.',
    descEn: 'Lists customers with search and pagination. Supports search, page, page_size and ordering parameters.',
    request: null,
    response: { count: 1, next: null, previous: null, results: [{ id: 1, customer_code: 'CUST-1001', full_name: 'Ali Rezaei', company_name: '', email: 'ali@example.com', phone: '09120000000' }] },
  },
  {
    id: 'customer-exists', method: 'GET', path: 'customers/exists/?customer_code=CUST-1001', permission: 'customers.read',
    titleFa: 'بررسی وجود مشتری', titleEn: 'Check if a customer exists',
    descFa: 'وجود مشتری در سیستم را با دقیقاً یکی از پارامترهای customer_code یا email یا phone بررسی می‌کند؛ اگر هیچ‌کدام یا بیش از یکی فرستاده شود خطای 400 برمی‌گردد. در پاسخ، exists مشخص می‌کند مشتری هست یا نه و customer فقط شناسه عددی، شناسه مشتری و نام و نام خانوادگی را دارد یا null است؛ ایمیل و شماره همراه هرگز برگردانده نمی‌شود. جستجوی ایمیل به بزرگی و کوچکی حروف حساس نیست و در شماره همراه رقم‌های فارسی و فاصله نادیده گرفته می‌شود. دقیق‌تر: هنگام ایجاد مشتری، شماره همراه دقیقاً همان‌طور که داده شده ذخیره می‌شود و هنگام ذخیره هیچ نرمال‌سازی نمی‌شود؛ بررسی وجود، هم شماره ذخیره‌شده و هم شماره پرسیده‌شده را نرمال می‌کند (رقم‌های فارسی و عربی به رقم لاتین تبدیل و فاصله‌ها حذف می‌شوند) و بعد آن‌ها را دقیقاً مقایسه می‌کند.',
    descEn: 'Checks whether a customer exists in the system using exactly one of the customer_code, email or phone parameters; sending none or more than one returns a 400 error. In the response, exists says whether the customer is present and customer carries only the numeric id, customer code and full name, or is null; the email and phone are never returned. Email matching is case-insensitive, and Persian digits and spaces in the phone number are ignored. Precisely: when a customer is created, the phone is stored exactly as given, with no normalization on save; the exists check normalizes both the stored and the queried phone (Persian and Arabic digits become Latin digits and spaces are removed) and then compares them exactly.',
    request: null,
    response: { exists: true, customer: { id: 1, customer_code: 'CUST-1001', full_name: 'Ali Rezaei' } },
  },
  {
    id: 'edit-customer', method: 'PATCH', path: 'customers/CUST-1001/', permission: 'customers.write',
    titleFa: 'ویرایش مشتری', titleEn: 'Edit customer',
    descFa: 'اطلاعات مشتری را با شناسه مشتری ویرایش می‌کند. فقط فیلدهای ارسالی تغییر می‌کنند.',
    descEn: 'Edits a customer by customer code. Only the fields you send are changed.',
    request: { full_name: 'Ali Rezaei', email: 'ali.new@example.com', phone: '09120000000' },
    response: { id: 1, customer_code: 'CUST-1001', full_name: 'Ali Rezaei', company_name: '', email: 'ali.new@example.com', phone: '09120000000' },
  },
  {
    id: 'create-service', method: 'POST', path: 'services/', permission: 'services.write',
    titleFa: 'ایجاد سرویس', titleEn: 'Create service',
    descFa: 'سرویس جدید ایجاد می‌کند و عملیات ایجاد اولیه روی دستگاه اجرا می‌شود؛ اگر آن عملیات خطا بدهد سرویس ساخته نمی‌شود. نام سرور اختصاصی حتماً انگلیسی است. حجم ترافیک دوره با monthly_traffic_gb بر حسب GiB یا monthly_traffic_bytes بر حسب بایت داده می‌شود. شناسه عددی دستگاه از لیست دستگاه‌ها (GET /api/v1/devices/) و شناسه عددی پایشگر از لیست پایشگرهای ترافیک (GET /api/v1/monitors/) گرفته می‌شود. reset_mode یکی از jalali_monthly (ریست روز اول ماه شمسی)، billing (ریست دقیقاً سر ends_at) یا none (بدون ریست خودکار) است؛ فقط در billing هر دو تاریخ starts_at و ends_at الزامی‌اند. در دو حالت jalali_monthly و none، فیلد ends_at اختیاری است و می‌تواند خالی باشد؛ اگر خالی باشد مسدودی خودکار پایان دوره وجود ندارد و اگر ends_at ثبت شده باشد، در هر سه حالت اگر تمدیدی ثبت نشده باشد سرویس سر ends_at خودکار مسدود می‌شود. فیلد customer شناسه عددی داخلی مشتری است (شناسه‌ای که از GET /api/v1/customers/ یا از بررسی وجود مشتری می‌آید)، نه customer_code؛ شناسه customer_code در آدرس‌ها، فیلترها، بررسی وجود و نمودارها به کار می‌رود. فیلد customer اختیاری است و می‌تواند null باشد، ولی device و monitor شناسه عددی الزامی‌اند. پایشگر در مدل داده به دستگاه وصل نیست: فیلد device_name آن فقط برچسب نام منبع NfSen است و پایشگر برای هر سرویس جدا و مستقل از دستگاه انتخاب می‌شود، پس پایشگری را انتخاب کنید که device_name آن با نام منبع NfSen روتر یکی باشد.',
    descEn: 'Creates a new service and runs the initial operation on the device; if that operation fails the service is not created. The dedicated server name must be English. The period traffic quota is monthly_traffic_gb in GiB or monthly_traffic_bytes in bytes. The numeric device id comes from the device list (GET /api/v1/devices/) and the numeric monitor id from the traffic monitor list (GET /api/v1/monitors/). reset_mode is jalali_monthly (reset on the 1st of the Jalali month), billing (reset exactly at ends_at) or none (never auto-reset), and only billing requires both starts_at and ends_at. In jalali_monthly and none modes, ends_at is optional and may be empty; when it is empty there is no automatic end-of-period block, and when ends_at is set, in all three modes the service is blocked automatically at ends_at if no renewal is registered. The customer field is the numeric internal customer id (the id from GET /api/v1/customers/ or from the exists check), never the customer_code; customer_code is used in URLs, filters, the exists check and charts. The customer field is optional and may be null, while device and monitor are required numeric ids. A monitor is not linked to a device in the data model: its device_name is only the NfSen source name label, and the monitor is selected separately for each service, independently of the device, so pick the monitor whose device_name matches the router NfSen source name.',
    request: {
      service_code: 'SRV-2001', server_name: 'server-01', customer: 1,
      ip_addresses: '192.168.1.10/24', interface_type: 'Port-channel', interface_name: '2.1351',
      bandwidth_mbps: 1000, monthly_traffic_gb: 1024, traffic_calc: 'both',
      device: 1, monitor: 1, reset_mode: 'billing',
      starts_at: '2026-12-22T10:00:00+03:30', ends_at: '2027-01-21T10:00:00+03:30',
    },
    response: {
      id: 1, service_code: 'SRV-2001', server_name: 'server-01', status: 'active',
      monthly_traffic_gb: 1024, used_bytes: 0, used_display: { value: 0, unit: 'B' },
      remaining_bytes: 1099511627776, remaining_display: { value: 1, unit: 'TiB' },
      percent_used: 0, reset_mode: 'billing',
      starts_at: '2026-12-22T10:00:00+03:30', ends_at: '2027-01-21T10:00:00+03:30',
      next_starts_at: null, next_ends_at: null, expiry_blocked: false,
    },
  },
  {
    id: 'list-services', method: 'GET', path: 'services/?search=&page=1&page_size=20', permission: 'services.read',
    titleFa: 'لیست سرویس‌ها', titleEn: 'List services',
    descFa: 'لیست سرویس‌ها با جستجو، صفحه‌بندی و فیلتر status و customer. وضعیت‌ها active و limited و blocked و inactive و ended و deleted هستند و پاک‌شده‌ها فقط با status=deleted دیده می‌شوند. مصرف و باقی‌مانده جدا گزارش می‌شوند.',
    descEn: 'Lists services with search, pagination and status/customer filters. The statuses are active, limited, blocked, inactive, ended and deleted, and deleted services appear only with status=deleted. Used and remaining traffic are reported separately.',
    request: null,
    response: { count: 1, next: null, previous: null, results: [{ id: 1, service_code: 'SRV-2001', server_name: 'server-01', status: 'active', used_bytes: 0, used_display: { value: 0, unit: 'B' }, remaining_bytes: 1099511627776, remaining_display: { value: 1, unit: 'TiB' }, percent_used: 0, reset_mode: 'billing', starts_at: '2026-12-22T10:00:00+03:30', ends_at: '2027-01-21T10:00:00+03:30' }] },
  },
  {
    id: 'service-usage', method: 'GET', path: 'services/SRV-2001/usage/', permission: 'services.read',
    titleFa: 'مصرف سرویس', titleEn: 'Service usage',
    descFa: 'مقدار مصرف یک سرویس را متمرکز برمی‌گرداند: حجم دوره، ترافیک اضافه، مجموع، مصرف‌شده و باقی‌مانده بر حسب بایت و GiB و درصد مصرف، با دسترسی مشاهده سرویس‌ها. داده نموداری همین سرویس با متد نمودار و شناسه سرویس و دسترسی مشاهده داده نمودارها گرفته می‌شود. متد GET /api/v1/services/{service_code}/usage/ فقط دسترسی services.read را لازم دارد؛ دسترسی charts.read فقط برای GET /api/v1/charts/ است و برای مصرف لازم نیست.',
    descEn: 'Returns one service usage as a focused object: period quota, extra traffic, total, used and remaining in bytes and GiB, plus percent used, under the read-services permission. Chart data for the same service comes from the charts method with the service code under the read-chart-data permission. GET /api/v1/services/{service_code}/usage/ requires only the services.read permission; charts.read is only for GET /api/v1/charts/ and is not required for usage.',
    request: null,
    response: { service_code: 'SRV-2001', status: 'active', traffic_calc: 'both', monthly_traffic_bytes: 1099511627776, monthly_traffic_gb: 1024, extra_traffic_bytes: 0, extra_traffic_gb: 0, total_bytes: 1099511627776, total_gb: 1024, used_bytes: 0, used_gb: 0, remaining_bytes: 1099511627776, remaining_gb: 1024, percent_used: 0, reset_mode: 'billing', starts_at: '2026-12-22T10:00:00+03:30', ends_at: '2027-01-21T10:00:00+03:30' },
  },
  {
    id: 'edit-service', method: 'PATCH', path: 'services/SRV-2001/', permission: 'services.write',
    titleFa: 'ویرایش سرویس', titleEn: 'Edit service',
    descFa: 'سرویس را با شناسه سرویس ویرایش می‌کند و فقط فیلدهای ارسالی تغییر می‌کنند. ویرایش ends_at دوره جاری موعد ریست و مسدودی را جابه‌جا می‌کند؛ دوره بعدی فقط با متد تمدید ثبت می‌شود.',
    descEn: 'Edits a service by service code; only the fields you send are changed. Editing the current ends_at moves the due reset and block moment; the next period is registered only through the renew method.',
    request: { bandwidth_mbps: 2000, monthly_traffic_gb: 2048, ends_at: '2027-01-25T10:00:00+03:30' },
    response: { id: 1, service_code: 'SRV-2001', server_name: 'server-01', bandwidth_mbps: 2000, status: 'active' },
  },
  {
    id: 'add-traffic', method: 'POST', path: 'services/SRV-2001/add-traffic/', permission: 'services.add_traffic',
    titleFa: 'افزودن ترافیک به سرویس', titleEn: 'Add traffic to service',
    descFa: 'ترافیک به سرویس اضافه می‌شود و هر فراخوانی بدون کلید یکتایی یک خرید جدید ثبت می‌کند. مقدار با gb بر حسب GiB یا bytes بر حسب بایت داده می‌شود. سرویس مسدود، پایان‌یافته و پاک‌شده ترافیک نمی‌گیرد و خطای service_blocked برمی‌گردد. مقدار gb می‌تواند عدد اعشاری باشد، ولی bytes فقط عدد صحیح مثبت است؛ مقدار اعشاری bytes با خطای traffic_amount_invalid رد می‌شود. اگر gb و bytes هر دو با هم فرستاده شوند، برای فرستادن هر دو هیچ خطایی برگردانده نمی‌شود: gb برنده است و bytes به‌طور کامل نادیده گرفته می‌شود و هرگز اعتبارسنجی نمی‌شود، حتی اگر bytes اعشاری یا به هر شکل دیگری نامعتبر باشد. برای تلاش مجدد امن می‌توان idempotency_key ثابت فرستاد (یا هدر Idempotency-Key)؛ تکرار همان کلید با همان سرویس و مقدار، خرید قبلی را با وضعیت 200 برمی‌گرداند و چیزی اضافه نمی‌کند، پس درخواستی که تایم‌اوت خورده را می‌توان بدون خطر دوباره فرستاد. استفاده از همان کلید برای سرویس یا مقدار دیگر خطای 409 با کد idempotency_conflict می‌دهد و کلید نامعتبر خطای 400 با کد idempotency_key_invalid. بدون کلید، هر فراخوانی مثل قبل یک خرید جدید ثبت می‌کند.',
    descEn: 'Adds traffic to the service; every call without an idempotency key records a new purchase. The amount is gb in GiB or bytes in raw bytes. A blocked, ended or deleted service receives no traffic and returns a service_blocked error. The gb amount may be a decimal number, but bytes must be a positive integer only; a decimal bytes value is rejected with traffic_amount_invalid. If both gb and bytes are sent together, no error is returned for sending both: gb wins and bytes is ignored entirely and is never validated, even if bytes is decimal or otherwise invalid. For a safe retry, send a stable idempotency_key (or the Idempotency-Key header); repeating the same key with the same service and amount returns the original purchase with status 200 and adds nothing, so a timed-out request can be retried safely. Reusing the key for a different service or amount returns 409 idempotency_conflict, and an invalid key returns 400 idempotency_key_invalid. Without a key, every call records a new purchase as before.',
    request: { gb: 100, idempotency_key: 'whmcs-addon-1480' },
    response: { id: 1, service_code: 'SRV-2001', bytes: 107374182400, gb: 100, display: { value: 100, unit: 'GiB' }, source: 'api', idempotency_key: 'whmcs-addon-1480', created_at: '2026-12-22T10:00:00+03:30', applied_at: '2026-12-22T10:00:00+03:30' },
  },
  {
    id: 'limit-service', method: 'POST', path: 'services/SRV-2001/limit/', permission: 'services.control',
    titleFa: 'محدودسازی دستی سرویس', titleEn: 'Manually limit service',
    descFa: 'سرویس را دستی محدود می‌کند و شل محدودسازی همان دستگاه اجرا می‌شود؛ وضعیت فقط با موفقیت شل limited می‌شود.',
    descEn: 'Manually limits the service and runs that device limit shell; the status becomes limited only when the shell succeeds.',
    request: {},
    response: { service_code: 'SRV-2001', status: 'limited', execution_status: 'success' },
  },
  {
    id: 'block-service', method: 'POST', path: 'services/SRV-2001/block/', permission: 'services.control',
    titleFa: 'مسدودسازی دستی سرویس', titleEn: 'Manually block service',
    descFa: 'سرویس را دستی مسدود می‌کند و شل مسدودسازی همان دستگاه اجرا می‌شود؛ وضعیت فقط با موفقیت شل blocked می‌شود. مسدودی دستی با تمدید خودکار رفع نمی‌شود.',
    descEn: 'Manually blocks the service and runs that device block shell; the status becomes blocked only when the shell succeeds. A manual block is never lifted automatically by a renewal.',
    request: {},
    response: { service_code: 'SRV-2001', status: 'blocked', execution_status: 'success' },
  },
  {
    id: 'unlimit-service', method: 'POST', path: 'services/SRV-2001/unlimit/', permission: 'services.control',
    titleFa: 'رفع محدودی دستی سرویس', titleEn: 'Manually unlimit service',
    descFa: 'رفع محدودی دستی با شل رفع محدودی همان دستگاه؛ فقط برای سرویس limited است و اگر ترافیک تمام شده باشد خطای traffic_exhausted می‌دهد.',
    descEn: 'Manually unlimits with that device unlimit shell; it applies only to a limited service, and exhausted traffic returns a traffic_exhausted error.',
    request: {},
    response: { service_code: 'SRV-2001', status: 'active', execution_status: 'success' },
  },
  {
    id: 'unblock-service', method: 'POST', path: 'services/SRV-2001/unblock/', permission: 'services.control',
    titleFa: 'رفع مسدودی دستی سرویس', titleEn: 'Manually unblock service',
    descFa: 'رفع مسدودی دستی با شل رفع مسدودی همان دستگاه؛ فقط برای سرویس blocked است و اگر ترافیک تمام شده باشد خطای traffic_exhausted می‌دهد.',
    descEn: 'Manually unblocks with that device unblock shell; it applies only to a blocked service, and exhausted traffic returns a traffic_exhausted error.',
    request: {},
    response: { service_code: 'SRV-2001', status: 'active', execution_status: 'success' },
  },
  {
    id: 'renew-service', method: 'POST', path: 'services/SRV-2001/renew/', permission: 'services.write',
    titleFa: 'تمدید سرویس', titleEn: 'Renew service',
    descFa: 'دوره بعدی را با next_starts_at و next_ends_at ثبت می‌کند؛ پاسخ renewal برابر pending یعنی تمدید برای سر ends_at ثبت شده و applied یعنی همان لحظه اعمال شده است. ثبت تمدید موعد ریست یا مسدودی دوره جاری را جابه‌جا نمی‌کند. اگر NfSen در لحظه تمدید فوری پاسخ ندهد خطای collect_failed با کد 502 برمی‌گردد. اگر ends_at هنوز در آینده باشد و سرویس مسدودی پایان دوره نداشته باشد، نتیجه pending است: تمدید فقط ثبت می‌شود، سر ends_at اعمال می‌شود و موعد دوره جاری تغییر نمی‌کند. اگر ends_at خالی یا گذشته باشد یا سرویس مسدودی پایان دوره داشته باشد، نتیجه applied است: اول ترافیک جمع‌آوری و همان لحظه ریست می‌شود، مسدودی پایان دوره رفع می‌شود و مسدودی دستی سر جایش می‌ماند. در تمدید pending فیلد next_ends_at الزامی است و باید بعد از next_starts_at باشد؛ در تمدید applied فیلد next_ends_at اختیاری است. شرط تمدید دقیقاً همین است: تمدید اگر و فقط اگر اعمال‌شده (applied) است که ends_at خالی باشد یا ends_at <= now باشد یا expiry_blocked=true باشد؛ در غیر این صورت، یعنی وقتی ends_at در آینده است و expiry_blocked درست نیست، تمدید در انتظار (pending) است و تمدیدِ در انتظار سر ends_at اعمال می‌شود.',
    descEn: 'Registers the next period with next_starts_at and next_ends_at; renewal pending means it is registered for ends_at and applied means it took effect immediately. Registering a renewal never moves the current due reset or block. If NfSen does not answer at the immediate-renewal moment the response is a 502 collect_failed error. The outcome is pending when ends_at is still in the future and the service is not expiry-blocked: the renewal is only registered, it applies at ends_at, and the current due moment does not change. The outcome is applied when ends_at is empty or already passed, or the service is expiry-blocked: traffic is collected first and reset immediately, an expiry-blocked service is unblocked, and a manual block stays. A pending renewal requires next_ends_at after next_starts_at; for an applied renewal, next_ends_at is optional. The renewal condition is exact: a renewal is applied if and only if ends_at is empty, or ends_at <= now, or expiry_blocked=true; otherwise, when ends_at is in the future and expiry_blocked is not true, the renewal is pending, and the pending renewal is applied at ends_at.',
    request: { next_starts_at: '2027-01-21T10:00:00+03:30', next_ends_at: '2027-02-20T10:00:00+03:30' },
    response: { id: 1, service_code: 'SRV-2001', status: 'active', next_starts_at: '2027-01-21T10:00:00+03:30', next_ends_at: '2027-02-20T10:00:00+03:30', renewal: 'pending' },
  },
  {
    id: 'period-service', method: 'PATCH', path: 'services/SRV-2001/period/', permission: 'services.write',
    titleFa: 'اصلاح تاریخ پایان دوره سرویس', titleEn: 'Update service period end date',
    descFa: 'تاریخ پایان دوره جاری (ends_at) را با فرستادن ends_at همان لحظه اصلاح می‌کند؛ این متد برای همگام‌سازی ویرایش تاریخ سررسید/پایان سرویس در WHMCS (nextduedate) با FlowDS است و برخلاف تمدید، موعد ریست و مسدودی دوره جاری را همان لحظه جابه‌جا می‌کند، حتی اگر تاریخ جدید گذشته باشد (در آن صورت مسدودی یا اعمال تمدید ثبت‌شده در بررسی بعدی سیستم انجام می‌شود). تمدید ثبت‌شده‌ای که پایانش قبل از یا برابر ends_at جدید باشد حذف می‌شود و تمدید دیرتر از آن سر جایش می‌ماند. اگر سرویس به‌خاطر پایان دوره مسدود شده باشد و ends_at جدید در آینده باشد، شل رفع مسدودی اجرا و سرویس فعال می‌شود، مگر ترافیک تمام شده باشد یا شل خطا بدهد. پاسخ سرویس کامل به همراه pending_renewal_cleared و unblocked است. برای سرویس ended و deleted خطای validation_error و برای تاریخ نامعتبر یا خالی خطای invalid_date برمی‌گردد. دسترسی لازم services.write است.',
    descEn: 'Corrects the current period end date (ends_at) immediately by sending ends_at; this method syncs a WHMCS next due date edit (nextduedate) into FlowDS and, unlike renew, moves the current due reset and block moment right away, even into the past (the expiry block or a still-pending renewal then applies on the next system tick). A registered renewal ending at or before the new ends_at is cleared; a later renewal stays. If the service was expiry-blocked and the new ends_at is in the future, the unblock shell runs and the service reactivates, unless traffic is exhausted or the shell fails. The response is the full service plus pending_renewal_cleared and unblocked. An ended or deleted service returns validation_error and an invalid or empty date returns invalid_date. The required permission is services.write.',
    request: { ends_at: '2027-03-01T00:00:00+03:30' },
    response: { id: 1, service_code: 'SRV-2001', status: 'active', ends_at: '2027-03-01T00:00:00+03:30', pending_renewal_cleared: false, unblocked: false },
  },
  {
    id: 'end-service', method: 'POST', path: 'services/SRV-2001/end/', permission: 'services.control',
    titleFa: 'پایان‌یافته کردن سرویس', titleEn: 'End service',
    descFa: 'سرویس را پایان‌یافته می‌کند و شل جمع‌آوری سرویس همان دستگاه اجرا می‌شود؛ با موفقیت شل وضعیت deleted می‌شود و در خطا ended می‌ماند تا همین متد دوباره صدا زده شود.',
    descEn: 'Ends the service and runs the device teardown shell; on shell success the status becomes deleted, and on failure it stays ended so this method can be called again.',
    request: {},
    response: { service_code: 'SRV-2001', status: 'deleted', execution_status: 'success' },
  },
  {
    id: 'charts', method: 'GET', path: 'charts/?service=SRV-2001&range=30d&kind=total', permission: 'charts.read',
    titleFa: 'داده نمودارها', titleEn: 'Chart data',
    descFa: 'داده نمودار ترافیک برای یک سرویس یا مشتری؛ range یکی از 24h و 7d و month و 30d و kind یکی از total و daily و monitor است. هر سری data بر حسب بایت و data_gb بر حسب GiB دارد. پارامترهای service و customer (مقدار customer همان customer_code است) با هم و به‌صورت AND ترکیب می‌شوند و هیچ‌کدام بر دیگری اولویت ندارد؛ شناسه ناشناخته سرویس یا مشتری نمودار خالی برمی‌گرداند. با kind=monitor برای هر پایشگر یک سری روزانه جدا برگردانده می‌شود که نام آن همان device_name پایشگر است و با فیلترهای service و customer به‌صورت AND ترکیب می‌شود؛ kind=total یک سری روزانه واحد (مجموع همه سرویس‌های فیلترشده در هر روز) و kind=daily به‌صورت روزانه است. متد GET /api/v1/services/{service_code}/usage/ فقط دسترسی services.read را لازم دارد؛ دسترسی charts.read فقط برای GET /api/v1/charts/ است و برای مصرف لازم نیست.',
    descEn: 'Traffic chart data for a service or customer; range is 24h, 7d, month or 30d and kind is total, daily or monitor. Each series carries data in bytes and data_gb in GiB. The service and customer parameters (customer is the customer_code) combine with AND and neither has priority over the other; an unknown service or customer code returns empty chart data. With kind=monitor there is one per-day series per monitor, named by its device_name, and it combines with AND with the service and customer filters; kind=total is a single per-day series summed over all filtered services and kind=daily is per-day. GET /api/v1/services/{service_code}/usage/ requires only the services.read permission; charts.read is only for GET /api/v1/charts/ and is not required for usage.',
    request: null,
    response: { labels: ['2026-12-22'], series: [{ name: 'total', data: [0], data_gb: [0], display_data: [0], unit: 'B' }] },
  },
  {
    id: 'purchases', method: 'GET', path: 'purchases/?service=SRV-2001', permission: 'purchases.read',
    titleFa: 'خریدهای ترافیک', titleEn: 'Traffic purchases',
    descFa: 'ترافیک‌های خریداری‌شده هر سرویس یا هر مشتری به‌صورت جدا، با فیلتر service و customer.',
    descEn: 'Purchased traffic per service or per customer, filtered by service and customer.',
    request: null,
    response: { count: 1, next: null, previous: null, results: [{ id: 1, service_code: 'SRV-2001', server_name: 'server-01', bytes: 107374182400, gb: 100, display: { value: 100, unit: 'GiB' }, source: 'api', idempotency_key: 'whmcs-addon-1480', created_at: '2026-12-22T10:00:00+03:30', applied_at: '2026-12-22T10:00:00+03:30' }] },
  },
];

const LANGS = ['cURL', 'Python', 'PHP', 'JavaScript', 'Node.js', 'Java', 'C#', 'Go', 'Ruby', 'Rust', 'Swift', 'Kotlin'];

function jsonText(v: unknown): string { return JSON.stringify(v, null, 2); }

function phpValue(v: unknown, indent = 1): string {
  const pad = '    '.repeat(indent);
  if (v === null) return 'null';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'number') return String(v);
  if (typeof v === 'string') return `'${v.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
  if (Array.isArray(v)) return `[${v.map((x) => phpValue(x, indent)).join(', ')}]`;
  const entries = Object.entries(v as Record<string, unknown>);
  return `[\n${entries.map(([k, val]) => `${pad}'${k}' => ${phpValue(val, indent + 1)},`).join('\n')}\n${'    '.repeat(indent - 1)}]`;
}

function pyValue(v: unknown): string {
  return jsonText(v).replace(/: true/g, ': True').replace(/: false/g, ': False').replace(/: null/g, ': None');
}

function sample(lang: string, ep: Endpoint): string {
  const url = BASE + ep.path;
  const body = ep.request;
  const json = body ? jsonText(body) : '';
  const auth = `Authorization: Bearer ${TOKEN}`;
  switch (lang) {
    case 'cURL':
      return body
        ? `curl -X ${ep.method} "${url}" \\\n  -H "${auth}" \\\n  -H "Content-Type: application/json" \\\n  -d '${JSON.stringify(body)}'`
        : `curl -X ${ep.method} "${url}" \\\n  -H "${auth}"`;
    case 'Python':
      return body
        ? `import requests\n\nresponse = requests.${ep.method.toLowerCase()}(\n    "${url}",\n    headers={"Authorization": "Bearer ${TOKEN}"},\n    json=${pyValue(body).replace(/\n/g, '\n    ')},\n)\nprint(response.status_code)\nprint(response.json())`
        : `import requests\n\nresponse = requests.get(\n    "${url}",\n    headers={"Authorization": "Bearer ${TOKEN}"},\n)\nprint(response.status_code)\nprint(response.json())`;
    case 'PHP':
      return `<?php\n$ch = curl_init("${url}");\ncurl_setopt_array($ch, [\n    CURLOPT_RETURNTRANSFER => true,\n    CURLOPT_CUSTOMREQUEST => "${ep.method}",\n    CURLOPT_HTTPHEADER => [\n        "${auth}",\n        "Content-Type: application/json",\n    ],${body ? `\n    CURLOPT_POSTFIELDS => json_encode(${phpValue(body)}),` : ''}\n]);\n$response = curl_exec($ch);\ncurl_close($ch);\necho $response;`;
    case 'JavaScript':
      return body
        ? `const response = await fetch("${url}", {\n  method: "${ep.method}",\n  headers: {\n    "Authorization": "Bearer ${TOKEN}",\n    "Content-Type": "application/json",\n  },\n  body: JSON.stringify(${json.replace(/\n/g, '\n  ')}),\n});\nconst data = await response.json();\nconsole.log(data);`
        : `const response = await fetch("${url}", {\n  method: "${ep.method}",\n  headers: { "Authorization": "Bearer ${TOKEN}" },\n});\nconst data = await response.json();\nconsole.log(data);`;
    case 'Node.js':
      return body
        ? `const response = await fetch("${url}", {\n  method: "${ep.method}",\n  headers: {\n    "Authorization": "Bearer ${TOKEN}",\n    "Content-Type": "application/json",\n  },\n  body: JSON.stringify(${json.replace(/\n/g, '\n  ')}),\n});\nconsole.log(response.status);\nconsole.log(await response.json());`
        : `const response = await fetch("${url}", {\n  headers: { "Authorization": "Bearer ${TOKEN}" },\n});\nconsole.log(response.status);\nconsole.log(await response.json());`;
    case 'Java':
      return `import java.net.URI;\nimport java.net.http.*;\n\nvar client = HttpClient.newHttpClient();\nvar request = HttpRequest.newBuilder()\n    .uri(URI.create("${url}"))\n    .header("Authorization", "Bearer ${TOKEN}")${body ? `\n    .header("Content-Type", "application/json")\n    .method("${ep.method}", HttpRequest.BodyPublishers.ofString("""\n${json}\n"""))` : '\n    .GET()'}\n    .build();\nvar response = client.send(request, HttpResponse.BodyHandlers.ofString());\nSystem.out.println(response.statusCode());\nSystem.out.println(response.body());`;
    case 'C#':
      return `using System.Net.Http.Headers;\nusing System.Text;\n\nusing var client = new HttpClient();\nclient.DefaultRequestHeaders.Authorization =\n    new AuthenticationHeaderValue("Bearer", "${TOKEN}");\n${body
        ? `var content = new StringContent("""\n${json}\n""", Encoding.UTF8, "application/json");\nvar response = await client.SendAsync(\n    new HttpRequestMessage(new HttpMethod("${ep.method}"), "${url}") { Content = content });`
        : `var response = await client.GetAsync("${url}");`}\nConsole.WriteLine((int)response.StatusCode);\nConsole.WriteLine(await response.Content.ReadAsStringAsync());`;
    case 'Go':
      return `package main\n\nimport (\n\t"fmt"\n\t"io"\n\t"net/http"\n${body ? '\t"strings"\n' : ''})\n\nfunc main() {\n${body ? `\tbody := strings.NewReader(\`${json}\`)\n\treq, _ := http.NewRequest("${ep.method}", "${url}", body)` : `\treq, _ := http.NewRequest("${ep.method}", "${url}", nil)`}\n\treq.Header.Set("Authorization", "Bearer ${TOKEN}")${body ? '\n\treq.Header.Set("Content-Type", "application/json")' : ''}\n\tresp, err := http.DefaultClient.Do(req)\n\tif err != nil { panic(err) }\n\tdefer resp.Body.Close()\n\tdata, _ := io.ReadAll(resp.Body)\n\tfmt.Println(resp.Status)\n\tfmt.Println(string(data))\n}`;
    case 'Ruby':
      return `require "net/http"\nrequire "json"\n\nuri = URI("${url}")\nrequest = Net::HTTP::${ep.method === 'GET' ? 'Get' : ep.method === 'POST' ? 'Post' : 'Patch'}.new(uri)\nrequest["Authorization"] = "Bearer ${TOKEN}"${body ? `\nrequest["Content-Type"] = "application/json"\nrequest.body = JSON.generate(${pyValue(body).replace(/\n/g, '\n  ')})` : ''}\nresponse = Net::HTTP.start(uri.hostname, uri.port, use_ssl: true) { |http| http.request(request) }\nputs response.code\nputs response.body`;
    case 'Rust':
      return `#[tokio::main]\nasync fn main() -> Result<(), reqwest::Error> {\n    let client = reqwest::Client::new();\n    let response = client\n        .${ep.method.toLowerCase()}("${url}")\n        .header("Authorization", "Bearer ${TOKEN}")${body ? `\n        .json(&serde_json::json!(${json.replace(/\n/g, '\n            ')}))` : ''}\n        .send()\n        .await?;\n    println!("{}", response.status());\n    println!("{}", response.text().await?);\n    Ok(())\n}`;
    case 'Swift':
      return `import Foundation\n\nvar request = URLRequest(url: URL(string: "${url}")!)\nrequest.httpMethod = "${ep.method}"\nrequest.setValue("Bearer ${TOKEN}", forHTTPHeaderField: "Authorization")${body ? `\nrequest.setValue("application/json", forHTTPHeaderField: "Content-Type")\nrequest.httpBody = """\n${json}\n""".data(using: .utf8)` : ''}\nlet (data, response) = try await URLSession.shared.data(for: request)\nprint((response as? HTTPURLResponse)?.statusCode ?? 0)\nprint(String(data: data, encoding: .utf8) ?? "")`;
    case 'Kotlin':
      return `import okhttp3.*\nimport okhttp3.MediaType.Companion.toMediaType\nimport okhttp3.RequestBody.Companion.toRequestBody\n\nval client = OkHttpClient()\n${body ? `val body = """\n${json}\n""".trimIndent().toRequestBody("application/json".toMediaType())\n` : ''}val request = Request.Builder()\n    .url("${url}")\n    .header("Authorization", "Bearer ${TOKEN}")\n    .method("${ep.method}", ${body ? 'body' : 'null'})\n    .build()\nclient.newCall(request).execute().use { response ->\n    println(response.code)\n    println(response.body?.string())\n}`;
    default:
      return `curl -X ${ep.method} "${url}" -H "${auth}"`;
  }
}

@Component({
  selector: 'app-api-docs-page', standalone: true,
  imports: [FormsModule, Icon],
  template: `
  <section class="page">
    <div class="page-head">
      <span class="head-icon"><app-icon name="api-docs" [size]="26" /></span>
      <div style="flex:1;min-width:160px">
        <h1>{{ i18n.d('apiDocs') }}</h1>
        <p class="muted">{{ i18n.t('مستندات کامل وب‌سرویس عمومی FlowDS با نمونه کد به زبان‌های مختلف.', 'Complete FlowDS public web-service documentation with code samples in many languages.') }}</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button type="button" class="btn" (click)="downloadPdf('fa')"><app-icon name="pdf" [size]="18" />{{ i18n.t('دانلود PDF فارسی', 'Download Persian PDF') }}</button>
        <button type="button" class="btn" (click)="downloadPdf('en')"><app-icon name="pdf" [size]="18" />{{ i18n.t('دانلود PDF انگلیسی', 'Download English PDF') }}</button>
        <button type="button" class="btn btn-primary" (click)="downloadPostman()"><app-icon name="postman" [size]="18" />{{ i18n.t('دانلود فایل Postman', 'Download Postman file') }}</button>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px">
      <h2 style="margin-top:0;display:flex;gap:8px;align-items:center"><app-icon name="shield" [size]="22" />{{ i18n.t('احراز هویت', 'Authentication') }}</h2>
      <p>{{ i18n.t('همه درخواست‌ها به وب‌سرویس عمومی باید توکن را به‌صورت Bearer در هدر Authorization بفرستند. توکن همان کلیدی است که در صفحه مدیریت کلیدها ساخته می‌شود و دسترسی آن با نقش وب‌سرویس مشخص می‌شود. توکن را هرگز در آدرس (URL) نفرستید و آن را در لاگ‌ها ثبت نکنید.', 'Every request to the public web service must send the token as a Bearer token in the Authorization header. The token is the key created on the Key Management page, and its access is defined by the web-service role. Never send the token in the URL and never write it to logs.') }}</p>
      <p class="muted">{{ i18n.t('آدرس پایه:', 'Base URL:') }} <span class="mono" dir="ltr">{{ baseUrl() }}</span></p>
      <p>{{ i18n.t('FlowDS همان autods-api است: همان سیستم و همان وب‌سرویس. آدرس پایه، دامنه پنل به‌علاوه /api/v1/ است (مثلاً https://autods.mirrorservice.ir/api/v1/) و استفاده‌کننده‌های وب‌سرویس، مثل ماژول WHMCS، باید آدرس پایه وب‌سرویس را به‌صورت یک فیلد در تنظیمات نگه دارند، نه به‌صورت ثابت در کد.', 'FlowDS is autods-api: the same system and the same API. The base address is the panel domain plus /api/v1/ (for example https://autods.mirrorservice.ir/api/v1/), and clients such as the WHMCS module must keep the API base address as a settings field, never hard-coded.') }}</p>
      <div class="code-block">
        <pre class="terminal" dir="ltr" style="overflow:auto;margin:0">Authorization: Bearer &lt;token&gt;</pre>
        <button type="button" class="btn btn-sm icon-btn copy-btn"
                (click)="copy('Authorization: Bearer <token>')" [attr.aria-label]="i18n.t('کپی', 'Copy')"><app-icon name="copy" [size]="16" /></button>
      </div>
      <p class="muted" style="margin-bottom:0">{{ i18n.t('پاسخ خطا به شکل {detail, fields} برمی‌گردد و لیست‌ها صفحه‌بندی‌شده‌اند: {count, next, previous, results}.', 'Errors are returned as {detail, fields} and lists are paginated: {count, next, previous, results}.') }}</p>
    </div>

    @if (lifecycleText()) {
      <div class="card" style="margin-bottom:16px">
        <h2 style="margin-top:0;display:flex;gap:8px;align-items:center"><app-icon name="services" [size]="22" />{{ i18n.t('دوره سرویس و چرخه عمر', 'Service period and lifecycle') }}</h2>
        <p style="margin-bottom:0">{{ lifecycleText() }}</p>
      </div>
    }

    <div class="card" style="margin-bottom:16px">
      <div class="toolbar" style="margin-bottom:0">
        <span style="font-weight:800">{{ i18n.t('زبان نمونه کد:', 'Sample language:') }}</span>
        <select class="input" style="flex:0 1 220px" [value]="lang()" (change)="lang.set($any($event.target).value)">
          @for (l of langs; track l) { <option [value]="l">{{ l }}</option> }
        </select>
      </div>
      <div class="tabs" style="margin:14px 0 0">
        @for (l of langs; track l) {
          <button type="button" class="tab-btn" [class.active]="lang() === l" (click)="lang.set(l)">{{ l }}</button>
        }
      </div>
    </div>

    @for (ep of endpoints; track ep.id) {
      <article class="card" style="margin-bottom:16px" [id]="'ep-' + ep.id">
        <h2 style="margin-top:0">{{ i18n.t(ep.titleFa, ep.titleEn) }}</h2>
        <p style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <span class="badge" [class.ok]="ep.method === 'GET'" [class.warn]="ep.method === 'PATCH'">{{ ep.method }}</span>
          <span class="mono" dir="ltr" style="word-break:break-all">/api/v1/{{ ep.path }}</span>
          <span class="badge"><app-icon name="lock" [size]="14" /> <span class="mono" dir="ltr">{{ ep.permission }}</span></span>
        </p>
        <p>{{ i18n.t(ep.descFa, ep.descEn) }}</p>

        @if (ep.request) {
          <h3>{{ i18n.t('نمونه درخواست', 'Request sample') }}</h3>
          <div class="code-block">
            <pre class="terminal" dir="ltr" style="overflow:auto;margin:0">{{ json(ep.request) }}</pre>
            <button type="button" class="btn btn-sm icon-btn copy-btn"
                    (click)="copy(json(ep.request))" [attr.aria-label]="i18n.t('کپی', 'Copy')"><app-icon name="copy" [size]="16" /></button>
          </div>
        }
        <h3>{{ i18n.t('نمونه پاسخ', 'Response sample') }}</h3>
        <div class="code-block">
          <pre class="terminal" dir="ltr" style="overflow:auto;margin:0">{{ json(ep.response) }}</pre>
          <button type="button" class="btn btn-sm icon-btn copy-btn"
                  (click)="copy(json(ep.response))" [attr.aria-label]="i18n.t('کپی', 'Copy')"><app-icon name="copy" [size]="16" /></button>
        </div>
        <h3>{{ i18n.t('نمونه کد', 'Code sample') }} — {{ lang() }}</h3>
        <div class="code-block">
          <pre class="terminal" dir="ltr" style="overflow:auto;margin:0">{{ code(ep) }}</pre>
          <button type="button" class="btn btn-sm icon-btn copy-btn"
                  (click)="copy(code(ep))" [attr.aria-label]="i18n.t('کپی', 'Copy')"><app-icon name="copy" [size]="16" /></button>
        </div>
      </article>
    }
  </section>`,
})
export class ApiDocsPage implements OnInit {
  i18n = inject(I18n);
  private api = inject(Api);
  private toasts = inject(Toasts);
  readonly endpoints = ENDPOINTS;
  readonly langs = LANGS;
  lang = signal('cURL');
  baseUrl = signal('/api/v1/');
  lifecycle = signal<{ fa?: string; en?: string } | null>(null);

  lifecycleText(): string {
    const lc = this.lifecycle();
    if (!lc) return '';
    return this.i18n.lang() === 'fa' ? (lc.fa ?? '') : (lc.en ?? lc.fa ?? '');
  }

  ngOnInit(): void {
    // Structured docs from the backend when available; built-in contract docs otherwise.
    this.api.get<Record<string, unknown>>('api-docs/', {}, false).subscribe({
      next: (r) => {
        const base = r?.['base_url'] ?? r?.['baseUrl'];
        if (typeof base === 'string' && base) this.baseUrl.set(base);
        const lc = r?.['lifecycle'];
        if (lc && typeof lc === 'object') this.lifecycle.set(lc as { fa?: string; en?: string });
      },
      error: () => undefined,
    });
  }

  json(v: unknown): string { return jsonText(v); }
  code(ep: Endpoint): string { return sample(this.lang(), ep); }
  copy(text: string): void { copyText(text, this.toasts, this.i18n); }

  downloadPdf(lang: 'fa' | 'en'): void {
    this.api.download('reports/api-docs/', { format: 'pdf', lang }, `FlowDS-api-docs-${lang}.pdf`);
  }
  downloadPostman(): void {
    this.api.download('api-docs/postman/', {}, 'FlowDS.postman_collection.json');
  }
}
