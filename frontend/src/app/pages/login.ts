import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Api, ApiError, Toasts } from '../core/api';
import { Auth, StaffUser } from '../core/auth';
import { I18n, Lang, SUPPORTED_LANGS } from '../core/i18n';
import { Theme, ThemeMode } from '../core/theme';
import { Icon } from '../shared/icon';
import { Login3d } from '../shared/login-3d';
import { Modal } from '../shared/ui';

interface LoginResult { access?: string; refresh?: string; user?: StaffUser; requires_2fa?: boolean; challenge?: string }
interface PublicSettings {
  google_captcha_enabled?: boolean; google_captcha_site_key?: string;
  custom_captcha_enabled?: boolean; google_client_id?: string; telegram_bot_username?: string;
  google_login_enabled?: boolean; telegram_login_enabled?: boolean;
  captcha_google_enabled?: boolean; google_site_key?: string; captcha_custom_enabled?: boolean;
  panel_name_fa?: string; panel_name_en?: string;
}

declare global {
  interface Window {
    google?: { accounts: { id: { initialize: (o: object) => void; renderButton: (el: HTMLElement, o: object) => void } } };
    onTelegramAuth?: (user: Record<string, unknown>) => void;
  }
}

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [FormsModule, Icon, Modal, Login3d],
  template: `
  <main class="login-container">
    <div class="login-orbs" aria-hidden="true">
      <app-login-3d />
      <span class="login-orb login-orb-1"></span><span class="login-orb login-orb-2"></span><span class="login-orb login-orb-3"></span>
    </div>
    <div class="login-top">
      <div class="seg" role="group" [attr.aria-label]="i18n.d('language')">
        @for (l of langs; track l.code) {
          <button type="button" [class.active]="i18n.lang() === l.code" (click)="setLang(l.code)">
            {{ l.native }}
          </button>
        }
      </div>
      <div class="seg" role="group" [attr.aria-label]="i18n.d('theme')">
        <button type="button" [class.active]="theme.mode() === 'light'" (click)="theme.setMode('light')" [attr.aria-label]="i18n.t('روشن', 'Light')"><app-icon name="sun" [size]="17" /></button>
        <button type="button" [class.active]="theme.mode() === 'auto'" (click)="theme.setMode('auto')" [attr.aria-label]="i18n.t('خودکار', 'Auto')"><app-icon name="auto-theme" [size]="17" /></button>
        <button type="button" [class.active]="theme.mode() === 'dark'" (click)="theme.setMode('dark')" [attr.aria-label]="i18n.t('تیره', 'Dark')"><app-icon name="moon" [size]="17" /></button>
      </div>
    </div>

    <div class="login-layout">
      <section class="login-hero">
        <div class="hero-logo" aria-hidden="true"><img src="logo.svg" alt="" width="96" height="96"></div>
        <h1>FlowDS</h1>
        <p class="hero-slide">{{ slides[slide()] }}</p>
        <div class="hero-dots">
          @for (s of slides; track $index) {
            <button type="button" [class.active]="slide() === $index" (click)="slide.set($index)"
                    [attr.aria-label]="i18n.num($index + 1)"></button>
          }
        </div>
      </section>

      <section class="login-card glass login-anim">
        <h2>{{ i18n.t('ورود پرسنل', 'Staff Sign In') }}</h2>
        <div class="tabs" role="tablist">
          <button type="button" class="tab-btn" [class.active]="tab() === 'password'" (click)="tab.set('password')">
            {{ i18n.t('نام کاربری', 'Username') }}
          </button>
          <button type="button" class="tab-btn" [class.active]="tab() === 'phone'" (click)="tab.set('phone')">
            {{ i18n.t('شماره همراه', 'Phone Number') }}
          </button>
        </div>

        @if (loginError()) { <div class="login-error" role="alert">{{ loginError() }}</div> }
        @if (needs2fa()) {
          <form (ngSubmit)="submit2fa()">
            <p class="muted">{{ i18n.t('کد تأیید دو مرحله‌ای را وارد کنید.', 'Enter your two-factor code.') }}</p>
            <div class="field">
              <label>{{ i18n.t('کد تأیید', 'Verification code') }}</label>
              <input class="input mono" dir="ltr" inputmode="numeric" autocomplete="one-time-code"
                     [(ngModel)]="code2fa" name="code2fa" required>
            </div>
            <button class="btn btn-primary wide" type="submit" [disabled]="busy()">
              <app-icon name="shield" [size]="19" />{{ i18n.t('تأیید و ورود', 'Verify and sign in') }}
            </button>
          </form>
        } @else if (tab() === 'password') {
          <form (ngSubmit)="submitPassword()">
            <div class="field">
              <label>{{ i18n.t('نام کاربری', 'Username') }}</label>
              <input class="input" autocomplete="username" [(ngModel)]="username" name="username" required
                     [class.invalid]="!!fields['username']">
              @if (fields['username']) { <span class="field-error">{{ fields['username'][0] }}</span> }
            </div>
            <div class="field">
              <label>{{ i18n.t('رمز عبور', 'Password') }}</label>
              <div class="pass-wrap">
                <input class="input" [type]="showPass() ? 'text' : 'password'" autocomplete="current-password"
                       [(ngModel)]="password" name="password" required [class.invalid]="!!fields['password']">
                <button type="button" class="btn btn-ghost icon-btn" (click)="showPass.set(!showPass())"
                        [attr.aria-label]="i18n.t('نمایش رمز', 'Show password')">
                  <app-icon [name]="showPass() ? 'eye-off' : 'eye'" [size]="19" />
                </button>
              </div>
              @if (fields['password']) { <span class="field-error">{{ fields['password'][0] }}</span> }
            </div>

            @if (settings()?.custom_captcha_enabled) {
              <div class="field">
                <label>{{ i18n.t('کد امنیتی', 'Security code') }}</label>
                <div class="captcha-row">
                  @if (captchaSvg()) { <span class="captcha-img"><img [src]="captchaSvg()" alt=""></span> }
                  <button type="button" class="btn btn-sm icon-btn" (click)="loadCaptcha()"
                          [attr.aria-label]="i18n.t('کد تازه', 'New code')"><app-icon name="refresh" [size]="17" /></button>
                  <input class="input mono" dir="ltr" [(ngModel)]="captcha" name="captcha" autocomplete="off">
                </div>
              </div>
            }
            @if (settings()?.google_captcha_enabled && settings()?.google_captcha_site_key) {
              <div id="g-recaptcha" class="g-captcha"></div>
            }

            <div class="row-between">
              <label class="check"><input type="checkbox" [(ngModel)]="remember" name="remember">
                {{ i18n.t('مرا به خاطر بسپار', 'Remember me') }}</label>
              <button type="button" class="link-btn" (click)="forgotOpen.set(true)">
                {{ i18n.t('رمز عبور را فراموش کرده‌ام', 'Forgot password') }}
              </button>
            </div>
            <button class="btn btn-primary wide" type="submit" [disabled]="busy()">
              <app-icon name="lock" [size]="19" />{{ i18n.t('ورود', 'Sign in') }}
            </button>
          </form>
        } @else {
          <form (ngSubmit)="phoneStep() === 1 ? requestPhoneCode() : verifyPhoneCode()">
            <div class="field">
              <label>{{ i18n.t('شماره همراه', 'Phone number') }}</label>
              <input class="input mono" dir="ltr" inputmode="tel" autocomplete="tel"
                     [(ngModel)]="phone" name="phone" required [disabled]="phoneStep() === 2">
            </div>
            @if (phoneStep() === 2) {
              <div class="field">
                <label>{{ i18n.t('کد پیامک‌شده', 'SMS code') }}</label>
                <input class="input mono" dir="ltr" inputmode="numeric" autocomplete="one-time-code"
                       [(ngModel)]="phoneCode" name="phoneCode" required>
              </div>
            }
            <button class="btn btn-primary wide" type="submit" [disabled]="busy()">
              <app-icon name="phone" [size]="19" />
              {{ phoneStep() === 1 ? i18n.t('دریافت کد', 'Get code') : i18n.t('ورود با کد', 'Sign in with code') }}
            </button>
            @if (phoneStep() === 2) {
              <button type="button" class="link-btn center" (click)="phoneStep.set(1)">
                {{ i18n.t('تغییر شماره', 'Change number') }}
              </button>
            }
          </form>
        }

        @if (googleEnabled() || telegramEnabled()) {
          <div class="divider"><span>{{ i18n.t('یا', 'or') }}</span></div>
          <div class="social">
            @if (googleEnabled()) { <div id="google-btn"></div> }
            @if (telegramEnabled()) { <div id="telegram-btn"></div> }
          </div>
        }
      </section>
    </div>

    <app-modal [open]="forgotOpen()" [title]="i18n.t('بازیابی رمز عبور', 'Password Recovery')" (close)="forgotOpen.set(false)">
      @if (forgotStep() === 1) {
        <form (ngSubmit)="requestReset()">
          <div class="field">
            <label>{{ i18n.t('نام کاربری، ایمیل یا شماره همراه', 'Username, email or phone') }}</label>
            <input class="input" [(ngModel)]="forgotId" name="forgotId" required>
          </div>
          <div class="field">
            <label>{{ i18n.t('ارسال کد از طریق', 'Send code via') }}</label>
            <select class="input" [(ngModel)]="forgotChannel" name="forgotChannel">
              <option value="email">{{ i18n.t('ایمیل', 'Email') }}</option>
              <option value="sms">{{ i18n.t('پیامک', 'SMS') }}</option>
            </select>
          </div>
          <button class="btn btn-primary wide" type="submit" [disabled]="busy()">
            {{ i18n.t('ارسال کد تأیید', 'Send verification code') }}
          </button>
        </form>
      } @else {
        <form (ngSubmit)="resetPassword()">
          <div class="field">
            <label>{{ i18n.t('کد تأیید', 'Verification code') }}</label>
            <input class="input mono" dir="ltr" inputmode="numeric" [(ngModel)]="forgotCode" name="forgotCode" required>
          </div>
          <div class="field">
            <label>{{ i18n.t('رمز عبور تازه', 'New password') }}</label>
            <input class="input" type="password" autocomplete="new-password" [(ngModel)]="newPassword" name="newPassword" required>
          </div>
          <button class="btn btn-primary wide" type="submit" [disabled]="busy()">
            {{ i18n.t('ثبت رمز تازه', 'Set new password') }}
          </button>
        </form>
      }
    </app-modal>
  </main>`,
  styles: [`
    .login-container{position:relative;min-height:100dvh;display:flex;flex-direction:column;align-items:center;justify-content:center;
      background:var(--hero-gradient);overflow:hidden;padding:76px 16px 32px}
    .login-orbs{position:absolute;inset:0;overflow:hidden;pointer-events:none}
    .login-orb{position:absolute;border-radius:50%;filter:blur(70px);opacity:.55;will-change:transform}
    .login-orb-1{width:420px;height:420px;background:var(--accent);top:-120px;inset-inline-start:-80px;animation:drift 18s ease-in-out infinite alternate}
    .login-orb-2{width:360px;height:360px;background:var(--accent-2);bottom:-140px;inset-inline-end:-60px;animation:drift 22s ease-in-out infinite alternate-reverse}
    .login-orb-3{width:220px;height:220px;background:#8ed8ff;top:55%;inset-inline-start:55%;opacity:.35;animation:drift 15s ease-in-out infinite alternate}
    @keyframes drift{from{transform:translate3d(0,0,0) scale(1)}to{transform:translate3d(40px,-30px,0) scale(1.12)}}
    .login-top{position:absolute;top:16px;inset-inline:16px;display:flex;justify-content:space-between;gap:12px;z-index:2;flex-wrap:wrap}
    .seg{display:flex;flex-wrap:wrap;gap:4px;padding:4px;border-radius:14px;background:var(--glass);backdrop-filter:blur(14px);border:1px solid var(--glass-border)}
    .seg button{border:none;background:transparent;padding:7px 14px;border-radius:10px;font-weight:800;font-size:13px;color:var(--muted);display:grid;place-items:center}
    .seg button.active{background:var(--accent-gradient);color:#fff}
    .login-layout{position:relative;z-index:1;display:flex;align-items:center;flex-wrap:wrap;gap:48px;width:100%;max-width:1020px;justify-content:center}
    .login-hero{flex:1 1 360px;max-width:460px;color:#fff;text-shadow:0 2px 18px rgba(20,16,60,.35)}
    .hero-logo{width:84px;height:84px;margin-bottom:18px;filter:drop-shadow(0 14px 28px rgba(20,16,60,.35));animation:float 6s ease-in-out infinite alternate}
    @keyframes float{from{transform:translateY(0) rotate(-2deg)}to{transform:translateY(-10px) rotate(2deg)}}
    .login-hero h1{font-size:52px;margin:0 0 10px;font-weight:900;letter-spacing:.5px}
    .hero-slide{font-size:22px;line-height:1.6;font-weight:700;min-height:72px;margin:0;animation:page-in .5s ease both}
    .hero-dots{display:flex;gap:8px;margin-top:16px}
    .hero-dots button{width:10px;height:10px;border-radius:999px;border:none;padding:0;background:rgba(255,255,255,.45);transition:width .3s,background .3s}
    .hero-dots button.active{width:28px;background:#fff}
    .login-card{flex:0 1 440px;width:100%;border-radius:28px;padding:30px 28px;background:var(--glass)}
    .login-anim{animation:rise .55s cubic-bezier(.22,1,.36,1) both}
    @keyframes rise{from{opacity:0;transform:translateY(16px) scale(.98)}to{opacity:1;transform:none}}
    .login-card h2{margin:0 0 14px;font-size:23px;font-weight:900}
    form{display:flex;flex-direction:column;gap:15px}
    .wide{width:100%;justify-content:center;padding:13px}
    .pass-wrap{position:relative}
    .login-error{background:rgba(220,38,38,.12);border:1px solid var(--danger);color:var(--danger);border-radius:12px;padding:10px 14px;margin-bottom:14px;font-weight:800}
    .pass-wrap .input{padding-inline-end:50px}
    .pass-wrap button{position:absolute;inset-inline-end:5px;top:50%;transform:translateY(-50%);background:transparent;border:none;box-shadow:none}
    .pass-wrap button:hover{background:var(--accent-soft);box-shadow:none;transform:translateY(-50%)}
    .row-between{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
    .link-btn{border:none;background:none;color:var(--accent);font-weight:800;font-size:13.5px;padding:4px}
    .link-btn.center{align-self:center}
    .divider{display:flex;align-items:center;gap:12px;margin:20px 0 14px;color:var(--muted);font-size:13px}
    .divider::before,.divider::after{content:"";flex:1;height:1px;background:var(--border)}
    .social{display:flex;flex-direction:column;gap:10px;align-items:stretch}
    .social>div{display:flex;justify-content:center}
    .captcha-row{display:flex;gap:8px;align-items:center}
    .captcha-img{background:#fff;border-radius:12px;padding:4px 8px;display:grid;place-items:center;min-width:120px;min-height:46px}
    .captcha-img img{max-width:150px;height:40px}
    .g-captcha{display:flex;justify-content:center}
    @media (max-width:760px){
      .login-hero{text-align:center;flex-basis:100%}
      .hero-logo{margin-inline:auto}
      .login-hero h1{font-size:40px}
      .hero-slide{font-size:18px;min-height:58px}
      .hero-dots{justify-content:center}
      .login-layout{gap:26px}
    }

    /* LMP beautification */
    .login-container{
      background:
        radial-gradient(820px 520px at 88% -8%,rgba(255,255,255,.5),transparent 60%),
        radial-gradient(700px 520px at -8% 108%,rgba(255,255,255,.35),transparent 60%),
        var(--hero-gradient);
    }
    :host-context(html[data-mode="dark"]) .login-container{
      background:
        radial-gradient(820px 520px at 88% -8%,color-mix(in srgb,var(--accent) 45%,transparent),transparent 60%),
        radial-gradient(700px 520px at -8% 108%,color-mix(in srgb,var(--accent-2) 40%,transparent),transparent 60%),
        linear-gradient(150deg,#141830,#1d2142 55%,#141830);
    }
    .login-card{position:relative;border-radius:24px;padding:30px;flex-basis:400px;
      background:color-mix(in srgb,var(--glass) 88%,transparent);
      box-shadow:var(--shadow-lg)}
    :host-context(html[data-mode="dark"]) .login-card{
      box-shadow:0 34px 90px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.14)}
.login-card h2{font-size:24px;font-weight:700;color:var(--text)}
    .login-card .input{padding:13px 16px;font-size:15px}
    .login-card .wide{padding:14px;font-size:15.5px;border-radius:16px}
    .hero-logo{position:relative;width:84px;height:84px;padding:0;border-radius:22px;
      background:transparent;border:none;
      backdrop-filter:blur(14px) saturate(1.4);-webkit-backdrop-filter:blur(14px) saturate(1.4);
      box-shadow:0 12px 32px rgba(0,0,0,.25)}
    .hero-logo img{width:100%;height:100%;object-fit:contain}
    .login-hero h1{text-shadow:0 4px 30px rgba(24,16,80,.4)}
    .hero-slide{text-shadow:0 2px 20px rgba(24,16,80,.38)}
    .seg{box-shadow:0 14px 34px rgba(24,16,80,.22),inset 0 1px 0 rgba(255,255,255,.55)}
    .seg button{transition:background .2s,color .2s,transform .15s}
    .seg button:hover{transform:translateY(-1px)}
    .seg button.active{box-shadow:0 8px 20px color-mix(in srgb,var(--accent) 45%,transparent)}
    .login-error{border-radius:15px;padding:12px 16px;box-shadow:0 10px 26px rgba(220,38,38,.16);
      animation:login-shake .4s ease both}
    @keyframes login-shake{0%,100%{transform:none}25%{transform:translateX(4px)}75%{transform:translateX(-4px)}}
    .link-btn{transition:color .15s,opacity .15s}
    .link-btn:hover{text-decoration:underline;text-underline-offset:4px}
    .social .btn{border-radius:16px;padding:13px}
    @media (max-width:760px){
      .login-container{padding:16px 14px 28px;justify-content:flex-start}
      .login-top{position:relative;top:auto;inset-inline:auto;width:100%;justify-content:center;margin-bottom:22px}
      .login-top .seg{justify-content:center}
      .login-card{padding:26px 20px;border-radius:26px}
      .hero-logo{width:84px;height:84px;border-radius:24px}
    }
  `],
})
export class LoginPage implements OnInit {
  i18n = inject(I18n);
  theme = inject(Theme);
  private api = inject(Api);
  private auth = inject(Auth);
  private router = inject(Router);
  private toasts = inject(Toasts);

  langs = SUPPORTED_LANGS;
  tab = signal<'password' | 'phone'>('password');
  busy = signal(false);
  showPass = signal(false);
  needs2fa = signal(false);
  phoneStep = signal(1);
  forgotOpen = signal(false);
  forgotStep = signal(1);
  settings = signal<PublicSettings | null>(null);
  captchaSvg = signal<string | null>(null);
  slide = signal(0);

  username = ''; password = ''; remember = false; captcha = ''; captchaId = '';
  code2fa = ''; private challenge = '';
  phone = ''; phoneCode = '';
  forgotId = ''; forgotChannel: 'email' | 'sms' = 'email'; forgotCode = ''; newPassword = '';
  fields: Record<string, string[]> = {};
  loginError = signal('');

  get slides(): string[] {
    return [
      this.i18n.t('پایش دقیق ترافیک سرویس‌ها با داده واقعی', 'Precise service traffic monitoring with real data'),
      this.i18n.t('مدیریت دستگاه‌ها و اجرای امن دستورها', 'Device management with safe command execution'),
      this.i18n.t('اعلان هوشمند هنگام نزدیک شدن به سقف ترافیک', 'Smart alerts as traffic limits approach'),
    ];
  }

  ngOnInit(): void {
    if (this.auth.loggedIn) { void this.router.navigate(['/dashboard']); return; }
    setInterval(() => this.slide.update((s) => (s + 1) % 3), 5000);
    this.api.get<PublicSettings>('settings/', {}, false).subscribe({
      next: (raw) => {
        const s: PublicSettings = { ...raw,
          google_captcha_enabled: raw.google_captcha_enabled ?? raw.captcha_google_enabled,
          google_captcha_site_key: raw.google_captcha_site_key ?? raw.google_site_key,
          custom_captcha_enabled: raw.custom_captcha_enabled ?? raw.captcha_custom_enabled };
        this.settings.set(s); this.initSocial(s);
        if (s.custom_captcha_enabled) this.loadCaptcha(); this.initRecaptcha(s);
      },
      error: () => undefined,
    });
  }

  setLang(code: Lang): void { this.i18n.setLang(code); }

  loadCaptcha(): void {
    this.api.get<{ captcha_id: string; image_svg: string }>('auth/captcha/', {}, false).subscribe({
      next: (c) => {
        this.captchaId = c.captcha_id;
        // Rendered as an <img> data URI: SVG scripts cannot execute in img context.
        this.captchaSvg.set('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(c.image_svg));
      },
      error: () => undefined,
    });
  }

  private initRecaptcha(s: PublicSettings): void {
    if (!s.google_captcha_enabled || !s.google_captcha_site_key) return;
    const script = document.createElement('script');
    script.src = 'https://www.google.com/recaptcha/api.js?render=explicit';
    script.async = true;
    script.onload = () => {
      const g = (window as unknown as { grecaptcha?: { render: (id: string, o: object) => void } }).grecaptcha;
      g?.render('g-recaptcha', { sitekey: s.google_captcha_site_key });
    };
    document.head.appendChild(script);
  }

  googleEnabled(): boolean { const s = this.settings(); return !!(s?.google_login_enabled && s.google_client_id); }
  telegramEnabled(): boolean { const s = this.settings(); return !!(s?.telegram_login_enabled && s.telegram_bot_username); }

  private initSocial(s: PublicSettings): void {
    if (s.google_login_enabled && s.google_client_id) {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.onload = () => {
        window.google?.accounts.id.initialize({
          client_id: s.google_client_id,
          callback: (resp: { credential: string }) => this.socialLogin('auth/login/google/', { credential: resp.credential }),
        });
        const el = document.getElementById('google-btn');
        if (el) window.google?.accounts.id.renderButton(el, { theme: 'outline', size: 'large', width: 320 });
      };
      document.head.appendChild(script);
    }
    if (s.telegram_login_enabled && s.telegram_bot_username) {
      window.onTelegramAuth = (user) => this.socialLogin('auth/login/telegram/', user);
      const script = document.createElement('script');
      script.src = 'https://telegram.org/js/telegram-widget.js?22';
      script.async = true;
      script.setAttribute('data-telegram-login', s.telegram_bot_username);
      script.setAttribute('data-size', 'large');
      script.setAttribute('data-onauth', 'onTelegramAuth(user)');
      script.setAttribute('data-request-access', 'write');
      document.getElementById('telegram-btn')?.appendChild(script);
    }
  }

  private socialLogin(path: string, body: unknown): void {
    this.busy.set(true);
    this.api.post<LoginResult>(path, body).subscribe({
      next: (r) => this.handleResult(r),
      error: () => this.busy.set(false),
    });
  }

  submitPassword(): void {
    this.busy.set(true);
    this.fields = {}; this.loginError.set('');
    const body: Record<string, unknown> = { username: this.username, password: this.password };
    if (this.settings()?.custom_captcha_enabled) body['captcha'] = { id: this.captchaId, code: this.captcha };
    const g = (window as unknown as { grecaptcha?: { getResponse: () => string } }).grecaptcha;
    if (this.settings()?.google_captcha_enabled && g) body['captcha'] = g.getResponse();
    this.api.post<LoginResult>('auth/login/', body).subscribe({
      next: (r) => this.handleResult(r),
      error: (e: ApiError) => { this.busy.set(false); this.fields = e.fields; this.loginError.set(e.detail); if (this.settings()?.custom_captcha_enabled) this.loadCaptcha(); },
    });
  }

  submit2fa(): void {
    this.busy.set(true);
    this.api.post<LoginResult>('auth/login/2fa/', { challenge: this.challenge, code: this.code2fa }).subscribe({
      next: (r) => this.handleResult(r),
      error: () => this.busy.set(false),
    });
  }

  requestPhoneCode(): void {
    this.busy.set(true);
    this.api.post('auth/login/phone/request/', { phone: this.phone }).subscribe({
      next: () => { this.busy.set(false); this.phoneStep.set(2); this.toasts.ok(this.i18n.t('کد ورود پیامک شد.', 'Sign-in code sent by SMS.')); },
      error: () => this.busy.set(false),
    });
  }

  verifyPhoneCode(): void {
    this.busy.set(true);
    this.api.post<LoginResult>('auth/login/phone/verify/', { phone: this.phone, code: this.phoneCode }).subscribe({
      next: (r) => this.handleResult(r),
      error: () => this.busy.set(false),
    });
  }

  requestReset(): void {
    this.busy.set(true);
    this.api.post('auth/password/forgot/', { identifier: this.forgotId, channel: this.forgotChannel }).subscribe({
      next: () => { this.busy.set(false); this.forgotStep.set(2); this.toasts.ok(this.i18n.t('کد تأیید ارسال شد.', 'Verification code sent.')); },
      error: () => this.busy.set(false),
    });
  }

  resetPassword(): void {
    this.busy.set(true);
    this.api.post('auth/password/reset/', { identifier: this.forgotId, code: this.forgotCode, new_password: this.newPassword }).subscribe({
      next: () => {
        this.busy.set(false); this.forgotOpen.set(false); this.forgotStep.set(1);
        this.toasts.ok(this.i18n.t('رمز عبور تغییر کرد؛ وارد شوید.', 'Password changed; please sign in.'));
      },
      error: () => this.busy.set(false),
    });
  }

  private handleResult(r: LoginResult): void {
    this.busy.set(false);
    if (r.requires_2fa && r.challenge) {
      this.challenge = r.challenge;
      this.needs2fa.set(true);
      return;
    }
    if (r.access) {
      this.auth.storeTokens(r.access, r.refresh, this.remember);
      if (r.user) this.auth.setUser(r.user); else this.auth.loadMe();
      void this.router.navigate(['/dashboard']);
    }
  }
}
