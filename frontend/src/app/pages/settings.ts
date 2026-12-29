import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, ApiError, Toasts } from '../core/api';
import { Auth, StaffUser } from '../core/auth';
import { DICT, I18n, Lang, SUPPORTED_LANGS, TRANSLATIONS } from '../core/i18n';
import { Modal } from '../shared/ui';
import { Theme } from '../core/theme';
import { Icon } from '../shared/icon';

type SettingsTab = 'general' | 'captcha' | 'sms' | 'email' | 'theme' | 'session' | 'languages' | 'connections' | 'security';

function pick(obj: Record<string, unknown>, keys: string[]): unknown {
  for (const k of keys) if (obj[k] !== undefined && obj[k] !== null) return obj[k];
  return undefined;
}
function asBool(v: unknown): boolean { return v === true || v === 'true' || v === 1; }
function asText(v: unknown): string { return typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v); }

@Component({
  selector: 'app-settings-page', standalone: true,
  imports: [FormsModule, Icon, Modal],
  template: `
  <section class="page settings-page">
    <div class="page-head settings-head">
      <span class="head-icon"><app-icon name="settings" [size]="26" /></span>
      <div style="flex:1;min-width:160px"><h1>{{ i18n.d('settings') }}</h1></div>
    </div>

    @if (loading()) { <p class="empty">{{ i18n.d('loading') }}</p> }
    @else {
    <div class="card settings-card">
      <div class="settings-tiles" role="tablist">
        @for (tile of tiles; track tile.id) {
          <button type="button" class="settings-tile" [class.active]="popup() === tile.id"
                  (click)="openTile(tile.id)" role="tab" [attr.aria-selected]="popup() === tile.id">
            <span class="tile-icon"><app-icon [name]="tile.icon" [size]="24" /></span>
            <span class="tile-title">{{ i18n.t(tile.fa, tile.en) }}</span>
            <span class="tile-desc">{{ i18n.t(tile.descFa, tile.descEn) }}</span>
          </button>
        }
      </div>

    </div>
    <app-modal [open]="popup() !== ''" [title]="popupTitle()"
               [wide]="popup() === 'languages' || popup() === 'sms' || popup() === 'email'"
               (close)="closePopup()">
      @if (tab() === 'general') {
        <div class="settings-panel form-grid">
          <div class="field">
            <label>{{ i18n.t('نام پنل (فارسی)', 'Panel name (Persian)') }}</label>
            <input class="input" [(ngModel)]="form.panel_name_fa" name="panel_name_fa" autocomplete="off">
          </div>
          <div class="field">
            <label>{{ i18n.t('نام پنل (انگلیسی)', 'Panel name (English)') }}</label>
            <input class="input" dir="ltr" [(ngModel)]="form.panel_name_en" name="panel_name_en" autocomplete="off">
          </div>
          <div class="field">
            <label>{{ i18n.d('language') }}</label>
            <select class="input" [value]="form.language" (change)="setLanguage($any($event.target).value)">
              @for (l of langs; track l.code) {
                <option [value]="l.code">{{ l.native }}</option>
              }
            </select>
          </div>
        </div>
      }

      @if (tab() === 'captcha') {
        <div class="settings-panel settings-stack">
          <div class="settings-section">
            <label class="check settings-check">
              <input type="checkbox" [(ngModel)]="form.google_captcha_enabled" name="google_captcha_enabled">
              <app-icon name="google" [size]="19" />
              <span>{{ i18n.t('کپچای گوگل', 'Google captcha') }}</span>
            </label>
            <div class="form-grid" style="margin-top:14px">
              <div class="field">
                <label>{{ i18n.t('کلید سایت', 'Site key') }}</label>
                <input class="input mono" dir="ltr" [(ngModel)]="form.google_captcha_site_key"
                       name="google_captcha_site_key" autocomplete="off"
                       [class.invalid]="!!errors()['google_captcha_site_key']">
                @if (errors()['google_captcha_site_key']) { <span class="field-error">{{ errors()['google_captcha_site_key'][0] }}</span> }
              </div>
              <div class="field">
                <label>{{ i18n.t('کلید محرمانه', 'Secret key') }}</label>
                <input class="input mono" dir="ltr" type="password" [(ngModel)]="form.google_captcha_secret"
                       name="google_captcha_secret" autocomplete="new-password"
                       [placeholder]="secretSaved.google ? i18n.t('ذخیره شده است؛ برای تغییر مقدار جدید وارد کنید', 'Saved; enter a new value to change it') : ''"
                       [class.invalid]="!!errors()['google_captcha_secret']">
                @if (errors()['google_captcha_secret']) { <span class="field-error">{{ errors()['google_captcha_secret'][0] }}</span> }
              </div>
            </div>
          </div>
          <label class="check settings-check settings-section">
            <input type="checkbox" [(ngModel)]="form.custom_captcha_enabled" name="custom_captcha_enabled">
            <app-icon name="shield" [size]="19" />
            <span>{{ i18n.t('کپچای سفارشی', 'Custom captcha') }}</span>
          </label>
        </div>
      }

      @if (tab() === 'sms') {
        <div class="settings-panel settings-stack">
          <div class="field" style="max-width:360px">
            <label>{{ i18n.t('ارائه‌دهنده پیامک', 'SMS provider') }}</label>
            <select class="input" [(ngModel)]="form.sms_provider" name="sms_provider">
              <option value="melipayamak">{{ i18n.t('ملی پیامک', 'Melipayamak') }}</option>
              <option value="ippanel">IPPanel</option>
            </select>
          </div>

          @if (form.sms_provider === 'melipayamak') {
            <div class="form-grid">
              <div class="field">
                <label>{{ i18n.t('نام کاربری ملی پیامک', 'Melipayamak username') }}</label>
                <input class="input" dir="ltr" [(ngModel)]="form.sms_username" name="sms_username" autocomplete="off">
              </div>
              <div class="field">
                <label>{{ i18n.t('رمز عبور ملی پیامک', 'Melipayamak password') }}</label>
                <input class="input" dir="ltr" type="password" [(ngModel)]="form.sms_password" name="sms_password"
                       autocomplete="new-password"
                       [placeholder]="secretSaved.smsPassword ? i18n.t('ذخیره شده است؛ برای تغییر مقدار جدید وارد کنید', 'Saved; enter a new value to change it') : ''">
              </div>
              <div class="field">
                <label>{{ i18n.t('شماره ارسال‌کننده', 'Sender number') }}</label>
                <input class="input" dir="ltr" [(ngModel)]="form.sms_from" name="sms_from" autocomplete="off">
              </div>
            </div>
          } @else {
            <div class="form-grid">
              <div class="field">
                <label>{{ i18n.t('کلید API آی‌پی‌پنل', 'IPPanel API key') }}</label>
                <input class="input mono" dir="ltr" type="password" [(ngModel)]="form.sms_api_key" name="sms_api_key"
                       autocomplete="new-password"
                       [placeholder]="secretSaved.smsApiKey ? i18n.t('ذخیره شده است؛ برای تغییر مقدار جدید وارد کنید', 'Saved; enter a new value to change it') : ''">
              </div>
              <div class="field">
                <label>{{ i18n.t('شماره ارسال‌کننده', 'Sender number') }}</label>
                <input class="input" dir="ltr" [(ngModel)]="form.sms_from" name="sms_from" autocomplete="off">
              </div>
              <div class="field">
                <label>{{ i18n.t('کد پترن', 'Pattern code') }}</label>
                <input class="input mono" dir="ltr" [(ngModel)]="form.sms_pattern" name="sms_pattern" autocomplete="off">
              </div>
            </div>
          }

          <div class="field">
            <label>{{ i18n.t('قالب پیامک اعلان ترافیک', 'Traffic alert SMS template') }}</label>
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px">
              @for (v of smsVars; track v) {
                <button type="button" class="btn btn-sm mono var-chip" dir="ltr" (click)="insertVar(v)">{{ v }}</button>
              }
            </div>
            <textarea #smsTemplate class="input" rows="4" [(ngModel)]="form.sms_template" name="sms_template"
                      [placeholder]="i18n.t('متن پیامک با متغیرهای بالا', 'SMS text using the variables above')"></textarea>
            <span class="muted">{{ i18n.t('متغیرها هنگام ارسال با نام سرور، درصد مصرف و نام مشتری جایگزین می‌شوند.', 'Variables are replaced with the server name, usage percent and client name when sending.') }}</span>
          </div>
        </div>
      }

      @if (tab() === 'email') {
        <div class="settings-panel settings-stack">
          <div class="form-grid">
            <div class="field">
              <label>{{ i18n.t('نشانی سرور ایمیل', 'Email server host') }}</label>
              <input class="input mono" dir="ltr" [(ngModel)]="form.email_host" name="email_host" autocomplete="off"
                     placeholder="mail.example.com">
            </div>
            <div class="field">
              <label>{{ i18n.t('پورت', 'Port') }}</label>
              <input class="input" type="number" min="1" max="65535" step="1" dir="ltr"
                     [(ngModel)]="form.email_port" name="email_port">
            </div>
            <div class="field">
              <label>{{ i18n.t('نام کاربری', 'Username') }}</label>
              <input class="input mono" dir="ltr" [(ngModel)]="form.email_username" name="email_username" autocomplete="off">
            </div>
            <div class="field">
              <label>{{ i18n.t('رمز عبور', 'Password') }}</label>
              <input class="input" dir="ltr" type="password" [(ngModel)]="form.email_password" name="email_password"
                     autocomplete="new-password"
                     [placeholder]="secretSaved.email ? i18n.t('ذخیره شده است؛ برای تغییر مقدار جدید وارد کنید', 'Saved; enter a new value to change it') : ''">
            </div>
            <div class="field">
              <label>{{ i18n.t('آدرس فرستنده', 'Sender address') }}</label>
              <input class="input mono" dir="ltr" type="email" [(ngModel)]="form.email_from_address"
                     name="email_from_address" autocomplete="off" placeholder="noreply@example.com">
            </div>
            <div class="field">
              <label>{{ i18n.t('نام فرستنده', 'Sender name') }}</label>
              <input class="input" [(ngModel)]="form.email_from_name" name="email_from_name" autocomplete="off">
            </div>
            <div class="field">
              <label>{{ i18n.t('امنیت اتصال', 'Connection security') }}</label>
              <select class="input" [(ngModel)]="form.email_security" name="email_security">
                <option value="tls">TLS</option>
                <option value="ssl">SSL</option>
                <option value="none">{{ i18n.t('بدون رمزنگاری', 'None') }}</option>
              </select>
            </div>
            <div class="field">
              <label>{{ i18n.t('مهلت اتصال (ثانیه)', 'Timeout (seconds)') }}</label>
              <input class="input" type="number" min="1" max="120" step="1" dir="ltr"
                     [(ngModel)]="form.email_timeout" name="email_timeout">
            </div>
          </div>
          <span class="muted">{{ i18n.t('بازیابی رمز عبور و اعلان‌های ایمیلی ترافیک از همین تنظیمات ارسال می‌شوند. تا وقتی نشانی سرور خالی است، تنظیمات ایمیلی پنل فعال نیست.', 'Password recovery and traffic alert emails are sent with these settings. While the server host is empty, panel email settings are inactive.') }}</span>
          <div class="settings-section">
            <div class="form-grid">
              <div class="field">
                <label>{{ i18n.t('ایمیل آزمایشی', 'Test email') }}</label>
                <input class="input mono" dir="ltr" type="email" [(ngModel)]="testEmailTo" name="test_email_to"
                       autocomplete="off" placeholder="you@example.com">
              </div>
              <div class="field" style="justify-content:flex-end">
                <button type="button" class="btn btn-ghost" [disabled]="testBusy() || !testEmailTo.trim()"
                        (click)="sendTestEmail()">
                  <app-icon name="mail-send" [size]="17" />{{ i18n.t('ارسال آزمایشی', 'Send test') }}
                </button>
              </div>
            </div>
            @if (testResult()) { <p class="muted" dir="auto">{{ testResult() }}</p> }
          </div>
        </div>
      }

      @if (tab() === 'theme') {
        <div class="settings-panel settings-stack">
          <div class="field">
            <label>{{ i18n.t('حالت نمایش', 'Display mode') }}</label>
            <div class="segment">
              <button type="button" class="btn segment-btn" [class.btn-primary]="theme.mode() === 'light'" (click)="theme.setMode('light')">
                <app-icon name="sun" [size]="18" />{{ i18n.t('روشن', 'Light') }}
              </button>
              <button type="button" class="btn segment-btn" [class.btn-primary]="theme.mode() === 'dark'" (click)="theme.setMode('dark')">
                <app-icon name="moon" [size]="18" />{{ i18n.t('تیره', 'Dark') }}
              </button>
              <button type="button" class="btn segment-btn" [class.btn-primary]="theme.mode() === 'auto'" (click)="theme.setMode('auto')">
                <app-icon name="auto-theme" [size]="18" />{{ i18n.t('خودکار', 'Auto') }}
              </button>
            </div>
          </div>
          <div class="field">
            <label>{{ i18n.t('رنگ تم', 'Theme color') }} ({{ i18n.num(theme.presets.length) }})</label>
            <div class="swatch-grid">
              @for (preset of theme.presets; track preset.id) {
                <button type="button" class="swatch" (click)="theme.setPreset(preset.id)"
                        [attr.aria-label]="preset.id" [title]="preset.id"
                        [style.background]="preset.light.gradient"
                        [style.outline]="theme.preset() === preset.id ? '3px solid var(--accent)' : 'none'"
                        [style.outline-offset]="'3px'"
                        style="width:52px;height:52px;border-radius:50%;border:none;cursor:pointer;display:grid;place-items:center;color:#fff">
                  @if (theme.preset() === preset.id) { <app-icon name="check" [size]="22" /> }
                </button>
              }
            </div>
          </div>
        </div>
      }

      @if (tab() === 'session') {
        <div class="settings-panel form-grid">
          <div class="field">
            <label>{{ i18n.t('مدت نشست پرسنل (ساعت)', 'Staff session duration (hours)') }}</label>
            <input class="input" type="number" min="1" max="720" step="1" dir="ltr"
                   [(ngModel)]="form.session_duration_hours" name="session_duration_hours"
                   [class.invalid]="!!errors()['session_duration_hours']">
            @if (errors()['session_duration_hours']) { <span class="field-error">{{ errors()['session_duration_hours'][0] }}</span> }
            <span class="muted">{{ i18n.t('پس از این مدت، پرسنل باید دوباره وارد شوند.', 'After this duration, staff must sign in again.') }}</span>
          </div>
        </div>
      }

      @if (tab() === 'languages') {
        <div class="settings-panel settings-stack">
          <div class="toolbar settings-toolbar">
            <select class="input" style="flex:0 1 220px" [(ngModel)]="editLang" name="editLang"
                    (ngModelChange)="langPage.set(1)"
                    [attr.aria-label]="i18n.t('زبان ویرایش', 'Language to edit')">
              @for (l of langs; track l.code) {
                <option [value]="l.code">{{ l.native }}</option>
              }
            </select>
            <input class="input" style="flex:1 1 220px" [(ngModel)]="langSearch" name="langSearch"
                   (ngModelChange)="langPage.set(1)"
                   [placeholder]="i18n.t('جست‌وجوی متن…', 'Search text…')"
                   [attr.aria-label]="i18n.t('جست‌وجو', 'Search')">
            <button type="button" class="btn btn-ghost" (click)="resetLanguage()">
              <app-icon name="refresh" [size]="16" />{{ i18n.t('بازنشانی به پیش‌فرض', 'Reset to default') }}
            </button>
          </div>
          <div class="table-wrap">
            <table class="tbl">
              <thead><tr>
                <th>{{ i18n.t('متن منبع', 'Source text') }}</th>
                <th>{{ i18n.t('ترجمه فعلی', 'Current translation') }}</th>
                <th>{{ i18n.d('operations') }}</th>
              </tr></thead>
              <tbody>
                @for (key of langKeysPage(); track key) {
                  <tr>
                    <td dir="ltr" style="text-align:start">{{ key }}</td>
                    <td>{{ currentText(key) }}</td>
                    <td>
                      <button type="button" class="btn btn-ghost btn-sm" (click)="openEditText(key)">
                        <app-icon name="edit" [size]="15" />{{ i18n.d('edit') }}
                      </button>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <div class="settings-pager">
            <button type="button" class="btn btn-ghost btn-sm" [disabled]="langPage() <= 1"
                    (click)="langPage.set(langPage() - 1)">{{ i18n.t('قبلی', 'Previous') }}</button>
            <span class="muted">{{ i18n.num(langPage()) }} / {{ i18n.num(langPages()) }}</span>
            <button type="button" class="btn btn-ghost btn-sm" [disabled]="langPage() >= langPages()"
                    (click)="langPage.set(langPage() + 1)">{{ i18n.t('بعدی', 'Next') }}</button>
          </div>
        </div>
      }

      @if (tab() === 'connections') {
        <div class="settings-panel settings-stack">
          <div class="settings-section">
            <label class="check settings-check">
              <input type="checkbox" [(ngModel)]="form.google_login_enabled" name="google_login_enabled">
              <app-icon name="google" [size]="19" />
              <span>{{ i18n.t('ورود با گوگل', 'Sign in with Google') }}</span>
            </label>
            <div class="form-grid" style="margin-top:14px">
              <div class="field">
                <label>{{ i18n.t('شناسه مشتری گوگل (Client ID)', 'Google Client ID') }}</label>
                <input class="input mono" dir="ltr" [(ngModel)]="form.google_client_id"
                       name="google_client_id" autocomplete="off">
              </div>
            </div>
          </div>
          <div class="settings-section">
            <label class="check settings-check">
              <input type="checkbox" [(ngModel)]="form.telegram_login_enabled" name="telegram_login_enabled">
              <app-icon name="telegram" [size]="19" />
              <span>{{ i18n.t('ورود با تلگرام', 'Sign in with Telegram') }}</span>
            </label>
            <div class="form-grid" style="margin-top:14px">
              <div class="field">
                <label>{{ i18n.t('نام کاربری ربات تلگرام', 'Telegram bot username') }}</label>
                <input class="input mono" dir="ltr" [(ngModel)]="form.telegram_bot_username"
                       name="telegram_bot_username" autocomplete="off" placeholder="@botname">
              </div>
              <div class="field">
                <label>{{ i18n.t('توکن ربات تلگرام', 'Telegram bot token') }}</label>
                <input class="input mono" dir="ltr" type="password" [(ngModel)]="form.telegram_bot_token"
                       name="telegram_bot_token" autocomplete="new-password"
                       [placeholder]="secretSaved.telegram ? i18n.t('ذخیره شده است؛ برای تغییر مقدار جدید وارد کنید', 'Saved; enter a new value to change it') : ''">
              </div>
            </div>
          </div>
          <span class="muted">{{ i18n.t('دکمه هر روش ورود فقط وقتی در صفحه ورود نشان داده می‌شود که اینجا فعال و تنظیم شده باشد.', 'Each sign-in button appears on the login page only when enabled and configured here.') }}</span>
        </div>
      }

      @if (tab() === 'security') {
        <div class="settings-panel settings-stack">
          <div class="settings-section">
            <label class="check settings-check">
              <input type="checkbox" [(ngModel)]="form.terminal_enabled" name="terminal_enabled">
              <app-icon name="terminal" [size]="19" />
              <span>{{ i18n.t('ترمینال دستگاه‌ها فعال باشد', 'Enable device terminal') }}</span>
            </label>
            <p class="muted">{{ i18n.t('وقتی خاموش است، تب ترمینال برای هیچ دستگاهی نشان داده نمی‌شود. اگر دستگاهی انتخاب شود، ترمینال فقط برای همان دستگاه‌ها فعال است؛ بدون انتخاب، برای همه دستگاه‌ها فعال است.', 'When off, the terminal tab is hidden for every device. If devices are selected, the terminal works only on those; with no selection it works on all devices.') }}</p>
            @if (form.terminal_enabled) {
              <div class="field">
                <label>{{ i18n.t('فقط این دستگاه‌ها (اختیاری)', 'Only these devices (optional)') }}</label>
                <div style="display:flex;gap:8px;flex-wrap:wrap">
                  @for (d of terminalDevices(); track d.id) {
                    <button type="button" class="btn btn-sm" [class.btn-primary]="form.terminal_device_ids.includes(d.id)"
                            (click)="toggleTerminalDevice(d.id)">{{ d.name }}</button>
                  } @empty {
                    <span class="muted">{{ i18n.t('دستگاهی ثبت نشده است.', 'No devices registered.') }}</span>
                  }
                </div>
              </div>
            }
          </div>
        </div>
      }

      <div class="settings-savebar">
        <button type="button" class="btn btn-ghost" (click)="closePopup()">{{ i18n.d('cancel') }}</button>
        <button type="button" class="btn btn-primary" [disabled]="busy()" (click)="save()">
          <app-icon name="check" [size]="18" />{{ i18n.d('save') }}
        </button>
      </div>
    </app-modal>
    }
    <app-modal [open]="editTextKey() !== ''" [title]="i18n.t('ویرایش ترجمه', 'Edit translation')"
               (close)="editTextKey.set('')">
      <div class="field">
        <label>{{ i18n.t('متن منبع', 'Source text') }}</label>
        <p dir="ltr" style="text-align:start;margin:0">{{ editTextKey() }}</p>
      </div>
      <div class="field" style="margin-top:14px">
        <label>{{ i18n.t('ترجمه', 'Translation') }}</label>
        <textarea class="input" rows="3" [(ngModel)]="editTextValue" name="editTextValue"></textarea>
      </div>
      <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:20px;flex-wrap:wrap">
        <button type="button" class="btn btn-ghost" (click)="editTextKey.set('')">{{ i18n.d('cancel') }}</button>
        <button type="button" class="btn btn-primary" [disabled]="busy()" (click)="saveText()">
          {{ i18n.d('save') }}
        </button>
      </div>
    </app-modal>
  </section>`,
  styles: [`
    .settings-page{max-width:1180px}
    .settings-head{margin-bottom:22px}
    .settings-card{padding:24px;border-radius:24px;overflow:hidden}
    .settings-card::before{content:"";position:absolute;inset:0 0 auto 0;height:4px;
      background:var(--accent-gradient);opacity:.9;pointer-events:none}
    .settings-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:14px}
    .settings-tile{display:flex;flex-direction:column;align-items:flex-start;gap:6px;text-align:start;
      padding:18px;border-radius:19px;cursor:pointer;font:inherit;color:var(--text);
      border:1px solid color-mix(in srgb,var(--accent) 14%,var(--border));
      background:linear-gradient(165deg,color-mix(in srgb,var(--surface) 92%,transparent),
        color-mix(in srgb,var(--accent) 6%,var(--surface-2)));
      box-shadow:0 10px 26px color-mix(in srgb,var(--accent) 8%,rgba(20,18,60,.07));
      transition:transform .18s,box-shadow .18s,border-color .18s}
    .settings-tile:hover{transform:translateY(-3px);
      box-shadow:0 16px 34px color-mix(in srgb,var(--accent) 16%,rgba(20,18,60,.1))}
    .settings-tile.active{border-color:var(--accent);
      background:linear-gradient(165deg,var(--accent-soft),color-mix(in srgb,var(--accent) 12%,var(--surface)))}
    .tile-icon{display:grid;place-items:center;width:48px;height:48px;border-radius:15px;color:#fff;
      background:var(--accent-gradient);box-shadow:0 10px 22px color-mix(in srgb,var(--accent) 38%,transparent)}
    .tile-title{font-weight:900;font-size:15.5px}
    .tile-desc{font-size:12.5px;color:var(--muted);line-height:1.7}
    .settings-tabs{display:flex;gap:6px;flex-wrap:wrap;padding:6px;margin-bottom:22px;
      border:1px solid color-mix(in srgb,var(--accent) 16%,var(--border));border-radius:18px;
      background:linear-gradient(160deg,color-mix(in srgb,var(--surface-2) 88%,transparent),
        color-mix(in srgb,var(--accent) 7%,var(--surface-2)));
      box-shadow:inset 0 2px 8px rgba(20,18,60,.06)}
    .settings-tabs .tab-btn{display:inline-flex;align-items:center;gap:8px;border-radius:13px;
      padding:11px 16px;transition:transform .18s,background .2s,color .2s,box-shadow .2s}
    .settings-tabs .tab-btn:hover{transform:translateY(-1px)}
    .settings-panel{position:relative;padding:22px;border-radius:20px;
      border:1px solid color-mix(in srgb,var(--accent) 13%,var(--border));
      background:linear-gradient(165deg,color-mix(in srgb,var(--surface) 90%,transparent),
        color-mix(in srgb,var(--accent) 5%,var(--surface-2)));
      box-shadow:0 12px 32px color-mix(in srgb,var(--accent) 8%,rgba(20,18,60,.07)),
        inset 0 1px 0 color-mix(in srgb,#fff 50%,transparent);
      animation:panel-in .35s cubic-bezier(.22,1,.36,1) both}
    @keyframes panel-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
    .settings-stack{display:grid;gap:18px}
    .settings-section{padding:18px;border-radius:17px;
      border:1px solid color-mix(in srgb,var(--accent) 12%,var(--border));
      background:color-mix(in srgb,var(--surface) 82%,transparent);
      box-shadow:inset 0 1px 0 color-mix(in srgb,#fff 45%,transparent)}
    .settings-check{font-weight:800}
    .settings-check input{width:21px;height:21px;flex:none}
    .settings-page .field{gap:8px}
    .settings-page .field label{font-size:13.5px}
    .settings-page .input{min-height:46px}
    .settings-page textarea.input{min-height:auto;line-height:1.8;resize:vertical}
    .var-chip{border-radius:999px;padding:6px 13px;font-size:12.5px;
      background:var(--accent-soft);color:var(--accent);border-color:transparent}
    .var-chip:hover{background:var(--accent-gradient);color:#fff}
    .segment{display:inline-flex;gap:5px;flex-wrap:wrap;padding:5px;border-radius:16px;
      border:1px solid color-mix(in srgb,var(--accent) 16%,var(--border));
      background:color-mix(in srgb,var(--surface-2) 85%,transparent);
      box-shadow:inset 0 2px 8px rgba(20,18,60,.06)}
    .segment-btn{border:none;box-shadow:none;background:transparent;border-radius:12px}
    .segment-btn:hover{box-shadow:none;color:var(--accent)}
    .segment-btn.btn-primary{color:#fff;box-shadow:0 10px 22px color-mix(in srgb,var(--accent) 38%,transparent)}
    .swatch-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(52px,1fr));gap:14px;max-width:720px}
    .swatch{box-shadow:0 10px 22px rgba(20,18,60,.18),inset 0 2px 3px rgba(255,255,255,.5),
        inset 0 -6px 12px rgba(0,0,0,.18);
      transition:transform .18s cubic-bezier(.22,1,.36,1),box-shadow .18s}
    .swatch:hover{transform:translateY(-3px) scale(1.06);
      box-shadow:0 16px 30px rgba(20,18,60,.24),inset 0 2px 3px rgba(255,255,255,.55),
        inset 0 -6px 12px rgba(0,0,0,.18)}
    .settings-toolbar{margin:0;padding:14px;border-radius:17px;
      border:1px solid color-mix(in srgb,var(--accent) 12%,var(--border));
      background:color-mix(in srgb,var(--surface) 82%,transparent)}
    .settings-pager{display:flex;gap:10px;align-items:center;justify-content:center;flex-wrap:wrap}
    .settings-savebar{display:flex;justify-content:flex-end;margin-top:22px;padding-top:18px;
      border-top:1px solid color-mix(in srgb,var(--accent) 13%,var(--border))}
    .settings-title{margin:0 0 18px;display:flex;gap:9px;align-items:center;flex-wrap:wrap;
      font-size:18px;font-weight:900}
    .settings-title app-icon{color:var(--accent)}
    @media (max-width:700px){
      .settings-card{padding:16px;border-radius:20px}
      .settings-panel{padding:16px;border-radius:17px}
      .settings-tabs{flex-wrap:nowrap;overflow-x:auto}
      .settings-tabs .tab-btn{white-space:nowrap}
      .segment{display:flex}
      .segment-btn{flex:1;justify-content:center}
      .settings-savebar .btn{width:100%;justify-content:center}
    }
  `],
})
export class SettingsPage implements OnInit {
  i18n = inject(I18n);
  theme = inject(Theme);
  private api = inject(Api);
  private toasts = inject(Toasts);
  readonly langs = SUPPORTED_LANGS;
  readonly smsVars = ['%servername%', '%percentage%', '%clientname%'];
  readonly tiles: { id: SettingsTab; icon: string; fa: string; en: string; descFa: string; descEn: string }[] = [
    { id: 'general', icon: 'globe', fa: 'عمومی', en: 'General', descFa: 'نام پنل و زبان', descEn: 'Panel name and language' },
    { id: 'captcha', icon: 'shield', fa: 'کپچا', en: 'Captcha', descFa: 'کپچای گوگل و سفارشی', descEn: 'Google and custom captcha' },
    { id: 'sms', icon: 'sms', fa: 'پیامک', en: 'SMS', descFa: 'ارائه‌دهنده و قالب پیامک', descEn: 'SMS provider and template' },
    { id: 'email', icon: 'email', fa: 'ایمیل', en: 'Email', descFa: 'سرور ارسال و فرستنده ایمیل', descEn: 'Email server and sender' },
    { id: 'connections', icon: 'network', fa: 'اتصال‌ها', en: 'Connections', descFa: 'ورود با گوگل و تلگرام', descEn: 'Google and Telegram sign-in' },
    { id: 'theme', icon: 'palette', fa: 'تم', en: 'Theme', descFa: 'حالت نمایش و رنگ تم', descEn: 'Display mode and theme color' },
    { id: 'session', icon: 'lock', fa: 'نشست', en: 'Session', descFa: 'مدت نشست پرسنل', descEn: 'Staff session duration' },
    { id: 'languages', icon: 'globe', fa: 'زبان‌ها', en: 'Languages', descFa: 'ویرایش ترجمه‌ها', descEn: 'Edit translations' },
    { id: 'security', icon: 'shield', fa: 'امنیت', en: 'Security', descFa: 'ترمینال دستگاه‌ها', descEn: 'Device terminal' },
  ];
  tab = signal<SettingsTab>('general');
  popup = signal<SettingsTab | ''>('');
  openTile(id: SettingsTab): void { this.errors.set({}); this.tab.set(id); this.popup.set(id); }
  closePopup(): void { if (!this.editTextKey()) this.popup.set(''); }
  popupTitle(): string {
    const tile = this.tiles.find((t) => t.id === this.popup());
    return tile ? this.i18n.t(tile.fa, tile.en) : this.i18n.d('settings');
  }
  loading = signal(true);
  busy = signal(false);
  errors = signal<Record<string, string[]>>({});
  secretSaved = { google: false, smsPassword: false, smsApiKey: false, telegram: false, email: false };
  editLang: Lang = 'fa';
  langSearch = '';
  langPage = signal(1);
  editTextKey = signal('');
  terminalDevices = signal<{ id: number; name: string }[]>([]);
  editTextValue = '';
  form = {
    panel_name_fa: '', panel_name_en: '', language: 'fa' as Lang,
    google_captcha_enabled: false, google_captcha_site_key: '', google_captcha_secret: '',
    custom_captcha_enabled: false,
    sms_provider: 'melipayamak', sms_username: '', sms_password: '',
    sms_from: '', sms_api_key: '', sms_pattern: '', sms_template: '', session_duration_hours: 24,
    google_login_enabled: false, google_client_id: '',
    telegram_login_enabled: false, telegram_bot_username: '', telegram_bot_token: '',
    terminal_enabled: true, terminal_device_ids: [] as number[],
    email_host: '', email_port: 587, email_username: '', email_password: '',
    email_from_address: '', email_from_name: '', email_security: 'tls', email_timeout: 15,
  };
  testEmailTo = '';
  testBusy = signal(false);
  testResult = signal('');

  ngOnInit(): void {
    this.api.get<Record<string, unknown>>('settings/').subscribe({
      next: (s) => { this.apply(s ?? {}); this.loading.set(false); },
      error: () => this.loading.set(false),
    });
    this.api.get<{ results: { id: number; name: string }[] }>('devices/', { page: 1, page_size: 100 })
      .subscribe({ next: (r) => this.terminalDevices.set(r.results ?? []), error: () => this.terminalDevices.set([]) });
  }

  private apply(s: Record<string, unknown>): void {
    this.form.panel_name_fa = asText(pick(s, ['panel_name_fa', 'panel_name']));
    this.form.panel_name_en = asText(pick(s, ['panel_name_en']));
    const lang = asText(pick(s, ['language', 'lang']));
    this.form.language = SUPPORTED_LANGS.some((l) => l.code === lang) ? (lang as Lang) : 'fa';
    this.form.google_captcha_enabled = asBool(pick(s, ['google_captcha_enabled', 'captcha_google_enabled']));
    this.form.google_captcha_site_key = asText(pick(s, ['google_captcha_site_key', 'captcha_google_site_key']));
    this.form.custom_captcha_enabled = asBool(pick(s, ['custom_captcha_enabled', 'captcha_custom_enabled']));
    const provider = asText(pick(s, ['sms_provider']));
    this.form.sms_provider = provider === 'ippanel' ? 'ippanel' : 'melipayamak';
    this.form.sms_username = asText(pick(s, ['sms_username']));
    this.form.sms_from = asText(pick(s, ['sms_from', 'sms_sender', 'sms_from_number']));
    this.form.sms_pattern = asText(pick(s, ['sms_pattern', 'sms_pattern_code']));
    this.form.sms_template = asText(pick(s, ['sms_template']));
    const sessionHours = Number(pick(s, ['session_hours', 'session_duration_hours']));
    if (Number.isFinite(sessionHours) && sessionHours > 0) this.form.session_duration_hours = sessionHours;
    this.form.google_login_enabled = asBool(pick(s, ['google_login_enabled']));
    this.form.google_client_id = asText(pick(s, ['google_client_id']));
    this.form.telegram_login_enabled = asBool(pick(s, ['telegram_login_enabled']));
    this.form.telegram_bot_username = asText(pick(s, ['telegram_bot_username']));
    this.form.email_host = asText(pick(s, ['email_host']));
    const emailPort = Number(pick(s, ['email_port']));
    if (Number.isFinite(emailPort) && emailPort > 0) this.form.email_port = emailPort;
    this.form.email_username = asText(pick(s, ['email_username']));
    this.form.email_from_address = asText(pick(s, ['email_from_address']));
    this.form.email_from_name = asText(pick(s, ['email_from_name']));
    const emailSecurity = asText(pick(s, ['email_security']));
    this.form.email_security = ['tls', 'ssl', 'none'].includes(emailSecurity) ? emailSecurity : 'tls';
    const emailTimeout = Number(pick(s, ['email_timeout']));
    if (Number.isFinite(emailTimeout) && emailTimeout > 0) this.form.email_timeout = emailTimeout;
    this.form.terminal_enabled = pick(s, ['terminal_enabled']) === undefined ? true : asBool(pick(s, ['terminal_enabled']));
    const termIds = pick(s, ['terminal_device_ids']);
    this.form.terminal_device_ids = Array.isArray(termIds) ? termIds.filter((x): x is number => typeof x === 'number') : [];
    this.secretSaved.telegram = asBool(pick(s, ['has_telegram_bot_token', 'telegram_bot_token_set']));
    this.secretSaved.google = asBool(pick(s, ['google_captcha_secret_set', 'has_google_secret', 'has_google_captcha_secret']));
    this.secretSaved.smsPassword = asBool(pick(s, ['sms_password_set', 'has_sms_password']));
    this.secretSaved.email = asBool(pick(s, ['has_email_password', 'email_password_set']));
    this.secretSaved.smsApiKey = asBool(pick(s, ['sms_api_key_set', 'has_sms_api_key']));
    // Write-only secrets are never populated from the server.
    this.form.google_captcha_secret = '';
    this.form.telegram_bot_token = '';
    this.form.sms_password = '';
    this.form.sms_api_key = '';
    this.form.email_password = '';
  }

  setLanguage(value: string): void {
    const lang: Lang = SUPPORTED_LANGS.some((l) => l.code === value) ? (value as Lang) : 'fa';
    this.form.language = lang;
    this.i18n.setLang(lang);
  }

  insertVar(variable: string): void {
    this.form.sms_template = `${this.form.sms_template}${variable}`;
  }

  private allKeys(): string[] {
    const keys = new Set<string>();
    for (const table of Object.values(TRANSLATIONS)) {
      for (const k of Object.keys(table ?? {})) keys.add(k);
    }
    for (const entry of Object.values(DICT)) keys.add(entry.en);
    return [...keys].sort();
  }
  private filteredKeys(): string[] {
    const q = this.langSearch.trim().toLowerCase();
    const keys = this.allKeys();
    if (!q) return keys;
    return keys.filter((k) => k.toLowerCase().includes(q)
      || this.currentText(k).toLowerCase().includes(q));
  }
  langPages(): number { return Math.max(1, Math.ceil(this.filteredKeys().length / 20)); }
  langKeysPage(): string[] {
    const start = (this.langPage() - 1) * 20;
    return this.filteredKeys().slice(start, start + 20);
  }
  currentText(key: string): string {
    const override = this.i18n.overrides()[this.editLang]?.[key];
    if (override) return override;
    if (this.editLang === 'en') return key;
    if (this.editLang === 'fa') {
      const entry = Object.values(DICT).find((e) => e.en === key);
      return entry ? entry.fa : key;
    }
    return TRANSLATIONS[this.editLang]?.[key] ?? key;
  }
  openEditText(key: string): void {
    this.editTextKey.set(key);
    this.editTextValue = this.currentText(key);
  }
  saveText(): void {
    const key = this.editTextKey();
    if (!key) return;
    const overrides = { ...(this.i18n.overrides()[this.editLang] ?? {}), [key]: this.editTextValue };
    this.busy.set(true);
    this.api.patch(`i18n/${this.editLang}/`, { overrides }).subscribe({
      next: () => {
        this.busy.set(false);
        this.i18n.setOverrides(this.editLang, overrides);
        this.editTextKey.set('');
        this.toasts.ok(this.i18n.t('ترجمه ذخیره شد.', 'Translation saved.'));
      },
      error: () => this.busy.set(false),
    });
  }
  resetLanguage(): void {
    this.busy.set(true);
    this.api.patch(`i18n/${this.editLang}/`, { reset: true, overrides: {} }).subscribe({
      next: () => {
        this.busy.set(false);
        this.i18n.setOverrides(this.editLang, {});
        this.toasts.ok(this.i18n.t('ترجمه‌ها به پیش‌فرض بازگشت.', 'Translations reset to default.'));
      },
      error: () => this.busy.set(false),
    });
  }

  toggleTerminalDevice(id: number): void {
    this.form.terminal_device_ids = this.form.terminal_device_ids.includes(id)
      ? this.form.terminal_device_ids.filter((x) => x !== id)
      : [...this.form.terminal_device_ids, id];
  }

  sendTestEmail(): void {
    if (this.testBusy() || !this.testEmailTo.trim()) return;
    this.testBusy.set(true); this.testResult.set('');
    this.api.post<{ sent?: boolean; detail?: string; error?: string }>(
      'settings/email/test/', { to: this.testEmailTo.trim() }, false).subscribe({
      next: (r) => {
        this.testBusy.set(false);
        this.testResult.set(r?.detail ?? this.i18n.t('ایمیل آزمایشی ارسال شد.', 'Test email sent.'));
      },
      error: (e: ApiError) => {
        this.testBusy.set(false);
        this.testResult.set(e.detail || this.i18n.t('ارسال ایمیل آزمایشی ناموفق بود.', 'Test email failed.'));
      },
    });
  }

  save(): void {
    if (this.busy()) return;
    this.busy.set(true); this.errors.set({});
    const body: Record<string, unknown> = {
      panel_name_fa: this.form.panel_name_fa.trim(),
      panel_name_en: this.form.panel_name_en.trim(),
      language: this.form.language,
      captcha_google_enabled: this.form.google_captcha_enabled,
      google_site_key: this.form.google_captcha_site_key.trim(),
      captcha_custom_enabled: this.form.custom_captcha_enabled,
      google_login_enabled: this.form.google_login_enabled,
      google_client_id: this.form.google_client_id.trim(),
      telegram_login_enabled: this.form.telegram_login_enabled,
      telegram_bot_username: this.form.telegram_bot_username.trim().replace(/^@/, ''),
      sms_provider: this.form.sms_provider,
      sms_username: this.form.sms_username.trim(),
      sms_sender: this.form.sms_from.trim(),
      sms_pattern: this.form.sms_pattern.trim(),
      sms_template: this.form.sms_template,
      terminal_enabled: this.form.terminal_enabled,
      terminal_device_ids: this.form.terminal_device_ids,
      email_host: this.form.email_host.trim(),
      email_port: Math.min(65535, Math.max(1, Math.round(this.form.email_port || 587))),
      email_username: this.form.email_username.trim(),
      email_from_address: this.form.email_from_address.trim(),
      email_from_name: this.form.email_from_name.trim(),
      email_security: this.form.email_security,
      email_timeout: Math.min(120, Math.max(1, Math.round(this.form.email_timeout || 15))),
      session_hours: Math.min(720, Math.max(1, Math.round(this.form.session_duration_hours || 24))),
    };
    // Only non-empty secret fields are sent, so saved secrets stay untouched.
    if (this.form.google_captcha_secret) body['google_secret'] = this.form.google_captcha_secret;
    if (this.form.telegram_bot_token) body['telegram_bot_token'] = this.form.telegram_bot_token;
    if (this.form.sms_password) body['sms_password'] = this.form.sms_password;
    if (this.form.sms_api_key) body['sms_api_key'] = this.form.sms_api_key;
    if (this.form.email_password) body['email_password'] = this.form.email_password;
    this.api.patch<Record<string, unknown>>('settings/', body).subscribe({
      next: (s) => {
        this.busy.set(false);
        if (s && typeof s === 'object') this.apply(s);
        this.i18n.setLang(this.form.language);
        this.popup.set('');
        this.toasts.ok(this.i18n.t('تنظیمات ذخیره شد.', 'Settings saved.'));
      },
      error: (e: ApiError) => { this.busy.set(false); this.errors.set(e.fields ?? {}); },
    });
  }
}

@Component({
  selector: 'app-profile-page', standalone: true,
  imports: [FormsModule, Icon, Modal],
  template: `
  <section class="page settings-page">
    <div class="page-head settings-head">
      <span class="head-icon"><app-icon name="profile" [size]="26" /></span>
      <div style="flex:1;min-width:160px"><h1>{{ i18n.d('profile') }}</h1></div>
    </div>

    @if (loading()) { <p class="empty">{{ i18n.d('loading') }}</p> }
    @else {
    <div class="settings-stack">
      <form class="card settings-card" (ngSubmit)="saveProfile()">
        <h2 class="settings-title">
          <app-icon name="profile" [size]="21" />{{ i18n.t('اطلاعات پروفایل', 'Profile information') }}
        </h2>
        <div class="profile-hero">
          <span class="profile-avatar">
            @if (avatarPreview()) { <img [src]="avatarPreview()" alt=""> }
            @else { <app-icon name="profile" [size]="44" /> }
            <label class="profile-avatar-btn" [attr.aria-label]="i18n.t('تغییر عکس', 'Change photo')">
              <app-icon name="edit" [size]="16" />
              <input type="file" accept="image/png,image/jpeg,image/webp" (change)="pickAvatar($event)" hidden>
            </label>
          </span>
          <div class="profile-hero-text">
            <strong>{{ form.first_name }} {{ form.last_name }}</strong>
            <span dir="ltr">{{ form.username }}</span>
            @if (errors()['avatar']) { <span class="field-error">{{ errors()['avatar'][0] }}</span> }
          </div>
        </div>
        <div class="form-grid">
          <div class="field">
            <label>{{ i18n.t('نام کاربری', 'Username') }}</label>
            <input class="input" dir="ltr" [(ngModel)]="form.username" name="username" required
                   [class.invalid]="!!errors()['username']" autocomplete="username">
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
            <label>{{ i18n.t('ایمیل', 'Email') }}</label>
            <input class="input" dir="ltr" type="email" [(ngModel)]="form.email" name="email"
                   [class.invalid]="!!errors()['email']" autocomplete="email">
            @if (errors()['email']) { <span class="field-error">{{ errors()['email'][0] }}</span> }
          </div>
          <div class="field">
            <label>{{ i18n.t('شماره همراه', 'Phone') }}</label>
            <input class="input" dir="ltr" type="tel" [(ngModel)]="form.phone" name="phone"
                   [class.invalid]="!!errors()['phone']" autocomplete="tel">
            @if (errors()['phone']) { <span class="field-error">{{ errors()['phone'][0] }}</span> }
          </div>
        </div>
        <div style="display:flex;justify-content:flex-end;margin-top:18px">
          <button type="submit" class="btn btn-primary" [disabled]="busy()">
            <app-icon name="check" [size]="18" />{{ i18n.d('save') }}
          </button>
        </div>
      </form>

      <div class="card settings-card">
        <h2 class="settings-title">
          <app-icon name="lock" [size]="21" />{{ i18n.t('تغییر رمز عبور', 'Change password') }}
        </h2>
        <p class="muted">{{ i18n.t('برای امنیت حساب، رمز عبور فعلی و رمز عبور جدید را در پنجره تغییر رمز وارد کنید.', 'For account security, enter your current and new password in the change-password window.') }}</p>
        <div style="display:flex;justify-content:flex-end;margin-top:18px">
          <button type="button" class="btn btn-primary" (click)="openPassword()">
            <app-icon name="lock" [size]="18" />{{ i18n.t('تغییر رمز عبور', 'Change password') }}
          </button>
        </div>
      </div>

      <app-modal [open]="passwordOpen()" [title]="i18n.t('تغییر رمز عبور', 'Change password')"
                 (close)="closePassword()">
        <form (ngSubmit)="changePassword()">
          <div class="field">
            <label>{{ i18n.t('رمز عبور فعلی', 'Current password') }}</label>
            <input class="input" dir="ltr" type="password" [(ngModel)]="password.current" name="current_password"
                   required autocomplete="current-password" autofocus [class.invalid]="!!errors()['current_password']">
            @if (errors()['current_password']) { <span class="field-error">{{ errors()['current_password'][0] }}</span> }
          </div>
          <div class="field" style="margin-top:16px">
            <label>{{ i18n.t('رمز عبور جدید', 'New password') }}</label>
            <input class="input" dir="ltr" type="password" [(ngModel)]="password.next" name="new_password"
                   required autocomplete="new-password" [class.invalid]="!!errors()['new_password']">
            @if (errors()['new_password']) { <span class="field-error">{{ errors()['new_password'][0] }}</span> }
          </div>
          <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:22px;flex-wrap:wrap">
            <button type="button" class="btn" [disabled]="busy()" (click)="closePassword()">
              {{ i18n.d('cancel') }}
            </button>
            <button type="submit" class="btn btn-primary" [disabled]="busy() || !password.current || !password.next">
              <app-icon name="lock" [size]="18" />{{ i18n.t('تغییر رمز عبور', 'Change password') }}
            </button>
          </div>
        </form>
      </app-modal>

      <div class="card settings-card">
        <h2 class="settings-title">
          <app-icon name="shield" [size]="21" />{{ i18n.t('تأیید دو مرحله‌ای', 'Two-factor authentication') }}
          @if (twoFactor()) { <span class="badge ok">{{ i18n.t('فعال', 'Enabled') }}</span> }
          @else { <span class="badge warn">{{ i18n.t('غیرفعال', 'Disabled') }}</span> }
        </h2>

        @if (!twoFactor() && !setup()) {
          <p class="muted">{{ i18n.t('با فعال‌سازی، هنگام ورود علاوه بر رمز عبور کد یک‌بارمصرف برنامه احراز هویت هم لازم است.', 'When enabled, signing in also requires a one-time code from your authenticator app.') }}</p>
          <button type="button" class="btn btn-primary" [disabled]="busy()" (click)="startSetup()">
            <app-icon name="shield" [size]="18" />{{ i18n.t('شروع فعال‌سازی', 'Start setup') }}
          </button>
        }

        @if (setup()) {
          <p>{{ i18n.t('کلید زیر را در برنامه احراز هویت وارد کنید یا نشانی را اسکن کنید، سپس کد شش‌رقمی را وارد کنید:', 'Enter the secret below in your authenticator app or scan the URL, then enter the six-digit code:') }}</p>
          <div class="field">
            <label>{{ i18n.t('کلید محرمانه', 'Secret key') }}</label>
            <span style="display:flex;gap:6px">
              <input class="input mono" dir="ltr" readonly [value]="setup()!.secret" style="flex:1;min-width:0">
              <button type="button" class="btn btn-sm icon-btn" (click)="copy(setup()!.secret)"
                      [attr.aria-label]="i18n.t('کپی', 'Copy')"><app-icon name="copy" [size]="17" /></button>
            </span>
          </div>
          <div class="field" style="margin-top:14px">
            <label>{{ i18n.t('نشانی احراز هویت', 'Authenticator URL') }}</label>
            <span style="display:flex;gap:6px">
              <input class="input mono" dir="ltr" readonly [value]="setup()!.otpauth_url" style="flex:1;min-width:0">
              <button type="button" class="btn btn-sm icon-btn" (click)="copy(setup()!.otpauth_url)"
                      [attr.aria-label]="i18n.t('کپی', 'Copy')"><app-icon name="copy" [size]="17" /></button>
            </span>
          </div>
          <form (ngSubmit)="enable()" style="margin-top:16px">
            <div class="field" style="max-width:280px">
              <label>{{ i18n.t('کد تأیید', 'Verification code') }}</label>
              <input class="input mono" dir="ltr" inputmode="numeric" autocomplete="one-time-code"
                     [(ngModel)]="code" name="code" required [class.invalid]="!!errors()['code']">
              @if (errors()['code']) { <span class="field-error">{{ errors()['code'][0] }}</span> }
            </div>
            <div style="display:flex;gap:10px;margin-top:16px;flex-wrap:wrap">
              <button type="submit" class="btn btn-primary" [disabled]="busy() || !code.trim()">
                <app-icon name="check" [size]="18" />{{ i18n.t('فعال‌سازی', 'Enable') }}
              </button>
              <button type="button" class="btn" (click)="setup.set(null); code = ''">{{ i18n.d('cancel') }}</button>
            </div>
          </form>
        }

        @if (twoFactor()) {
          <form (ngSubmit)="disable()">
            <div class="field" style="max-width:280px">
              <label>{{ i18n.t('کد تأیید برای غیرفعال‌سازی', 'Verification code to disable') }}</label>
              <input class="input mono" dir="ltr" inputmode="numeric" autocomplete="one-time-code"
                     [(ngModel)]="code" name="disable_code" required [class.invalid]="!!errors()['code']">
              @if (errors()['code']) { <span class="field-error">{{ errors()['code'][0] }}</span> }
            </div>
            <button type="submit" class="btn btn-danger" style="margin-top:16px" [disabled]="busy() || !code.trim()">
              <app-icon name="x" [size]="18" />{{ i18n.t('غیرفعال‌سازی تأیید دو مرحله‌ای', 'Disable two-factor authentication') }}
            </button>
          </form>
        }
      </div>
    </div>
    }
  </section>`,
  styles: [`
    .settings-page{max-width:1180px}
    .settings-head{margin-bottom:22px}
    .settings-card{padding:24px;border-radius:24px;overflow:hidden}
    .settings-card::before{content:"";position:absolute;inset:0 0 auto 0;height:4px;
      background:var(--accent-gradient);opacity:.9;pointer-events:none}
    .settings-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:14px;margin-bottom:22px}
    .settings-tile{display:flex;flex-direction:column;align-items:flex-start;gap:6px;text-align:start;
      padding:18px;border-radius:19px;cursor:pointer;font:inherit;color:var(--text);
      border:1px solid color-mix(in srgb,var(--accent) 14%,var(--border));
      background:linear-gradient(165deg,color-mix(in srgb,var(--surface) 92%,transparent),
        color-mix(in srgb,var(--accent) 6%,var(--surface-2)));
      box-shadow:0 10px 26px color-mix(in srgb,var(--accent) 8%,rgba(20,18,60,.07));
      transition:transform .18s,box-shadow .18s,border-color .18s}
    .settings-tile:hover{transform:translateY(-3px);
      box-shadow:0 16px 34px color-mix(in srgb,var(--accent) 16%,rgba(20,18,60,.1))}
    .settings-tile.active{border-color:var(--accent);
      background:linear-gradient(165deg,var(--accent-soft),color-mix(in srgb,var(--accent) 12%,var(--surface)))}
    .tile-icon{display:grid;place-items:center;width:48px;height:48px;border-radius:15px;color:#fff;
      background:var(--accent-gradient);box-shadow:0 10px 22px color-mix(in srgb,var(--accent) 38%,transparent)}
    .tile-title{font-weight:900;font-size:15.5px}
    .tile-desc{font-size:12.5px;color:var(--muted);line-height:1.7}
    .settings-tabs{display:flex;gap:6px;flex-wrap:wrap;padding:6px;margin-bottom:22px;
      border:1px solid color-mix(in srgb,var(--accent) 16%,var(--border));border-radius:18px;
      background:linear-gradient(160deg,color-mix(in srgb,var(--surface-2) 88%,transparent),
        color-mix(in srgb,var(--accent) 7%,var(--surface-2)));
      box-shadow:inset 0 2px 8px rgba(20,18,60,.06)}
    .settings-tabs .tab-btn{display:inline-flex;align-items:center;gap:8px;border-radius:13px;
      padding:11px 16px;transition:transform .18s,background .2s,color .2s,box-shadow .2s}
    .settings-tabs .tab-btn:hover{transform:translateY(-1px)}
    .settings-panel{position:relative;padding:22px;border-radius:20px;
      border:1px solid color-mix(in srgb,var(--accent) 13%,var(--border));
      background:linear-gradient(165deg,color-mix(in srgb,var(--surface) 90%,transparent),
        color-mix(in srgb,var(--accent) 5%,var(--surface-2)));
      box-shadow:0 12px 32px color-mix(in srgb,var(--accent) 8%,rgba(20,18,60,.07)),
        inset 0 1px 0 color-mix(in srgb,#fff 50%,transparent);
      animation:panel-in .35s cubic-bezier(.22,1,.36,1) both}
    @keyframes panel-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
    .settings-stack{display:grid;gap:18px}
    .settings-section{padding:18px;border-radius:17px;
      border:1px solid color-mix(in srgb,var(--accent) 12%,var(--border));
      background:color-mix(in srgb,var(--surface) 82%,transparent);
      box-shadow:inset 0 1px 0 color-mix(in srgb,#fff 45%,transparent)}
    .settings-check{font-weight:800}
    .settings-check input{width:21px;height:21px;flex:none}
    .settings-page .field{gap:8px}
    .settings-page .field label{font-size:13.5px}
    .settings-page .input{min-height:46px}
    .settings-page textarea.input{min-height:auto;line-height:1.8;resize:vertical}
    .var-chip{border-radius:999px;padding:6px 13px;font-size:12.5px;
      background:var(--accent-soft);color:var(--accent);border-color:transparent}
    .var-chip:hover{background:var(--accent-gradient);color:#fff}
    .segment{display:inline-flex;gap:5px;flex-wrap:wrap;padding:5px;border-radius:16px;
      border:1px solid color-mix(in srgb,var(--accent) 16%,var(--border));
      background:color-mix(in srgb,var(--surface-2) 85%,transparent);
      box-shadow:inset 0 2px 8px rgba(20,18,60,.06)}
    .segment-btn{border:none;box-shadow:none;background:transparent;border-radius:12px}
    .segment-btn:hover{box-shadow:none;color:var(--accent)}
    .segment-btn.btn-primary{color:#fff;box-shadow:0 10px 22px color-mix(in srgb,var(--accent) 38%,transparent)}
    .swatch-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(52px,1fr));gap:14px;max-width:720px}
    .swatch{box-shadow:0 10px 22px rgba(20,18,60,.18),inset 0 2px 3px rgba(255,255,255,.5),
        inset 0 -6px 12px rgba(0,0,0,.18);
      transition:transform .18s cubic-bezier(.22,1,.36,1),box-shadow .18s}
    .swatch:hover{transform:translateY(-3px) scale(1.06);
      box-shadow:0 16px 30px rgba(20,18,60,.24),inset 0 2px 3px rgba(255,255,255,.55),
        inset 0 -6px 12px rgba(0,0,0,.18)}
    .settings-toolbar{margin:0;padding:14px;border-radius:17px;
      border:1px solid color-mix(in srgb,var(--accent) 12%,var(--border));
      background:color-mix(in srgb,var(--surface) 82%,transparent)}
    .settings-pager{display:flex;gap:10px;align-items:center;justify-content:center;flex-wrap:wrap}
    .settings-savebar{display:flex;justify-content:flex-end;margin-top:22px;padding-top:18px;
      border-top:1px solid color-mix(in srgb,var(--accent) 13%,var(--border))}
    .settings-title{margin:0 0 18px;display:flex;gap:9px;align-items:center;flex-wrap:wrap;
      font-size:18px;font-weight:900}
    .profile-hero{display:flex;align-items:center;gap:20px;padding:22px;margin-bottom:22px;border-radius:20px;
      border:1px solid color-mix(in srgb,var(--accent) 16%,var(--border));
      background:linear-gradient(135deg,var(--accent-soft),color-mix(in srgb,var(--accent) 6%,var(--surface)))}
    .profile-avatar{position:relative;width:104px;height:104px;flex:none;border-radius:30px;display:grid;place-items:center;
      color:#fff;background:var(--accent-gradient);box-shadow:0 18px 38px color-mix(in srgb,var(--accent) 40%,transparent)}
    .profile-avatar img{width:100%;height:100%;border-radius:30px;object-fit:cover}
    .profile-avatar-btn{position:absolute;inset-inline-end:-8px;bottom:-8px;width:36px;height:36px;border-radius:13px;
      display:grid;place-items:center;cursor:pointer;color:#fff;background:var(--accent-gradient);
      border:3px solid var(--surface);box-shadow:0 10px 22px color-mix(in srgb,var(--accent) 40%,transparent)}
    .profile-hero-text{display:grid;gap:4px;min-width:0}
    .profile-hero-text strong{font-size:22px;font-weight:900}
    .profile-hero-text span{color:var(--muted)}
    @media (max-width:700px){.profile-hero{flex-direction:column;text-align:center;padding:18px}}
    .settings-title app-icon{color:var(--accent)}
    @media (max-width:700px){
      .settings-card{padding:16px;border-radius:20px}
      .settings-panel{padding:16px;border-radius:17px}
      .settings-tabs{flex-wrap:nowrap;overflow-x:auto}
      .settings-tabs .tab-btn{white-space:nowrap}
      .segment{display:flex}
      .segment-btn{flex:1;justify-content:center}
      .settings-savebar .btn{width:100%;justify-content:center}
    }
  `],
})
export class ProfilePage implements OnInit {
  i18n = inject(I18n);
  private api = inject(Api);
  private auth = inject(Auth);
  private toasts = inject(Toasts);
  loading = signal(true);
  busy = signal(false);
  errors = signal<Record<string, string[]>>({});
  twoFactor = signal(false);
  setup = signal<{ secret: string; otpauth_url: string } | null>(null);
  form = { username: '', email: '', phone: '', first_name: '', last_name: '' };
  avatarFile: File | null = null;
  avatarPreview = signal('');

  pickAvatar(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0] ?? null;
    this.avatarFile = file;
    if (file) this.avatarPreview.set(URL.createObjectURL(file));
  }
  password = { current: '', next: '' };
  passwordOpen = signal(false);
  code = '';

  ngOnInit(): void {
    this.api.get<StaffUser>('auth/me/').subscribe({
      next: (u) => { this.apply(u); this.loading.set(false); },
      error: () => this.loading.set(false),
    });
  }

  private apply(u: StaffUser): void {
    this.form = {
      username: u.username ?? '', email: u.email ?? '', phone: u.phone ?? '',
      first_name: u.first_name ?? '', last_name: u.last_name ?? '',
    };
    this.twoFactor.set(!!u.two_factor_enabled);
    this.avatarPreview.set(u.avatar_url ?? '');
    this.auth.setUser(u);
  }

  saveProfile(): void {
    if (this.busy()) return;
    this.busy.set(true); this.errors.set({});
    let body: unknown = { ...this.form };
    if (this.avatarFile) {
      const fd = new FormData();
      for (const [k, v] of Object.entries(this.form)) fd.append(k, v);
      fd.append('avatar', this.avatarFile);
      body = fd;
    }
    this.api.patch<StaffUser>('auth/me/', body).subscribe({
      next: (u) => {
        this.busy.set(false);
        if (u && typeof u === 'object') this.apply(u);
        this.toasts.ok(this.i18n.t('پروفایل ذخیره شد.', 'Profile saved.'));
      },
      error: (e: ApiError) => { this.busy.set(false); this.errors.set(e.fields ?? {}); },
    });
  }

  openPassword(): void {
    this.password = { current: '', next: '' };
    this.errors.set({});
    this.passwordOpen.set(true);
  }

  closePassword(): void {
    if (this.busy()) return;
    this.passwordOpen.set(false);
    this.password = { current: '', next: '' };
    this.errors.set({});
  }

  changePassword(): void {
    if (this.busy()) return;
    this.busy.set(true); this.errors.set({});
    this.api.post('auth/me/password/', {
      current_password: this.password.current, new_password: this.password.next,
    }).subscribe({
      next: () => {
        this.busy.set(false);
        this.password = { current: '', next: '' };
        this.passwordOpen.set(false);
        this.toasts.ok(this.i18n.t('رمز عبور تغییر کرد.', 'Password changed.'));
      },
      error: (e: ApiError) => { this.busy.set(false); this.errors.set(e.fields ?? {}); },
    });
  }

  startSetup(): void {
    if (this.busy()) return;
    this.busy.set(true); this.errors.set({});
    this.api.post<{ secret: string; otpauth_url: string }>('auth/me/2fa/setup/', {}).subscribe({
      next: (r) => { this.busy.set(false); this.setup.set(r); this.code = ''; },
      error: (e: ApiError) => { this.busy.set(false); this.errors.set(e.fields ?? {}); },
    });
  }

  enable(): void {
    if (this.busy()) return;
    this.busy.set(true); this.errors.set({});
    this.api.post('auth/me/2fa/enable/', { code: this.code.trim() }).subscribe({
      next: () => {
        this.busy.set(false); this.setup.set(null); this.code = ''; this.twoFactor.set(true);
        this.auth.loadMe();
        this.toasts.ok(this.i18n.t('تأیید دو مرحله‌ای فعال شد.', 'Two-factor authentication enabled.'));
      },
      error: (e: ApiError) => { this.busy.set(false); this.errors.set(e.fields ?? {}); },
    });
  }

  disable(): void {
    if (this.busy()) return;
    this.busy.set(true); this.errors.set({});
    this.api.post('auth/me/2fa/disable/', { code: this.code.trim() }).subscribe({
      next: () => {
        this.busy.set(false); this.code = ''; this.twoFactor.set(false);
        this.auth.loadMe();
        this.toasts.ok(this.i18n.t('تأیید دو مرحله‌ای غیرفعال شد.', 'Two-factor authentication disabled.'));
      },
      error: (e: ApiError) => { this.busy.set(false); this.errors.set(e.fields ?? {}); },
    });
  }

  copy(text: string): void {
    void navigator.clipboard.writeText(text).then(
      () => this.toasts.ok(this.i18n.t('کپی شد.', 'Copied.')),
      () => this.toasts.err(this.i18n.t('کپی انجام نشد.', 'Copy failed.')),
    );
  }
}
