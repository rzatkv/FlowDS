import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, ApiError, Paged, Toasts } from '../core/api';
import { I18n } from '../core/i18n';
import { Icon } from '../shared/icon';
import { ConfirmDelete, Modal, Pager } from '../shared/ui';

interface StaffRole { id: number; name: string; permissions: string[] }
interface StaffMember {
  id: number; username: string; email?: string; phone?: string; first_name?: string; last_name?: string; full_name?: string; avatar_url?: string;
  roles: number[]; role_names?: string[]; is_active: boolean;
}
interface PermGroup { name: string; items: { code: string; label: string }[] }

/** Normalize permissions/catalog/ payloads of several plausible shapes. */
function normalizeCatalog(raw: unknown): PermGroup[] {
  const groups: PermGroup[] = [];
  const toItems = (list: unknown): { code: string; label: string }[] => {
    if (!Array.isArray(list)) return [];
    return list.map((entry) => {
      if (typeof entry === 'string') return { code: entry, label: entry };
      const o = entry as Record<string, unknown>;
      const code = String(o['code'] ?? o['id'] ?? o['name'] ?? '');
      const label = String(o['label'] ?? o['label_fa'] ?? o['name'] ?? code);
      return { code, label };
    }).filter((i) => i.code);
  };
  if (Array.isArray(raw)) {
    for (const entry of raw) {
      if (typeof entry === 'string') {
        groups.push({ name: entry.split('.')[0], items: [{ code: entry, label: entry }] });
      } else {
        const o = entry as Record<string, unknown>;
        const name = String(o['group'] ?? o['name'] ?? o['label'] ?? o['label_fa'] ?? '');
        const items = toItems(o['permissions'] ?? o['items'] ?? o['codes']);
        if (items.length) groups.push({ name: name || items[0].code.split('.')[0], items });
      }
    }
  } else if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    const inner = obj['groups'] ?? obj['catalog'] ?? obj['results'];
    if (inner !== undefined) return normalizeCatalog(inner);
    for (const [name, list] of Object.entries(obj)) {
      const items = toItems(list);
      if (items.length) groups.push({ name, items });
    }
  }
  // Merge groups that share a name (flat code lists).
  const merged = new Map<string, { code: string; label: string }[]>();
  for (const g of groups) merged.set(g.name, [...(merged.get(g.name) ?? []), ...g.items]);
  return [...merged.entries()].map(([name, items]) => ({ name, items }));
}

@Component({
  selector: 'app-staff-page', standalone: true,
  imports: [FormsModule, Icon, Modal, ConfirmDelete, Pager],
  template: `
  <section class="page">
    <div class="page-head">
      <span class="head-icon"><app-icon name="staff" [size]="26" /></span>
      <div style="flex:1;min-width:160px"><h1>{{ i18n.d('staff') }}</h1></div>
      <button type="button" class="btn btn-primary" (click)="openAdd()"><app-icon name="plus" [size]="18" />{{ i18n.d('add') }}</button>
    </div>
    <div class="card">
      <div class="toolbar">
        <input class="input" [placeholder]="i18n.d('search')" [value]="search"
               (input)="search = $any($event.target).value; page = 1; load()">
        <select class="input" [value]="activeFilter" (change)="activeFilter = $any($event.target).value; page = 1; load()"
                [attr.aria-label]="i18n.t('وضعیت', 'Status')">
          <option value="">{{ i18n.t('همه وضعیت‌ها', 'All statuses') }}</option>
          <option value="true">{{ i18n.t('فعال', 'Active') }}</option>
          <option value="false">{{ i18n.t('غیرفعال', 'Inactive') }}</option>
        </select>
        <select class="input" [value]="roleFilter" (change)="roleFilter = $any($event.target).value; page = 1; load()"
                [attr.aria-label]="i18n.t('نقش دسترسی', 'Access role')">
          <option value="">{{ i18n.t('همه نقش‌ها', 'All roles') }}</option>
          @for (r of roles(); track r.id) { <option [value]="r.id">{{ r.name }}</option> }
        </select>
      </div>
      @if (loading() && !rows().length) { <p class="empty">{{ i18n.d('loading') }}</p> }
      @else if (!rows().length) { <p class="empty">{{ i18n.d('noData') }}</p> }
      @else {
        <div class="table-wrap"><table class="tbl">
          <thead><tr>
            <th>{{ i18n.t('نام کاربری', 'Username') }}</th>
            <th>{{ i18n.t('نام و نام خانوادگی', 'Full name') }}</th>
            <th>{{ i18n.t('ایمیل', 'Email') }}</th>
            <th>{{ i18n.t('شماره همراه', 'Phone') }}</th>
            <th>{{ i18n.t('نقش‌های دسترسی', 'Access roles') }}</th>
            <th>{{ i18n.t('وضعیت', 'Status') }}</th>
            <th>{{ i18n.d('operations') }}</th>
          </tr></thead>
          <tbody>
            @for (row of rows(); track row.id) {
              <tr>
                <td class="mono" dir="ltr">{{ row.username }}</td>
                <td><span style="display:flex;align-items:center;gap:8px">@if (row.avatar_url) { <img [src]="row.avatar_url" alt="" width="32" height="32" style="border-radius:10px;object-fit:cover"> }{{ row.full_name || '—' }}</span></td>
                <td class="mono" dir="ltr">{{ row.email || '—' }}</td>
                <td>{{ row.phone ? i18n.num(row.phone) : '—' }}</td>
                <td><div style="display:flex;gap:6px;flex-wrap:wrap">
                  @for (name of roleNames(row); track name) { <span class="badge">{{ name }}</span> }
                  @empty { <span class="muted">—</span> }
                </div></td>
                <td>
                  @if (row.is_active) { <span class="badge ok">{{ i18n.t('فعال', 'Active') }}</span> }
                  @else { <span class="badge bad">{{ i18n.t('غیرفعال', 'Inactive') }}</span> }
                </td>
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

    <app-modal [open]="formOpen()" [title]="editing() ? i18n.t('ویرایش پرسنل', 'Edit staff member') : i18n.t('افزودن پرسنل', 'Add staff member')"
               (close)="formOpen.set(false)">
      <form (ngSubmit)="save()">
        <div class="form-grid">
          <div class="field">
            <label>{{ i18n.t('نام کاربری', 'Username') }}</label>
            <input class="input" dir="ltr" [(ngModel)]="form.username" name="username" required
                   [class.invalid]="!!errors()['username']" autocomplete="off">
            @if (errors()['username']) { <span class="field-error">{{ errors()['username'][0] }}</span> }
          </div>
          <div class="field">
            <label>{{ i18n.t('نام', 'First name') }}</label>
            <input class="input" [(ngModel)]="form.first_name" name="first_name" autocomplete="given-name">
          </div>
          <div class="field">
            <label>{{ i18n.t('نام خانوادگی', 'Last name') }}</label>
            <input class="input" [(ngModel)]="form.last_name" name="last_name" autocomplete="family-name">
          </div>
          <div class="field">
            <label>{{ i18n.t('عکس کاربری', 'Profile photo') }}</label>
            <span style="display:flex;align-items:center;gap:10px">
              @if (avatarPreview()) { <img [src]="avatarPreview()" alt="" width="44" height="44" style="border-radius:14px;object-fit:cover"> }
              <input class="input" type="file" accept="image/png,image/jpeg,image/webp" (change)="pickAvatar($event)">
            </span>
            @if (errors()['avatar']) { <span class="field-error">{{ errors()['avatar'][0] }}</span> }
          </div>
          <div class="field">
            <label>{{ i18n.t('ایمیل', 'Email') }}</label>
            <input class="input" dir="ltr" type="email" [(ngModel)]="form.email" name="email"
                   [class.invalid]="!!errors()['email']" autocomplete="off">
            @if (errors()['email']) { <span class="field-error">{{ errors()['email'][0] }}</span> }
          </div>
          <div class="field">
            <label>{{ i18n.t('شماره همراه', 'Phone') }}</label>
            <input class="input" dir="ltr" type="tel" [(ngModel)]="form.phone" name="phone"
                   [class.invalid]="!!errors()['phone']" autocomplete="off">
            @if (errors()['phone']) { <span class="field-error">{{ errors()['phone'][0] }}</span> }
          </div>
          <div class="field">
            <label>{{ editing() ? i18n.t('رمز عبور جدید (خالی یعنی بدون تغییر)', 'New password (empty means unchanged)') : i18n.t('رمز عبور', 'Password') }}</label>
            <span style="display:flex;gap:6px">
              <input class="input" dir="ltr" [type]="showPassword() ? 'text' : 'password'"
                     [(ngModel)]="form.password" name="password" [required]="!editing()"
                     [class.invalid]="!!errors()['password']" autocomplete="new-password" style="flex:1;min-width:0">
              <button type="button" class="btn btn-sm icon-btn" (click)="showPassword.set(!showPassword())"
                      [attr.aria-label]="i18n.t('نمایش رمز عبور', 'Show password')">
                <app-icon [name]="showPassword() ? 'eye-off' : 'eye'" [size]="17" />
              </button>
            </span>
            @if (errors()['password']) { <span class="field-error">{{ errors()['password'][0] }}</span> }
          </div>
        </div>
        <div class="field" style="margin-top:16px">
          <label>{{ i18n.t('نقش‌های دسترسی', 'Access roles') }}</label>
          <div style="display:grid;gap:10px">
            @for (r of roles(); track r.id) {
              <label class="check">
                <input type="checkbox" [checked]="form.roles.includes(r.id)"
                       (change)="toggleRole(r.id, $any($event.target).checked)">
                <span>{{ r.name }}</span>
              </label>
            } @empty { <span class="muted">{{ i18n.t('نقشی تعریف نشده است.', 'No roles defined yet.') }}</span> }
          </div>
          @if (errors()['roles']) { <span class="field-error">{{ errors()['roles'][0] }}</span> }
        </div>
        <label class="check" style="margin-top:16px">
          <input type="checkbox" [(ngModel)]="form.is_active" name="is_active">
          <span>{{ i18n.t('فعال', 'Active') }}</span>
        </label>
        <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:20px;flex-wrap:wrap">
          <button type="button" class="btn" (click)="formOpen.set(false)">{{ i18n.d('cancel') }}</button>
          <button type="submit" class="btn btn-primary"
                  [disabled]="busy() || !form.username.trim() || (!editing() && !form.password)">
            <app-icon name="check" [size]="18" />{{ i18n.d('save') }}
          </button>
        </div>
      </form>
    </app-modal>

    <app-confirm-delete [open]="!!deleting()" [expected]="deleting()?.username ?? ''" [busy]="busy()"
                        (close)="deleting.set(null)" (confirm)="remove()" />
  </section>`,
})
export class StaffPage implements OnInit {
  i18n = inject(I18n);
  private api = inject(Api);
  private toasts = inject(Toasts);
  rows = signal<StaffMember[]>([]);
  roles = signal<StaffRole[]>([]);
  count = signal(0);
  loading = signal(true);
  busy = signal(false);
  formOpen = signal(false);
  editing = signal<StaffMember | null>(null);
  deleting = signal<StaffMember | null>(null);
  errors = signal<Record<string, string[]>>({});
  showPassword = signal(false);
  search = ''; activeFilter = ''; roleFilter = '';
  page = 1; pageSize = 20;
  form = { username: '', first_name: '', last_name: '', email: '', phone: '', password: '', roles: [] as number[], is_active: true };
  avatarFile: File | null = null;
  avatarPreview = signal('');

  pickAvatar(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0] ?? null;
    this.avatarFile = file;
    this.avatarPreview.set(file ? URL.createObjectURL(file) : (this.editing()?.avatar_url ?? ''));
  }

  ngOnInit(): void {
    this.api.get<Paged<StaffRole>>('staff-roles/', { page_size: 200 }).subscribe({
      next: (r) => this.roles.set(r.results), error: () => undefined,
    });
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.api.get<Paged<StaffMember>>('staff/', {
      search: this.search, is_active: this.activeFilter, role: this.roleFilter,
      page: this.page, page_size: this.pageSize,
    }).subscribe({
      next: (r) => { this.rows.set(r.results); this.count.set(r.count); this.loading.set(false); },
      error: () => this.loading.set(false),
    });
  }

  roleNames(row: StaffMember): string[] {
    if (row.role_names?.length) return row.role_names;
    return (row.roles ?? []).map((id) => this.roles().find((r) => r.id === id)?.name ?? String(id));
  }

  toggleRole(id: number, on: boolean): void {
    this.form.roles = on ? [...this.form.roles, id] : this.form.roles.filter((r) => r !== id);
  }

  openAdd(): void {
    this.editing.set(null); this.errors.set({}); this.showPassword.set(false);
    this.form = { username: '', first_name: '', last_name: '', email: '', phone: '', password: '', roles: [], is_active: true };
    this.avatarFile = null; this.avatarPreview.set('');
    this.formOpen.set(true);
  }

  openEdit(row: StaffMember): void {
    this.editing.set(row); this.errors.set({}); this.showPassword.set(false);
    this.form = {
      username: row.username, first_name: row.first_name ?? '', last_name: row.last_name ?? '',
      email: row.email ?? '', phone: row.phone ?? '',
      password: '', roles: [...(row.roles ?? [])], is_active: row.is_active,
    };
    this.avatarFile = null; this.avatarPreview.set(row.avatar_url ?? '');
    this.formOpen.set(true);
  }

  save(): void {
    if (this.busy()) return;
    this.busy.set(true); this.errors.set({});
    const fields: Record<string, unknown> = {
      username: this.form.username.trim(), first_name: this.form.first_name.trim(),
      last_name: this.form.last_name.trim(), email: this.form.email.trim(),
      phone: this.form.phone.trim(), roles: this.form.roles, is_active: this.form.is_active,
    };
    if (this.form.password) fields['password'] = this.form.password;
    let body: unknown = fields;
    if (this.avatarFile) {
      const fd = new FormData();
      for (const [k, v] of Object.entries(fields)) {
        if (Array.isArray(v)) v.forEach((x) => fd.append(k, String(x)));
        else fd.append(k, String(v));
      }
      fd.append('avatar', this.avatarFile);
      body = fd;
    }
    const req = this.editing()
      ? this.api.patch<StaffMember>(`staff/${this.editing()!.id}/`, body)
      : this.api.post<StaffMember>('staff/', body);
    req.subscribe({
      next: () => {
        this.busy.set(false); this.formOpen.set(false); this.form.password = '';
        this.toasts.ok(this.i18n.t('ذخیره شد.', 'Saved.')); this.load();
      },
      error: (e: ApiError) => { this.busy.set(false); this.errors.set(e.fields ?? {}); },
    });
  }

  remove(): void {
    const row = this.deleting();
    if (!row || this.busy()) return;
    this.busy.set(true);
    this.api.delete(`staff/${row.id}/`, { confirm_username: row.username }).subscribe({
      next: () => {
        this.busy.set(false); this.deleting.set(null);
        this.toasts.ok(this.i18n.t('حذف شد.', 'Deleted.')); this.load();
      },
      error: () => this.busy.set(false),
    });
  }
}

@Component({
  selector: 'app-staff-roles-page', standalone: true,
  imports: [FormsModule, Icon, Modal, ConfirmDelete, Pager],
  template: `
  <section class="page">
    <div class="page-head">
      <span class="head-icon"><app-icon name="staff-roles" [size]="26" /></span>
      <div style="flex:1;min-width:160px"><h1>{{ i18n.d('staffRoles') }}</h1></div>
      <button type="button" class="btn btn-primary" (click)="openAdd()"><app-icon name="plus" [size]="18" />{{ i18n.d('add') }}</button>
    </div>
    <div class="card">
      <div class="toolbar">
        <input class="input" [placeholder]="i18n.d('search')" [value]="search"
               (input)="search = $any($event.target).value; page = 1; load()">
      </div>
      @if (loading() && !rows().length) { <p class="empty">{{ i18n.d('loading') }}</p> }
      @else if (!rows().length) { <p class="empty">{{ i18n.d('noData') }}</p> }
      @else {
        <div class="table-wrap"><table class="tbl">
          <thead><tr>
            <th>{{ i18n.t('نام نقش', 'Role name') }}</th>
            <th>{{ i18n.t('تعداد دسترسی‌ها', 'Permission count') }}</th>
            <th>{{ i18n.d('operations') }}</th>
          </tr></thead>
          <tbody>
            @for (row of rows(); track row.id) {
              <tr>
                <td>{{ row.name }}</td>
                <td><span class="badge">{{ i18n.num(row.permissions?.length ?? 0) }}</span></td>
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

    <app-modal [open]="formOpen()" [wide]="true"
               [title]="editing() ? i18n.t('ویرایش نقش دسترسی', 'Edit access role') : i18n.t('افزودن نقش دسترسی', 'Add access role')"
               (close)="formOpen.set(false)">
      <form (ngSubmit)="save()">
        <div class="field">
          <label>{{ i18n.t('نام نقش', 'Role name') }}</label>
          <input class="input" [(ngModel)]="form.name" name="name" required
                 [class.invalid]="!!errors()['name']" autocomplete="off">
          @if (errors()['name']) { <span class="field-error">{{ errors()['name'][0] }}</span> }
        </div>
        <div class="field" style="margin-top:16px">
          <label>{{ i18n.t('دسترسی‌ها', 'Permissions') }} ({{ i18n.num(form.permissions.length) }})</label>
          @if (!catalog().length) { <p class="muted">{{ i18n.d('loading') }}</p> }
          <div style="display:grid;gap:18px">
            @for (group of catalog(); track group.name) {
              <fieldset style="border:1px solid var(--border);border-radius:16px;padding:14px;margin:0;min-width:0">
                <legend style="padding:0 8px;font-weight:900">{{ group.name }}</legend>
                <label class="check" style="margin-bottom:10px">
                  <input type="checkbox" [checked]="groupAll(group)"
                         (change)="toggleGroup(group, $any($event.target).checked)">
                  <span>{{ i18n.t('انتخاب همه', 'Select all') }}</span>
                </label>
                <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr));gap:10px">
                  @for (item of group.items; track item.code) {
                    <label class="check">
                      <input type="checkbox" [checked]="form.permissions.includes(item.code)"
                             (change)="toggle(item.code, $any($event.target).checked)">
                      <span>{{ item.label }} <span class="muted mono" dir="ltr">({{ item.code }})</span></span>
                    </label>
                  }
                </div>
              </fieldset>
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
export class StaffRolesPage implements OnInit {
  i18n = inject(I18n);
  private api = inject(Api);
  private toasts = inject(Toasts);
  rows = signal<StaffRole[]>([]);
  catalog = signal<PermGroup[]>([]);
  count = signal(0);
  loading = signal(true);
  busy = signal(false);
  formOpen = signal(false);
  editing = signal<StaffRole | null>(null);
  deleting = signal<StaffRole | null>(null);
  errors = signal<Record<string, string[]>>({});
  search = '';
  page = 1; pageSize = 20;
  form: { name: string; permissions: string[] } = { name: '', permissions: [] };

  ngOnInit(): void {
    this.api.get<unknown>('permissions/catalog/').subscribe({
      next: (r) => this.catalog.set(normalizeCatalog(r)), error: () => undefined,
    });
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.api.get<Paged<StaffRole>>('staff-roles/', {
      search: this.search, page: this.page, page_size: this.pageSize,
    }).subscribe({
      next: (r) => { this.rows.set(r.results); this.count.set(r.count); this.loading.set(false); },
      error: () => this.loading.set(false),
    });
  }

  toggle(code: string, on: boolean): void {
    this.form.permissions = on
      ? [...this.form.permissions, code]
      : this.form.permissions.filter((c) => c !== code);
  }
  groupAll(group: PermGroup): boolean {
    return group.items.length > 0 && group.items.every((i) => this.form.permissions.includes(i.code));
  }
  toggleGroup(group: PermGroup, on: boolean): void {
    const codes = group.items.map((i) => i.code);
    this.form.permissions = on
      ? [...new Set([...this.form.permissions, ...codes])]
      : this.form.permissions.filter((c) => !codes.includes(c));
  }

  openAdd(): void {
    this.editing.set(null); this.errors.set({});
    this.form = { name: '', permissions: [] };
    this.formOpen.set(true);
  }

  openEdit(row: StaffRole): void {
    this.editing.set(row); this.errors.set({});
    this.form = { name: row.name, permissions: [...(row.permissions ?? [])] };
    this.formOpen.set(true);
  }

  save(): void {
    if (this.busy()) return;
    this.busy.set(true); this.errors.set({});
    const body = { name: this.form.name.trim(), permissions: this.form.permissions };
    const req = this.editing()
      ? this.api.patch<StaffRole>(`staff-roles/${this.editing()!.id}/`, body)
      : this.api.post<StaffRole>('staff-roles/', body);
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
    this.api.delete(`staff-roles/${row.id}/`, { confirm_name: row.name }).subscribe({
      next: () => {
        this.busy.set(false); this.deleting.set(null);
        this.toasts.ok(this.i18n.t('حذف شد.', 'Deleted.')); this.load();
      },
      error: () => this.busy.set(false),
    });
  }
}
