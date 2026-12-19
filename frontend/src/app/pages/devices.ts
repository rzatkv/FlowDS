import { Component, ElementRef, ViewChild, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, ApiError, Paged, Toasts } from '../core/api';
import { I18n } from '../core/i18n';
import {
  SHELL_VARIABLES, ShellLineError, isEnglishName, isForbiddenTerminalCommand, validateShellBody,
} from '../core/shell-validation';
import { Icon } from '../shared/icon';
import { ConfirmDelete, Modal, Pager } from '../shared/ui';

interface Device {
  id: number; name: string; ip: string; ssh_port: number; username: string;
  has_password: boolean; model: string | null; hostname: string | null;
  os_version: string | null; terminal_enabled?: boolean; created_at: string; updated_at: string;
}
interface TestResult {
  ok: boolean; output: string | null; error: string | null;
  model: string | null; hostname: string | null; os_version: string | null;
}
interface Shell { id: number; name: string; body: string }
interface Operations {
  initial_shell: number | null; block_shell: number | null; limit_shell: number | null;
  unblock_shell: number | null; unlimit_shell: number | null;
}
interface Execution {
  id: number; operation: string; shell_name: string | null;
  started_at: string | null; finished_at: string | null; status: string; log?: string | null;
}
interface TerminalResult { ok: boolean; output: string | null; error: string | null; blocked: boolean }

type ManageTab = 'operations' | 'shells' | 'executions' | 'terminal';
type OperationKey = keyof Operations;

@Component({
  selector: 'app-devices-page',
  standalone: true,
  imports: [FormsModule, Icon, Modal, ConfirmDelete, Pager],
  template: `
  <div class="page">
    <div class="page-head">
      <span class="head-icon"><app-icon name="devices" [size]="26" /></span>
      <h1>{{ i18n.d('devices') }}</h1>
      <span class="spacer"></span>
      <button type="button" class="btn btn-primary" (click)="openAdd()">
        <app-icon name="plus" [size]="18" />{{ i18n.t('افزودن دستگاه', 'Add device') }}
      </button>
    </div>

    <div class="toolbar">
      <input class="input" [(ngModel)]="search" (ngModelChange)="onFilterChange()"
             [placeholder]="i18n.t('جستجو: نام، آی‌پی، مدل، هاست‌نیم…', 'Search: name, IP, model, hostname…')"
             [attr.aria-label]="i18n.d('search')">
      <input class="input" [(ngModel)]="modelFilter" (ngModelChange)="onFilterChange()"
             [placeholder]="i18n.t('فیلتر مدل', 'Filter by model')" [attr.aria-label]="i18n.t('مدل', 'Model')">
      <input class="input" [(ngModel)]="hostnameFilter" (ngModelChange)="onFilterChange()"
             [placeholder]="i18n.t('فیلتر هاست‌نیم', 'Filter by hostname')" [attr.aria-label]="i18n.t('هاست‌نیم', 'Hostname')">
      <select class="input" [(ngModel)]="ordering" (ngModelChange)="onFilterChange(true)"
              [attr.aria-label]="i18n.t('مرتب‌سازی', 'Ordering')">
        <option value="name">{{ i18n.t('نام (صعودی)', 'Name (ascending)') }}</option>
        <option value="-name">{{ i18n.t('نام (نزولی)', 'Name (descending)') }}</option>
        <option value="ip">{{ i18n.t('آی‌پی', 'IP') }}</option>
        <option value="model">{{ i18n.t('مدل', 'Model') }}</option>
        <option value="hostname">{{ i18n.t('هاست‌نیم', 'Hostname') }}</option>
        <option value="-created_at">{{ i18n.t('جدیدترین', 'Newest first') }}</option>
        <option value="created_at">{{ i18n.t('قدیمی‌ترین', 'Oldest first') }}</option>
      </select>
      <button type="button" class="btn icon-btn" (click)="load()" [attr.aria-label]="i18n.t('بازنشانی', 'Refresh')">
        <app-icon name="refresh" [size]="19" />
      </button>
    </div>

    <div class="table-wrap">
      <table class="tbl">
        <thead><tr>
          <th>{{ i18n.t('نام', 'Name') }}</th>
          <th>{{ i18n.t('مدل', 'Model') }}</th>
          <th>{{ i18n.t('آی‌پی', 'IP') }}</th>
          <th>{{ i18n.t('هاست‌نیم', 'Hostname') }}</th>
          <th>{{ i18n.d('operations') }}</th>
        </tr></thead>
        <tbody>
          @for (d of devices(); track d.id) {
            <tr>
              <td><strong>{{ d.name }}</strong></td>
              <td>{{ d.model || '—' }}</td>
              <td class="mono">{{ d.ip }}</td>
              <td>{{ d.hostname || '—' }}</td>
              <td><div class="ops">
                <button type="button" class="btn btn-sm" (click)="openManage(d)">
                  <app-icon name="manage" [size]="16" />{{ i18n.t('مدیریت دستگاه', 'Manage device') }}
                </button>
                <button type="button" class="btn btn-sm" (click)="testConfirm.set(d)">
                  <app-icon name="test" [size]="16" />{{ i18n.t('تست اتصال', 'Test connection') }}
                </button>
                <button type="button" class="btn btn-sm" (click)="openEdit(d)">
                  <app-icon name="edit" [size]="16" />{{ i18n.t('ویرایش اطلاعات اتصال', 'Edit connection info') }}
                </button>
                <button type="button" class="btn btn-sm btn-danger" (click)="deleteTarget.set(d)">
                  <app-icon name="trash" [size]="16" />{{ i18n.d('remove') }}
                </button>
              </div></td>
            </tr>
          } @empty {
            <tr><td colspan="5"><div class="empty">
              {{ loading() ? i18n.d('loading') : i18n.d('noData') }}
            </div></td></tr>
          }
        </tbody>
      </table>
      <app-pager [page]="page()" [count]="count()" [pageSize]="20" (pageChange)="goPage($event)" />
    </div>
  </div>

  <!-- Add / edit connection info -->
  <app-modal [open]="formOpen()" [title]="editing() ? i18n.t('ویرایش اطلاعات اتصال', 'Edit connection info') : i18n.t('افزودن دستگاه', 'Add device')"
             (close)="formOpen.set(false)">
    <div class="form-grid">
      <div class="field">
        <label>{{ i18n.t('نام دستگاه', 'Device name') }}</label>
        <input class="input" [(ngModel)]="form.name" [class.invalid]="!!fe('name')" autocomplete="off">
        @if (fe('name')) { <span class="field-error">{{ fe('name') }}</span> }
      </div>
      <div class="field">
        <label>{{ i18n.t('آی‌پی', 'IP') }}</label>
        <input class="input mono" dir="ltr" [(ngModel)]="form.ip" [class.invalid]="!!fe('ip')" autocomplete="off" placeholder="192.168.1.1">
        @if (fe('ip')) { <span class="field-error">{{ fe('ip') }}</span> }
      </div>
      <div class="field">
        <label>{{ i18n.t('پورت اتصال (SSH)', 'Connection port (SSH)') }}</label>
        <input class="input mono" dir="ltr" type="number" min="1" max="65535" [(ngModel)]="form.ssh_port" [class.invalid]="!!fe('ssh_port')">
        @if (fe('ssh_port')) { <span class="field-error">{{ fe('ssh_port') }}</span> }
      </div>
      <div class="field">
        <label>{{ i18n.t('نام کاربری', 'Username') }}</label>
        <input class="input" dir="ltr" [(ngModel)]="form.username" [class.invalid]="!!fe('username')" autocomplete="off">
        @if (fe('username')) { <span class="field-error">{{ fe('username') }}</span> }
      </div>
      <div class="field">
        <label>{{ i18n.t('رمز عبور', 'Password') }}</label>
        <input class="input" dir="ltr" type="password" [(ngModel)]="form.password" [class.invalid]="!!fe('password')"
               autocomplete="new-password"
               [placeholder]="editing()?.has_password ? i18n.t('برای نگه‌داشتن رمز فعلی خالی بگذارید', 'Leave blank to keep current password') : ''">
        @if (fe('password')) { <span class="field-error">{{ fe('password') }}</span> }
      </div>
    </div>
    <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:20px;flex-wrap:wrap">
      <button type="button" class="btn" (click)="formOpen.set(false)">{{ i18n.d('cancel') }}</button>
      <button type="button" class="btn btn-primary" [disabled]="saving() || !formValid()" (click)="saveDevice()">
        <app-icon name="check" [size]="18" />{{ i18n.d('save') }}
      </button>
    </div>
  </app-modal>

  <!-- Test confirmation -->
  <app-modal [open]="!!testConfirm()" [title]="i18n.t('تست اتصال', 'Test connection')" (close)="testConfirm.set(null)">
    <p>{{ i18n.t('اتصال به دستگاه زیر تست شود؟', 'Test the connection to this device?') }}</p>
    <p><strong>{{ testConfirm()?.name }}</strong> <span class="mono muted">{{ testConfirm()?.ip }}</span></p>
    <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:20px;flex-wrap:wrap">
      <button type="button" class="btn" (click)="testConfirm.set(null)">{{ i18n.d('cancel') }}</button>
      <button type="button" class="btn btn-primary" (click)="runTest()">
        <app-icon name="test" [size]="18" />{{ i18n.d('confirm') }}
      </button>
    </div>
  </app-modal>

  <!-- Test result -->
  <app-modal [open]="testOpen()" [title]="i18n.t('نتیجه تست اتصال', 'Connection test result')" [wide]="true" (close)="testOpen.set(false)">
    @if (testBusy()) {
      <div class="empty">{{ i18n.t('در حال تست اتصال…', 'Testing connection…') }}</div>
    } @else if (testResult(); as r) {
      <p>
        <span class="badge" [class.ok]="r.ok" [class.bad]="!r.ok">
          {{ r.ok ? i18n.t('اتصال موفق', 'Connection succeeded') : i18n.t('اتصال ناموفق', 'Connection failed') }}
        </span>
      </p>
      <div class="form-grid" style="margin-bottom:14px">
        <div class="field"><label>{{ i18n.t('مدل', 'Model') }}</label><span>{{ r.model || '—' }}</span></div>
        <div class="field"><label>{{ i18n.t('هاست‌نیم', 'Hostname') }}</label><span>{{ r.hostname || '—' }}</span></div>
        <div class="field"><label>{{ i18n.t('نسخه سیستم‌عامل', 'OS version') }}</label><span>{{ r.os_version || '—' }}</span></div>
      </div>
      @if (r.error) { <p class="field-error">{{ r.error }}</p> }
      @if (r.output) { <div class="terminal">{{ r.output }}</div> }
    }
    <div style="display:flex;justify-content:flex-end;margin-top:20px">
      <button type="button" class="btn" (click)="testOpen.set(false)">{{ i18n.d('close') }}</button>
    </div>
  </app-modal>

  <app-confirm-delete [open]="!!deleteTarget()" [expected]="deleteTarget()?.name ?? ''" [busy]="deleteBusy()"
                      (close)="deleteTarget.set(null)" (confirm)="confirmDelete()" />

  <!-- Manage device -->
  <app-modal [open]="!!manageDevice()" [wide]="true"
             [title]="i18n.t('مدیریت دستگاه', 'Manage device') + (manageDevice() ? ' — ' + manageDevice()!.name : '')"
             (close)="manageDevice.set(null)">
    <div class="tabs" role="tablist">
      <button type="button" class="tab-btn" [class.active]="manageTab() === 'operations'" (click)="setTab('operations')">
        <app-icon name="operations" [size]="17" /> {{ i18n.t('عملیات‌ها', 'Operations') }}
      </button>
      <button type="button" class="tab-btn" [class.active]="manageTab() === 'shells'" (click)="setTab('shells')">
        <app-icon name="shell" [size]="17" /> {{ i18n.t('شل‌ها', 'Shells') }}
      </button>
      <button type="button" class="tab-btn" [class.active]="manageTab() === 'executions'" (click)="setTab('executions')">
        <app-icon name="history" [size]="17" /> {{ i18n.t('تاریخچه اجرا', 'Execution history') }}
      </button>
      @if (manageDevice()?.terminal_enabled) {
        <button type="button" class="tab-btn" [class.active]="manageTab() === 'terminal'" (click)="setTab('terminal')">
          <app-icon name="terminal" [size]="17" /> {{ i18n.t('ترمینال دستگاه', 'Device terminal') }}
        </button>
      }
    </div>

    @if (manageTab() === 'operations') {
      @if (opsLoading()) { <div class="empty">{{ i18n.d('loading') }}</div> }
      <div class="form-grid">
        @for (op of operationDefs; track op.key) {
          <div class="field">
            <label><app-icon [name]="op.icon" [size]="15" /> {{ i18n.t(op.fa, op.en) }}</label>
            <select class="input" [(ngModel)]="operations[op.key]">
              <option [ngValue]="null">{{ i18n.t('— انتخاب نشده —', '— Not selected —') }}</option>
              @for (s of allShells(); track s.id) {
                <option [ngValue]="s.id">{{ s.name }}</option>
              }
            </select>
          </div>
        }
      </div>
      @if (!allShells().length && !opsLoading()) {
        <p class="muted">{{ i18n.t('هنوز شلی برای این دستگاه ساخته نشده است؛ از تب «شل‌ها» بسازید.', 'No shells exist for this device yet; create them in the Shells tab.') }}</p>
      }
      <div style="display:flex;justify-content:flex-end;margin-top:20px">
        <button type="button" class="btn btn-primary" [disabled]="opsSaving()" (click)="saveOperations()">
          <app-icon name="check" [size]="18" />{{ i18n.d('save') }}
        </button>
      </div>
    }

    @if (manageTab() === 'shells') {
      <div class="toolbar">
        <input class="input" [(ngModel)]="shellSearch" (ngModelChange)="onShellFilter()"
               [placeholder]="i18n.t('جستجوی شل…', 'Search shells…')" [attr.aria-label]="i18n.d('search')">
        <select class="input" [(ngModel)]="shellOrdering" (ngModelChange)="onShellFilter(true)"
                [attr.aria-label]="i18n.t('مرتب‌سازی', 'Ordering')">
          <option value="name">{{ i18n.t('نام (صعودی)', 'Name (ascending)') }}</option>
          <option value="-name">{{ i18n.t('نام (نزولی)', 'Name (descending)') }}</option>
        </select>
        <button type="button" class="btn btn-primary" (click)="openAddShell()">
          <app-icon name="plus" [size]="18" />{{ i18n.t('افزودن شل', 'Add shell') }}
        </button>
      </div>
      <div class="table-wrap">
        <table class="tbl">
          <thead><tr>
            <th>{{ i18n.t('نام شل', 'Shell name') }}</th>
            <th>{{ i18n.t('تعداد خطوط', 'Lines') }}</th>
            <th>{{ i18n.d('operations') }}</th>
          </tr></thead>
          <tbody>
            @for (s of shells(); track s.id) {
              <tr>
                <td class="mono" dir="ltr">{{ s.name }}</td>
                <td>{{ i18n.num(lineCount(s.body)) }}</td>
                <td><div class="ops">
                  <button type="button" class="btn btn-sm" (click)="openEditShell(s)">
                    <app-icon name="edit" [size]="16" />{{ i18n.d('edit') }}
                  </button>
                  <button type="button" class="btn btn-sm btn-danger" (click)="shellDeleteTarget.set(s)">
                    <app-icon name="trash" [size]="16" />{{ i18n.d('remove') }}
                  </button>
                </div></td>
              </tr>
            } @empty {
              <tr><td colspan="3"><div class="empty">{{ shellsLoading() ? i18n.d('loading') : i18n.d('noData') }}</div></td></tr>
            }
          </tbody>
        </table>
        <app-pager [page]="shellsPage()" [count]="shellsCount()" [pageSize]="20" (pageChange)="goShellsPage($event)" />
      </div>
    }

    @if (manageTab() === 'executions') {
      <div class="toolbar">
        <input class="input" [(ngModel)]="execSearch" (ngModelChange)="onExecFilter()"
               [placeholder]="i18n.t('جستجو در تاریخچه اجرا…', 'Search execution history…')" [attr.aria-label]="i18n.d('search')">
        <select class="input" [(ngModel)]="execStatus" (ngModelChange)="onExecFilter(true)"
                [attr.aria-label]="i18n.t('وضعیت', 'Status')">
          <option value="">{{ i18n.t('همه وضعیت‌ها', 'All statuses') }}</option>
          <option value="success">{{ i18n.t('موفق', 'Succeeded') }}</option>
          <option value="failed">{{ i18n.t('ناموفق', 'Failed') }}</option>
          <option value="running">{{ i18n.t('در حال اجرا', 'Running') }}</option>
        </select>
        <button type="button" class="btn icon-btn" (click)="loadExecutions()" [attr.aria-label]="i18n.t('بازنشانی', 'Refresh')">
          <app-icon name="refresh" [size]="19" />
        </button>
      </div>
      <div class="table-wrap">
        <table class="tbl">
          <thead><tr>
            <th>{{ i18n.t('شناسه لاگ', 'Log ID') }}</th>
            <th>{{ i18n.t('عملیات / شل', 'Operation / shell') }}</th>
            <th>{{ i18n.t('شروع', 'Started') }}</th>
            <th>{{ i18n.t('خاتمه', 'Finished') }}</th>
            <th>{{ i18n.t('وضعیت', 'Status') }}</th>
            <th>{{ i18n.d('operations') }}</th>
          </tr></thead>
          <tbody>
            @for (e of executions(); track e.id) {
              <tr>
                <td>{{ i18n.num(e.id) }}</td>
                <td>{{ operationLabel(e.operation) }}@if (e.shell_name) { <span class="mono muted" dir="ltr"> ({{ e.shell_name }})</span> }</td>
                <td>{{ i18n.date(e.started_at) }}</td>
                <td>{{ i18n.date(e.finished_at) }}</td>
                <td><span class="badge" [class.ok]="statusClass(e.status) === 'ok'"
                          [class.bad]="statusClass(e.status) === 'bad'"
                          [class.warn]="statusClass(e.status) === 'warn'">{{ statusLabel(e.status) }}</span></td>
                <td><button type="button" class="btn btn-sm" (click)="openLog(e)">
                  <app-icon name="eye" [size]="16" />{{ i18n.t('مشاهده لاگ', 'View log') }}
                </button></td>
              </tr>
            } @empty {
              <tr><td colspan="6"><div class="empty">{{ execLoading() ? i18n.d('loading') : i18n.d('noData') }}</div></td></tr>
            }
          </tbody>
        </table>
        <app-pager [page]="execPage()" [count]="execCount()" [pageSize]="20" (pageChange)="goExecPage($event)" />
      </div>
    }

    @if (manageTab() === 'terminal' && manageDevice()?.terminal_enabled) {
      <div class="device-terminal" dir="ltr" (click)="focusTerminal()">
        <div #termBox class="device-terminal-output">{{ terminalText() }}</div>
        <div class="device-terminal-line">
          <span class="device-terminal-prompt">{{ terminalPrompt() }}</span>
          <input #termInput class="device-terminal-input" [(ngModel)]="termCommand"
                 (keydown)="onTerminalKey($event)" [disabled]="termBusy()"
                 [attr.aria-label]="i18n.t('دستور ترمینال', 'Terminal command')"
                 autocomplete="off" autocapitalize="off" spellcheck="false">
          @if (termBusy()) { <span class="device-terminal-busy">…</span> }
        </div>
      </div>
      <p class="muted" style="margin-top:10px">{{ i18n.t('فقط دستور reload مجاز نیست؛ هر دستور ثبت می‌شود.', 'Only the reload command is not allowed; every command is logged.') }}</p>
    }
  </app-modal>

  <!-- Shell add / edit -->
  <app-modal [open]="shellFormOpen()" [wide]="true"
             [title]="editingShell() ? i18n.t('ویرایش شل', 'Edit shell') : i18n.t('افزودن شل', 'Add shell')"
             (close)="shellFormOpen.set(false)">
    <div class="field" style="margin-bottom:14px">
      <label>{{ i18n.t('نام شل (حتماً انگلیسی)', 'Shell name (English only)') }}</label>
      <input class="input mono" dir="ltr" [(ngModel)]="shellForm.name" autocomplete="off"
             [class.invalid]="(shellForm.name.trim() !== '' && !shellNameValid()) || !!sfe('name')">
      @if (shellForm.name.trim() !== '' && !shellNameValid()) {
        <span class="field-error">{{ i18n.t('نام شل باید انگلیسی باشد.', 'Shell name must be in English.') }}</span>
      }
      @if (sfe('name')) { <span class="field-error">{{ sfe('name') }}</span> }
    </div>
    <div class="field">
      <label>{{ i18n.t('متن شل', 'Shell body') }}</label>
      <textarea class="input mono" dir="ltr" rows="12" [(ngModel)]="shellForm.body" spellcheck="false"
                [class.invalid]="shellValidation().errors.length > 0 || !!sfe('body')"
                [placeholder]="'interface %interface_name%\n description %description%'"></textarea>
      @if (sfe('body')) { <span class="field-error">{{ sfe('body') }}</span> }
    </div>

    @if (shellValidation().errors.length) {
      <div style="margin-top:12px;display:flex;flex-direction:column;gap:6px">
        @for (err of shellValidation().errors; track err.line) {
          <div>
            <span class="mono" dir="ltr" style="color:var(--danger);font-weight:700">{{ i18n.num(err.line) }}: {{ err.text }}</span>
            <span class="field-error"> — {{ shellErrorText(err) }}</span>
          </div>
        }
      </div>
    }
    @if (shellForm.body.trim() !== '' && shellValidation().tooShort) {
      <p class="field-error" style="margin-top:10px">
        {{ i18n.t('دستورات باید زیر هم و حداقل دو خط باشند؛ شل تک‌خطی مجاز نیست.', 'Commands must be on separate lines, at least two lines; a single-line shell is not allowed.') }}
      </p>
    }

    <p class="muted" style="margin:16px 0 8px">{{ i18n.t('متغیرهای قابل استفاده (برای درج کلیک کنید):', 'Available variables (click to insert):') }}</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      @for (v of shellVariables; track v) {
        <button type="button" class="btn btn-sm mono" dir="ltr" (click)="insertVariable(v)">{{ v }}</button>
      }
    </div>

    <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:20px;flex-wrap:wrap">
      <button type="button" class="btn" (click)="shellFormOpen.set(false)">{{ i18n.d('cancel') }}</button>
      <button type="button" class="btn btn-primary" [disabled]="shellSaving() || !shellFormValid()" (click)="saveShell()">
        <app-icon name="check" [size]="18" />{{ i18n.d('save') }}
      </button>
    </div>
  </app-modal>

  <app-confirm-delete [open]="!!shellDeleteTarget()" [expected]="shellDeleteTarget()?.name ?? ''" [busy]="shellDeleteBusy()"
                      (close)="shellDeleteTarget.set(null)" (confirm)="confirmDeleteShell()" />

  <!-- Execution log -->
  <app-modal [open]="logOpen()" [wide]="true" [title]="i18n.t('لاگ اجرا', 'Execution log')" (close)="logOpen.set(false)">
    @if (logLoading()) {
      <div class="empty">{{ i18n.d('loading') }}</div>
    } @else if (logExec(); as e) {
      <p class="muted">
        {{ i18n.t('شناسه لاگ', 'Log ID') }}: {{ i18n.num(e.id) }} —
        {{ operationLabel(e.operation) }} —
        {{ i18n.date(e.started_at) }} ← {{ i18n.date(e.finished_at) }}
      </p>
      <div class="terminal">{{ e.log || i18n.t('خروجی ثبت نشده است.', 'No output was recorded.') }}</div>
    }
    <div style="display:flex;justify-content:flex-end;margin-top:20px">
      <button type="button" class="btn" (click)="logOpen.set(false)">{{ i18n.d('close') }}</button>
    </div>
  </app-modal>
  `,
})
export class DevicesPage {
  i18n = inject(I18n);
  private api = inject(Api);
  private toasts = inject(Toasts);

  readonly shellVariables = SHELL_VARIABLES;
  readonly operationDefs: { key: OperationKey; fa: string; en: string; icon: string }[] = [
    { key: 'initial_shell', fa: 'عملیات ایجاد اولیه', en: 'Initial creation operation', icon: 'plus' },
    { key: 'block_shell', fa: 'عملیات مسدودسازی', en: 'Block operation', icon: 'block' },
    { key: 'limit_shell', fa: 'عملیات محدودسازی', en: 'Limit operation', icon: 'limit' },
    { key: 'unblock_shell', fa: 'عملیات رفع مسدودی', en: 'Unblock operation', icon: 'check' },
    { key: 'unlimit_shell', fa: 'عملیات رفع محدودی', en: 'Unlimit operation', icon: 'gauge' },
  ];

  devices = signal<Device[]>([]);
  count = signal(0);
  page = signal(1);
  loading = signal(false);
  search = '';
  modelFilter = '';
  hostnameFilter = '';
  ordering = 'name';
  private filterTimer: ReturnType<typeof setTimeout> | null = null;

  formOpen = signal(false);
  editing = signal<Device | null>(null);
  form = { name: '', ip: '', ssh_port: 22, username: '', password: '' };
  formErrors = signal<Record<string, string[]>>({});
  saving = signal(false);

  testConfirm = signal<Device | null>(null);
  testOpen = signal(false);
  testBusy = signal(false);
  testResult = signal<TestResult | null>(null);

  deleteTarget = signal<Device | null>(null);
  deleteBusy = signal(false);

  manageDevice = signal<Device | null>(null);
  manageTab = signal<ManageTab>('operations');
  operations: Operations = {
    initial_shell: null, block_shell: null, limit_shell: null,
    unblock_shell: null, unlimit_shell: null,
  };
  opsLoading = signal(false);
  opsSaving = signal(false);
  allShells = signal<Shell[]>([]);

  shells = signal<Shell[]>([]);
  shellsCount = signal(0);
  shellsPage = signal(1);
  shellsLoading = signal(false);
  shellSearch = '';
  shellOrdering = 'name';
  private shellTimer: ReturnType<typeof setTimeout> | null = null;

  shellFormOpen = signal(false);
  editingShell = signal<Shell | null>(null);
  shellForm = { name: '', body: '' };
  shellFormErrors = signal<Record<string, string[]>>({});
  shellSaving = signal(false);
  shellDeleteTarget = signal<Shell | null>(null);
  shellDeleteBusy = signal(false);

  executions = signal<Execution[]>([]);
  execCount = signal(0);
  execPage = signal(1);
  execLoading = signal(false);
  execSearch = '';
  execStatus = '';
  private execTimer: ReturnType<typeof setTimeout> | null = null;
  logOpen = signal(false);
  logLoading = signal(false);
  logExec = signal<Execution | null>(null);

  terminalText = signal('');
  termCommand = '';
  termBusy = signal(false);
  @ViewChild('termBox') termBox?: ElementRef<HTMLDivElement>;
  @ViewChild('termInput') termInput?: ElementRef<HTMLInputElement>;
  private termHistory: string[] = [];
  private termHistoryIdx = -1;

  constructor() { this.load(); }

  fe(field: string): string { return this.formErrors()[field]?.[0] ?? ''; }
  sfe(field: string): string { return this.shellFormErrors()[field]?.[0] ?? ''; }
  formValid(): boolean {
    return !!this.form.name.trim() && !!this.form.ip.trim() && !!this.form.username.trim()
      && this.form.ssh_port >= 1 && this.form.ssh_port <= 65535
      && (!!this.editing() || !!this.form.password);
  }
  lineCount(body: string): number { return body.split('\n').filter((l) => l.trim()).length; }

  load(): void {
    this.loading.set(true);
    this.api.get<Paged<Device>>('devices/', {
      search: this.search, model: this.modelFilter, hostname: this.hostnameFilter,
      page: this.page(), page_size: 20, ordering: this.ordering,
    }).subscribe({
      next: (res) => { this.devices.set(res.results); this.count.set(res.count); this.loading.set(false); },
      error: () => { this.devices.set([]); this.count.set(0); this.loading.set(false); },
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
    this.form = { name: '', ip: '', ssh_port: 22, username: '', password: '' };
    this.formErrors.set({});
    this.formOpen.set(true);
  }
  openEdit(d: Device): void {
    this.editing.set(d);
    this.form = { name: d.name, ip: d.ip, ssh_port: d.ssh_port, username: d.username, password: '' };
    this.formErrors.set({});
    this.formOpen.set(true);
  }
  saveDevice(): void {
    const editing = this.editing();
    const payload: Record<string, string | number> = {
      name: this.form.name.trim(), ip: this.form.ip.trim(), ssh_port: this.form.ssh_port,
      username: this.form.username.trim(),
    };
    if (this.form.password) payload['password'] = this.form.password;
    this.saving.set(true);
    this.formErrors.set({});
    if (editing) {
      this.api.put<Device>(`devices/${editing.id}/`, payload).subscribe({
        next: () => {
          this.saving.set(false); this.formOpen.set(false);
          this.toasts.ok(this.i18n.t('اطلاعات اتصال ذخیره شد.', 'Connection info saved.'));
          this.load();
        },
        error: (err: ApiError) => { this.saving.set(false); this.formErrors.set(err.fields ?? {}); },
      });
    } else {
      this.api.post<Device & { test: TestResult }>('devices/', payload).subscribe({
        next: (res) => {
          this.saving.set(false); this.formOpen.set(false);
          this.load();
          this.testResult.set(res.test ?? null);
          this.testBusy.set(false);
          this.testOpen.set(true);
        },
        error: (err: ApiError) => { this.saving.set(false); this.formErrors.set(err.fields ?? {}); },
      });
    }
  }

  runTest(): void {
    const d = this.testConfirm();
    if (!d) return;
    this.testConfirm.set(null);
    this.testResult.set(null);
    this.testBusy.set(true);
    this.testOpen.set(true);
    this.api.post<TestResult>(`devices/${d.id}/test-connection/`, {}).subscribe({
      next: (res) => { this.testResult.set(res); this.testBusy.set(false); this.load(); },
      error: (err: ApiError) => {
        this.testResult.set({ ok: false, output: null, error: err.detail, model: null, hostname: null, os_version: null });
        this.testBusy.set(false);
      },
    });
  }

  confirmDelete(): void {
    const d = this.deleteTarget();
    if (!d) return;
    this.deleteBusy.set(true);
    this.api.delete(`devices/${d.id}/`, { confirm_name: d.name }).subscribe({
      next: () => {
        this.deleteBusy.set(false); this.deleteTarget.set(null);
        this.toasts.ok(this.i18n.t('دستگاه حذف شد.', 'Device deleted.'));
        this.load();
      },
      error: () => this.deleteBusy.set(false),
    });
  }

  openManage(d: Device): void {
    this.manageDevice.set(d);
    this.manageTab.set('operations');
    this.terminalText.set('');
    this.termCommand = '';
    this.shellsPage.set(1);
    this.execPage.set(1);
    this.loadOperations();
    this.loadAllShells();
    this.loadShells();
    this.loadExecutions();
  }
  setTab(tab: ManageTab): void {
    if (tab === 'terminal' && !this.manageDevice()?.terminal_enabled) tab = 'operations';
    this.manageTab.set(tab);
    if (tab === 'terminal') setTimeout(() => this.focusTerminal(), 60);
    if (tab === 'operations') { this.loadOperations(); this.loadAllShells(); }
    if (tab === 'shells') this.loadShells();
    if (tab === 'executions') this.loadExecutions();
  }

  loadOperations(): void {
    const d = this.manageDevice(); if (!d) return;
    this.opsLoading.set(true);
    this.api.get<Operations>(`devices/${d.id}/operations/`).subscribe({
      next: (res) => {
        this.operations = {
          initial_shell: res.initial_shell ?? null, block_shell: res.block_shell ?? null,
          limit_shell: res.limit_shell ?? null, unblock_shell: res.unblock_shell ?? null,
          unlimit_shell: res.unlimit_shell ?? null,
        };
        this.opsLoading.set(false);
      },
      error: () => this.opsLoading.set(false),
    });
  }
  saveOperations(): void {
    const d = this.manageDevice(); if (!d) return;
    this.opsSaving.set(true);
    this.api.put<Operations>(`devices/${d.id}/operations/`, { ...this.operations }).subscribe({
      next: () => {
        this.opsSaving.set(false);
        this.toasts.ok(this.i18n.t('عملیات‌ها ذخیره شد.', 'Operations saved.'));
      },
      error: () => this.opsSaving.set(false),
    });
  }

  loadAllShells(): void {
    const d = this.manageDevice(); if (!d) return;
    this.api.get<Paged<Shell>>(`devices/${d.id}/shells/`, { page: 1, page_size: 100, ordering: 'name' }).subscribe({
      next: (res) => this.allShells.set(res.results),
      error: () => this.allShells.set([]),
    });
  }
  loadShells(): void {
    const d = this.manageDevice(); if (!d) return;
    this.shellsLoading.set(true);
    this.api.get<Paged<Shell>>(`devices/${d.id}/shells/`, {
      search: this.shellSearch, page: this.shellsPage(), page_size: 20, ordering: this.shellOrdering,
    }).subscribe({
      next: (res) => { this.shells.set(res.results); this.shellsCount.set(res.count); this.shellsLoading.set(false); },
      error: () => { this.shells.set([]); this.shellsCount.set(0); this.shellsLoading.set(false); },
    });
  }
  onShellFilter(immediate = false): void {
    this.shellsPage.set(1);
    if (this.shellTimer) clearTimeout(this.shellTimer);
    if (immediate) { this.loadShells(); return; }
    this.shellTimer = setTimeout(() => this.loadShells(), 350);
  }
  goShellsPage(p: number): void { this.shellsPage.set(p); this.loadShells(); }

  shellValidation(): { ok: boolean; errors: ShellLineError[]; tooShort: boolean } {
    return validateShellBody(this.shellForm.body);
  }
  shellNameValid(): boolean { return isEnglishName(this.shellForm.name); }
  shellFormValid(): boolean { return this.shellNameValid() && this.shellValidation().ok; }
  shellErrorText(err: ShellLineError): string {
    return err.reason === 'non-english'
      ? this.i18n.t('دستورات باید انگلیسی باشند.', 'Commands must be in English.')
      : this.i18n.t('استفاده از دستورات پر ریسک مجاز نیست', 'Using high-risk commands is not allowed');
  }
  insertVariable(v: string): void {
    this.shellForm.body = this.shellForm.body ? `${this.shellForm.body} ${v}` : v;
  }
  openAddShell(): void {
    this.editingShell.set(null);
    this.shellForm = { name: '', body: '' };
    this.shellFormErrors.set({});
    this.shellFormOpen.set(true);
  }
  openEditShell(s: Shell): void {
    this.editingShell.set(s);
    this.shellForm = { name: s.name, body: s.body };
    this.shellFormErrors.set({});
    this.shellFormOpen.set(true);
  }
  saveShell(): void {
    const d = this.manageDevice(); if (!d || !this.shellFormValid()) return;
    const payload = { name: this.shellForm.name.trim(), body: this.shellForm.body };
    const editing = this.editingShell();
    this.shellSaving.set(true);
    this.shellFormErrors.set({});
    const done = (): void => {
      this.shellSaving.set(false); this.shellFormOpen.set(false);
      this.toasts.ok(this.i18n.t('شل ذخیره شد.', 'Shell saved.'));
      this.loadShells(); this.loadAllShells();
    };
    const fail = (err: ApiError): void => {
      this.shellSaving.set(false); this.shellFormErrors.set(err.fields ?? {});
    };
    if (editing) {
      this.api.put<Shell>(`devices/${d.id}/shells/${editing.id}/`, payload).subscribe({ next: done, error: fail });
    } else {
      this.api.post<Shell>(`devices/${d.id}/shells/`, payload).subscribe({ next: done, error: fail });
    }
  }
  confirmDeleteShell(): void {
    const d = this.manageDevice();
    const s = this.shellDeleteTarget();
    if (!d || !s) return;
    this.shellDeleteBusy.set(true);
    this.api.delete(`devices/${d.id}/shells/${s.id}/`, { confirm_name: s.name }).subscribe({
      next: () => {
        this.shellDeleteBusy.set(false); this.shellDeleteTarget.set(null);
        this.toasts.ok(this.i18n.t('شل حذف شد.', 'Shell deleted.'));
        this.loadShells(); this.loadAllShells();
      },
      error: () => this.shellDeleteBusy.set(false),
    });
  }

  loadExecutions(): void {
    const d = this.manageDevice(); if (!d) return;
    this.execLoading.set(true);
    this.api.get<Paged<Execution>>(`devices/${d.id}/executions/`, {
      search: this.execSearch, status: this.execStatus,
      page: this.execPage(), page_size: 20, ordering: '-started_at',
    }).subscribe({
      next: (res) => { this.executions.set(res.results); this.execCount.set(res.count); this.execLoading.set(false); },
      error: () => { this.executions.set([]); this.execCount.set(0); this.execLoading.set(false); },
    });
  }
  onExecFilter(immediate = false): void {
    this.execPage.set(1);
    if (this.execTimer) clearTimeout(this.execTimer);
    if (immediate) { this.loadExecutions(); return; }
    this.execTimer = setTimeout(() => this.loadExecutions(), 350);
  }
  goExecPage(p: number): void { this.execPage.set(p); this.loadExecutions(); }
  openLog(e: Execution): void {
    const d = this.manageDevice(); if (!d) return;
    this.logExec.set(null);
    this.logLoading.set(true);
    this.logOpen.set(true);
    this.api.get<Execution>(`devices/${d.id}/executions/${e.id}/`).subscribe({
      next: (res) => { this.logExec.set(res); this.logLoading.set(false); },
      error: () => { this.logExec.set(e); this.logLoading.set(false); },
    });
  }
  operationLabel(op: string): string {
    const map: Record<string, { fa: string; en: string }> = {
      initial: { fa: 'ایجاد اولیه', en: 'Initial creation' },
      initial_shell: { fa: 'ایجاد اولیه', en: 'Initial creation' },
      block: { fa: 'مسدودسازی', en: 'Block' },
      block_shell: { fa: 'مسدودسازی', en: 'Block' },
      limit: { fa: 'محدودسازی', en: 'Limit' },
      limit_shell: { fa: 'محدودسازی', en: 'Limit' },
      unblock: { fa: 'رفع مسدودی', en: 'Unblock' },
      unblock_shell: { fa: 'رفع مسدودی', en: 'Unblock' },
      unlimit: { fa: 'رفع محدودی', en: 'Unlimit' },
      unlimit_shell: { fa: 'رفع محدودی', en: 'Unlimit' },
      terminal: { fa: 'ترمینال', en: 'Terminal' },
    };
    const entry = map[op];
    return entry ? this.i18n.t(entry.fa, entry.en) : op;
  }
  statusClass(status: string): 'ok' | 'bad' | 'warn' {
    const s = status.toLowerCase();
    if (['success', 'succeeded', 'completed', 'ok', 'done'].includes(s)) return 'ok';
    if (['failed', 'failure', 'error'].includes(s)) return 'bad';
    return 'warn';
  }
  statusLabel(status: string): string {
    const map: Record<string, { fa: string; en: string }> = {
      success: { fa: 'موفق', en: 'Succeeded' },
      succeeded: { fa: 'موفق', en: 'Succeeded' },
      completed: { fa: 'موفق', en: 'Succeeded' },
      ok: { fa: 'موفق', en: 'Succeeded' },
      failed: { fa: 'ناموفق', en: 'Failed' },
      failure: { fa: 'ناموفق', en: 'Failed' },
      error: { fa: 'ناموفق', en: 'Failed' },
      running: { fa: 'در حال اجرا', en: 'Running' },
      pending: { fa: 'در انتظار', en: 'Pending' },
    };
    const entry = map[status.toLowerCase()];
    return entry ? this.i18n.t(entry.fa, entry.en) : status;
  }

  terminalPrompt(): string {
    const d = this.manageDevice();
    return `${d?.hostname || d?.name || 'device'}#`;
  }
  focusTerminal(): void { this.termInput?.nativeElement.focus(); }
  onTerminalKey(event: KeyboardEvent): void {
    if (event.key === 'Enter') { event.preventDefault(); this.sendTerminal(); return; }
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      if (!this.termHistory.length) return;
      this.termHistoryIdx = event.key === 'ArrowUp'
        ? Math.max(0, this.termHistoryIdx < 0 ? this.termHistory.length - 1 : this.termHistoryIdx - 1)
        : Math.min(this.termHistory.length, this.termHistoryIdx + 1);
      this.termCommand = this.termHistory[this.termHistoryIdx] ?? '';
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'l') {
      event.preventDefault(); this.terminalText.set('');
    }
  }
  sendTerminal(): void {
    const d = this.manageDevice();
    const command = this.termCommand.trim();
    if (!d || !command || this.termBusy()) return;
    this.termCommand = '';
    this.termHistory.push(command);
    this.termHistoryIdx = -1;
    this.appendTerminal(`${this.terminalPrompt()} ${command}\n`);
    if (isForbiddenTerminalCommand(command)) {
      this.appendTerminal(`${this.i18n.t('دستور reload مجاز نیست.', 'The reload command is not allowed.')}\n`);
      this.focusTerminal();
      return;
    }
    this.termBusy.set(true);
    this.api.post<TerminalResult>(`devices/${d.id}/terminal/`, { command }).subscribe({
      next: (res) => {
        this.termBusy.set(false);
        if (res.output) this.appendTerminal(res.output.endsWith('\n') ? res.output : `${res.output}\n`);
        if (res.error) this.appendTerminal(res.error.endsWith('\n') ? res.error : `${res.error}\n`);
        this.focusTerminal();
      },
      error: (err: ApiError) => {
        this.termBusy.set(false);
        this.appendTerminal(`${err.detail}\n`);
        this.focusTerminal();
      },
    });
  }
  private appendTerminal(text: string): void {
    this.terminalText.update((cur) => cur + text);
    setTimeout(() => {
      const el = this.termBox?.nativeElement;
      if (el) el.scrollTop = el.scrollHeight;
    }, 0);
  }
}
