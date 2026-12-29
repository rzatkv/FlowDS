import { Component, Input, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, Paged } from '../core/api';
import { I18n } from '../core/i18n';
import { Icon } from '../shared/icon';
import { DatePicker } from '../shared/date-picker';
import { Modal, Pager } from '../shared/ui';

type LogRow = Record<string, unknown>;

interface Column { key: string; fa: string; en: string }

const COLUMN_DEFS: Column[] = [
  { key: 'created_at', fa: 'زمان', en: 'Time' },
  { key: 'level', fa: 'سطح', en: 'Level' },
  { key: 'username', fa: 'کاربر', en: 'User' },
  { key: 'actor', fa: 'انجام‌دهنده', en: 'Actor' },
  { key: 'recipient', fa: 'گیرنده', en: 'Recipient' },
  { key: 'result', fa: 'نتیجه', en: 'Result' },
  { key: 'detail', fa: 'جزئیات', en: 'Details' },
  { key: 'device', fa: 'دستگاه', en: 'Device' },
  { key: 'device_name', fa: 'دستگاه', en: 'Device' },
  { key: 'action', fa: 'عملیات', en: 'Action' },
  { key: 'message', fa: 'پیام', en: 'Message' },
  { key: 'command', fa: 'دستور', en: 'Command' },
  { key: 'method', fa: 'متد', en: 'Method' },
  { key: 'path', fa: 'مسیر', en: 'Path' },
  { key: 'status_code', fa: 'کد وضعیت', en: 'Status code' },
  { key: 'ip', fa: 'آی‌پی', en: 'IP' },
];

/** Shared logs table, parameterized by endpoint/title/icon. Columns are
 *  derived from the fields actually present in the returned rows. */
@Component({
  selector: 'app-logs-page', standalone: true,
  imports: [FormsModule, Icon, Modal, Pager, DatePicker],
  template: `
  <section class="page">
    <div class="page-head">
      <span class="head-icon"><app-icon [name]="icon" [size]="26" /></span>
      <div style="flex:1;min-width:160px"><h1>{{ i18n.d(titleKey) }}</h1></div>
      <button type="button" class="btn" (click)="load()"><app-icon name="refresh" [size]="18" />{{ i18n.t('بازخوانی', 'Refresh') }}</button>
    </div>
    <div class="card">
      <div class="toolbar">
        <input class="input" [placeholder]="i18n.d('search')" [value]="search"
               (input)="search = $any($event.target).value; page = 1; load()">
        <span style="flex:0 1 200px"><app-date-picker [value]="dateFrom" [label]="i18n.t('از تاریخ', 'From date')" (valueChange)="dateFrom = $event; page = 1; load()"></app-date-picker></span>
        <span style="flex:0 1 200px"><app-date-picker [value]="dateTo" [label]="i18n.t('تا تاریخ', 'To date')" (valueChange)="dateTo = $event; page = 1; load()"></app-date-picker></span>
        @if (filterKind === 'level') {
          <select class="input" [value]="level" (change)="level = $any($event.target).value; page = 1; load()"
                  [attr.aria-label]="i18n.t('سطح', 'Level')">
            <option value="">{{ i18n.t('همه سطح‌ها', 'All levels') }}</option>
            <option value="debug">{{ i18n.t('اشکال‌زدایی', 'Debug') }}</option>
            <option value="info">{{ i18n.t('اطلاعات', 'Info') }}</option>
            <option value="warning">{{ i18n.t('هشدار', 'Warning') }}</option>
            <option value="error">{{ i18n.t('خطا', 'Error') }}</option>
            <option value="critical">{{ i18n.t('بحرانی', 'Critical') }}</option>
          </select>
        }
        @if (filterKind === 'status') {
          <select class="input" [value]="status" (change)="status = $any($event.target).value; page = 1; load()"
                  [attr.aria-label]="i18n.t('کد وضعیت', 'Status code')">
            <option value="">{{ i18n.t('همه وضعیت‌ها', 'All statuses') }}</option>
            <option value="2xx">{{ i18n.t('موفق (2xx)', 'Success (2xx)') }}</option>
            <option value="4xx">{{ i18n.t('خطای کاربر (4xx)', 'Client error (4xx)') }}</option>
            <option value="5xx">{{ i18n.t('خطای سرور (5xx)', 'Server error (5xx)') }}</option>
          </select>
        }
      </div>

      @if (loading() && !rows().length) { <p class="empty">{{ i18n.d('loading') }}</p> }
      @else if (!rows().length) { <p class="empty">{{ i18n.d('noData') }}</p> }
      @else {
        <div class="table-wrap"><table class="tbl">
          <thead><tr>
            @for (col of columns(); track col.key) { <th>{{ i18n.t(col.fa, col.en) }}</th> }
            <th>{{ i18n.d('operations') }}</th>
          </tr></thead>
          <tbody>
            @for (row of rows(); track row['id'] ?? $index) {
              <tr>
                @for (col of columns(); track col.key) {
                  <td>
                    @if (col.key === 'created_at') { {{ i18n.date(text(row, col.key)) }} }
                    @else if (col.key === 'level') {
                      <span class="badge" [class.bad]="isBadLevel(row)" [class.warn]="isWarnLevel(row)" [class.ok]="!isBadLevel(row) && !isWarnLevel(row)">{{ levelLabel(row) }}</span>
                    }
                    @else if (col.key === 'result') {
                      <span class="badge" [class.ok]="text(row, col.key) === 'success'" [class.bad]="text(row, col.key) === 'failure'">{{ text(row, col.key) === 'success' ? i18n.t('موفق', 'Success') : i18n.t('ناموفق', 'Failed') }}</span>
                    }
                    @else if (col.key === 'status_code') {
                      <span class="badge" [class.ok]="statusClass(row) === 'ok'" [class.warn]="statusClass(row) === 'warn'" [class.bad]="statusClass(row) === 'bad'">{{ i18n.num(text(row, col.key)) }}</span>
                    }
                    @else if (col.key === 'command' || col.key === 'path' || col.key === 'ip' || col.key === 'method') {
                      <span class="mono" dir="ltr" style="word-break:break-all">{{ text(row, col.key) }}</span>
                    }
                    @else { <span style="word-break:break-word">{{ text(row, col.key) }}</span> }
                  </td>
                }
                <td><div class="ops">
                  <button type="button" class="btn btn-sm icon-btn" (click)="detail.set(row)"
                          [attr.aria-label]="i18n.t('مشاهده جزئیات', 'View details')"><app-icon name="eye" [size]="17" /></button>
                </div></td>
              </tr>
            }
          </tbody>
        </table></div>
        <app-pager [page]="page" [count]="count()" [pageSize]="pageSize" (pageChange)="page = $event; load()" />
      }
    </div>

    <app-modal [open]="!!detail()" [title]="i18n.t('جزئیات لاگ', 'Log details')" [wide]="true" (close)="detail.set(null)">
      @if (detail()) {
        <pre class="terminal" dir="ltr" style="margin:0">{{ json(detail()!) }}</pre>
      }
      <div style="display:flex;justify-content:flex-end;margin-top:16px">
        <button type="button" class="btn" (click)="detail.set(null)">{{ i18n.d('close') }}</button>
      </div>
    </app-modal>
  </section>`,
})
export class LogsPageBase implements OnInit {
  @Input() endpoint = 'logs/system/';
  @Input() titleKey = 'logsSystem';
  @Input() icon = 'logs';
  @Input() filterKind: 'level' | 'status' | '' = 'level';

  i18n = inject(I18n);
  private api = inject(Api);
  rows = signal<LogRow[]>([]);
  count = signal(0);
  loading = signal(true);
  detail = signal<LogRow | null>(null);
  search = ''; dateFrom = ''; dateTo = ''; level = ''; status = '';
  page = 1; pageSize = 20;

  ngOnInit(): void { this.load(); }

  load(): void {
    this.loading.set(true);
    const params: Record<string, string | number> = {
      search: this.search, page: this.page, page_size: this.pageSize,
    };
    if (this.dateFrom) params['date_from'] = this.dateFrom;
    if (this.dateTo) params['date_to'] = this.dateTo;
    if (this.filterKind === 'level' && this.level) params['level'] = this.level;
    if (this.filterKind === 'status' && this.status) params['status'] = this.status;
    this.api.get<Paged<LogRow>>(this.endpoint, params).subscribe({
      next: (r) => { this.rows.set(r.results ?? []); this.count.set(r.count ?? 0); this.loading.set(false); },
      error: () => this.loading.set(false),
    });
  }

  columns(): Column[] {
    const first = this.rows()[0];
    if (!first) return [];
    let present = COLUMN_DEFS.filter((c) => c.key in first && first[c.key] !== null && first[c.key] !== undefined);
    if ('recipient' in first) {
      present = present.filter((c) => ['created_at', 'recipient', 'result', 'detail'].includes(c.key));
    }
    // Always show a message-like column even if the payload uses another name.
    if (!('recipient' in first) && !present.some((c) => c.key === 'message' || c.key === 'action' || c.key === 'command')) {
      present.push({ key: 'message', fa: 'پیام', en: 'Message' });
    }
    if (!present.some((c) => c.key === 'created_at')) {
      present.unshift({ key: 'created_at', fa: 'زمان', en: 'Time' });
    }
    return present;
  }

  text(row: LogRow, key: string): string {
    const v = row[key];
    if (v === null || v === undefined || v === '') {
      if (key === 'message') {
        const alt = row['detail'] ?? row['description'] ?? row['action'];
        return alt === null || alt === undefined ? '—' : String(alt);
      }
      return '—';
    }
    if (typeof v === 'object') {
      const obj = v as Record<string, unknown>;
      const label = obj['name'] ?? obj['username'] ?? obj['device_name'];
      return label !== undefined ? String(label) : JSON.stringify(v);
    }
    return String(v);
  }

  isBadLevel(row: LogRow): boolean {
    const l = String(row['level'] ?? '').toLowerCase();
    return l === 'error' || l === 'critical';
  }
  isWarnLevel(row: LogRow): boolean {
    return String(row['level'] ?? '').toLowerCase() === 'warning';
  }
  levelLabel(row: LogRow): string {
    const l = String(row['level'] ?? '').toLowerCase();
    const labels: Record<string, [string, string]> = {
      debug: ['اشکال‌زدایی', 'Debug'], info: ['اطلاعات', 'Info'],
      warning: ['هشدار', 'Warning'], error: ['خطا', 'Error'], critical: ['بحرانی', 'Critical'],
    };
    const pair = labels[l];
    return pair ? this.i18n.t(pair[0], pair[1]) : (l || '—');
  }
  statusClass(row: LogRow): 'ok' | 'warn' | 'bad' | '' {
    const code = Number(row['status_code']);
    if (!code) return '';
    if (code < 300) return 'ok';
    if (code < 500) return 'warn';
    return 'bad';
  }
  json(row: LogRow): string { return JSON.stringify(row, null, 2); }
}

@Component({
  selector: 'app-system-logs-page', standalone: true, imports: [LogsPageBase],
  template: `<app-logs-page endpoint="logs/system/" titleKey="logsSystem" icon="logs" filterKind="level" />`,
})
export class SystemLogsPage {}

@Component({
  selector: 'app-terminal-logs-page', standalone: true, imports: [LogsPageBase],
  template: `<app-logs-page endpoint="logs/terminal/" titleKey="logsTerminal" icon="logs-terminal" filterKind="level" />`,
})
export class TerminalLogsPage {}

@Component({
  selector: 'app-api-logs-page', standalone: true, imports: [LogsPageBase],
  template: `<app-logs-page endpoint="logs/api/" titleKey="logsApi" icon="logs-api" filterKind="status" />`,
})
export class ApiLogsPage {}

@Component({
  selector: 'app-admin-logs-page', standalone: true, imports: [LogsPageBase],
  template: `<app-logs-page endpoint="logs/admin/" titleKey="logsAdmin" icon="logs-admin" filterKind="level" />`,
})
export class AdminLogsPage {}

@Component({
  selector: 'app-email-logs-page', standalone: true, imports: [LogsPageBase],
  template: `<app-logs-page endpoint="logs/email/" titleKey="logsEmail" icon="email" filterKind="" />`,
})
export class EmailLogsPage {}

@Component({
  selector: 'app-sms-logs-page', standalone: true, imports: [LogsPageBase],
  template: `<app-logs-page endpoint="logs/sms/" titleKey="logsSms" icon="sms" filterKind="" />`,
})
export class SmsLogsPage {}
