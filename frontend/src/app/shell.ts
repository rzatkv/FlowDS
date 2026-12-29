import { Component, OnInit, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { Auth } from './core/auth';
import { I18n, Lang, SUPPORTED_LANGS } from './core/i18n';
import { Theme, ThemeMode } from './core/theme';
import { Toasts } from './core/api';
import { Icon } from './shared/icon';
import { CalendarPopover } from './shared/calendar-popover';

interface MenuItem { path: string; icon: string; key: string }
interface MenuGroup { icon: string; key: string; items: MenuItem[] }

const MENU: (MenuItem | MenuGroup)[] = [
  { path: '/dashboard', icon: 'dashboard', key: 'dashboard' },
  { icon: 'devices', key: 'devicesMenu', items: [
    { path: '/devices', icon: 'devices', key: 'devices' },
  ]},
  { icon: 'gauge', key: 'monitoringMenu', items: [
    { path: '/monitors', icon: 'monitor', key: 'monitors' },
    { path: '/monitor-control', icon: 'monitor-control', key: 'monitorControl' },
    { path: '/purchases', icon: 'purchases', key: 'purchases' },
    { path: '/stats', icon: 'stats', key: 'stats' },
  ]},
  { icon: 'bell', key: 'notificationMenu', items: [
    { path: '/alerts', icon: 'alerts', key: 'alerts' },
    { path: '/email-templates', icon: 'email', key: 'emailTemplates' },
  ]},
  { icon: 'customers', key: 'customersMenu', items: [
    { path: '/customers', icon: 'customers', key: 'customers' },
    { path: '/customers/control', icon: 'customer-control', key: 'customerControl' },
    { path: '/customers/traffic', icon: 'customer-traffic', key: 'customerTraffic' },
  ]},
  { icon: 'services', key: 'servicesMenu', items: [
    { path: '/services', icon: 'services', key: 'services' },
    { path: '/services/control', icon: 'service-control', key: 'serviceControl' },
    { path: '/services/traffic', icon: 'service-traffic', key: 'serviceTraffic' },
  ]},
  { icon: 'api-keys', key: 'apiMenu', items: [
    { path: '/web-service/keys', icon: 'api-keys', key: 'apiKeys' },
    { path: '/web-service/roles', icon: 'api-roles', key: 'apiRoles' },
    { path: '/web-service/docs', icon: 'api-docs', key: 'apiDocs' },
  ]},
  { icon: 'logs', key: 'logsMenu', items: [
    { path: '/logs/system', icon: 'logs', key: 'logsSystem' },
    { path: '/logs/terminal', icon: 'logs-terminal', key: 'logsTerminal' },
    { path: '/logs/api', icon: 'logs-api', key: 'logsApi' },
    { path: '/logs/admin', icon: 'logs-admin', key: 'logsAdmin' },
    { path: '/logs/email', icon: 'email', key: 'logsEmail' },
    { path: '/logs/sms', icon: 'sms', key: 'logsSms' },
  ]},
  { icon: 'staff', key: 'staffMenu', items: [
    { path: '/staff', icon: 'staff', key: 'staff' },
    { path: '/staff/roles', icon: 'staff-roles', key: 'staffRoles' },
  ]},
  { path: '/settings', icon: 'settings', key: 'settings' },
  { path: '/events', icon: 'events', key: 'events' },
  { path: '/help', icon: 'help', key: 'help' },
  { path: '/about', icon: 'about', key: 'about' },
];

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon, CalendarPopover],
  template: `
  <div class="layout" [class.collapsed]="collapsed()" [class.mobile-open]="mobileOpen()">
    <div class="scrim" (click)="mobileOpen.set(false)"></div>
    <aside class="sidebar glass">
      <a class="brand" routerLink="/dashboard" (click)="mobileOpen.set(false)">
        <span class="brand-mark" aria-hidden="true"><img src="logo.svg" alt="" width="40" height="40"></span>
        <span class="brand-name">FlowDS</span>
      </a>
      <nav class="menu" [attr.aria-label]="i18n.t('منوی اصلی', 'Main menu')">
        @for (entry of menu; track entry.key) {
          @if (isGroup(entry)) {
            <button type="button" class="menu-item group-head" (click)="toggleGroup(entry.key)"
                    [attr.aria-expanded]="openGroups().has(entry.key)">
              <app-icon [name]="entry.icon" [size]="21" />
              <span class="label">{{ i18n.d(entry.key) }}</span>
              <span class="chev" [class.open]="openGroups().has(entry.key)"><app-icon name="chevron" [size]="16" /></span>
            </button>
            @if (openGroups().has(entry.key) || collapsed()) {
              <div class="submenu">
                @for (item of entry.items; track item.path) {
                  <a class="menu-item sub" [routerLink]="item.path" routerLinkActive="active"
                     [routerLinkActiveOptions]="{ exact: true }" (click)="mobileOpen.set(false)"
                     [title]="i18n.d(item.key)">
                    <app-icon [name]="item.icon" [size]="20" />
                    <span class="label">{{ i18n.d(item.key) }}</span>
                  </a>
                }
              </div>
            }
          } @else {
            <a class="menu-item" [routerLink]="entry.path" routerLinkActive="active"
               [routerLinkActiveOptions]="{ exact: true }" (click)="mobileOpen.set(false)"
               [title]="i18n.d(entry.key)">
              <app-icon [name]="entry.icon" [size]="21" />
              <span class="label">{{ i18n.d(entry.key) }}</span>
            </a>
          }
        }
      </nav>
      <button type="button" class="menu-item collapse-btn" (click)="toggleCollapsed()">
        <app-icon name="menu" [size]="20" />
        <span class="label">{{ collapsed() ? i18n.t('باز کردن منو', 'Expand menu') : i18n.t('جمع کردن منو', 'Collapse menu') }}</span>
      </button>
    </aside>

    <div class="main">
      <header class="topbar glass">
        <button type="button" class="btn btn-ghost icon-btn burger" (click)="mobileOpen.set(true)"
                [attr.aria-label]="i18n.t('منو', 'Menu')"><app-icon name="menu" [size]="22" /></button>
        <span class="top-title">FlowDS</span>
        <span class="spacer"></span>
        <!-- LMP order: calendar popover immediately left of the bell (RTL). -->
        <a class="btn btn-ghost icon-btn" routerLink="/events"
           [attr.aria-label]="i18n.t('رویدادها', 'Events')"
           [title]="i18n.t('رویدادها', 'Events')"><app-icon name="bell" [size]="21" /></a>
        <app-calendar-popover></app-calendar-popover>

        <div class="pop-wrap">
          <button type="button" class="btn btn-ghost icon-btn" (click)="togglePop('theme')"
                  [attr.aria-label]="i18n.d('theme')"><app-icon name="palette" [size]="21" /></button>
          @if (pop() === 'theme') {
            <div class="popover card">
              <div class="seg">
                <button type="button" [class.active]="theme.mode() === 'light'" (click)="theme.setMode('light')">
                  <app-icon name="sun" [size]="16" />{{ i18n.t('روشن', 'Light') }}</button>
                <button type="button" [class.active]="theme.mode() === 'auto'" (click)="theme.setMode('auto')">
                  <app-icon name="auto-theme" [size]="16" />{{ i18n.t('خودکار', 'Auto') }}</button>
                <button type="button" [class.active]="theme.mode() === 'dark'" (click)="theme.setMode('dark')">
                  <app-icon name="moon" [size]="16" />{{ i18n.t('تیره', 'Dark') }}</button>
              </div>
              <div class="swatches">
                @for (p of theme.presets; track p.id) {
                  <button type="button" class="swatch" [class.selected]="theme.preset() === p.id"
                          [style.background]="p.light.gradient" (click)="theme.setPreset(p.id)"
                          [attr.aria-label]="p.id" [title]="p.id"></button>
                }
              </div>
            </div>
          }
        </div>

        <div class="pop-wrap">
          <button type="button" class="btn btn-ghost icon-btn" (click)="togglePop('lang')"
                  [attr.aria-label]="i18n.d('language')"><app-icon name="globe" [size]="21" /></button>
          @if (pop() === 'lang') {
            <div class="popover card small">
              @for (l of langs; track l.code) {
                <button type="button" class="pop-item" [class.active]="i18n.lang() === l.code" (click)="setLang(l.code)">
                  {{ l.native }}
                  @if (i18n.lang() === l.code) { <app-icon name="check" [size]="16" /> }
                </button>
              }
            </div>
          }
        </div>

        <div class="pop-wrap">
          <button type="button" class="btn btn-ghost user-btn" (click)="togglePop('user')">
            <span class="avatar">@if (auth.user()?.avatar_url) { <img [src]="auth.user()!.avatar_url" alt="" width="36" height="36" style="border-radius:12px;object-fit:cover"> } @else { <app-icon name="profile" [size]="19" /> }</span>
            <span class="username">{{ auth.user()?.full_name || auth.user()?.username || '' }}</span>
          </button>
          @if (pop() === 'user') {
            <div class="popover card small">
              <a class="pop-item" routerLink="/profile" (click)="pop.set('')">
                <app-icon name="profile" [size]="18" />{{ i18n.d('profile') }}</a>
              <a class="pop-item" routerLink="/settings" (click)="pop.set('')">
                <app-icon name="settings" [size]="18" />{{ i18n.d('settings') }}</a>
              <button type="button" class="pop-item danger" (click)="logout()">
                <app-icon name="logout" [size]="18" />{{ i18n.d('logout') }}</button>
            </div>
          }
        </div>
      </header>

      <main class="content" (click)="pop.set('')">
        <router-outlet />
      </main>
    </div>

  </div>`,
  styles: [`
    .layout{display:flex;min-height:100dvh}
    .sidebar{background:var(--glass-menu);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);box-shadow:none;position:sticky;top:0;height:100dvh;width:var(--sidebar-w);flex:none;display:flex;flex-direction:column;
      padding:16px 12px;z-index:60;transition:width .3s cubic-bezier(.22,1,.36,1);border-inline-end:1px solid var(--border)}
    .collapsed .sidebar{width:var(--sidebar-collapsed)}
    .brand{display:flex;align-items:center;gap:10px;padding:8px 10px 16px}
    .brand-mark{width:46px;height:46px;border-radius:15px;background:var(--accent-gradient);display:grid;place-items:center;flex:none;
      box-shadow:0 10px 24px rgba(109,93,246,.35)}
    .brand-mark svg{width:32px;height:32px}
    .brand-name{font-size:19px;font-weight:700;white-space:nowrap}
    .menu{flex:1;overflow-y:auto;overflow-x:hidden;display:flex;flex-direction:column;gap:3px;padding-inline-end:2px}
    .menu-item{display:flex;align-items:center;gap:10px;width:100%;padding:10px 12px;margin:2px 0;border:none;background:transparent;
      border-radius:16px;font-weight:400;font-size:15px;color:var(--text);text-align:start;white-space:nowrap;
      transition:background .15s,transform .15s}
    .menu-item:hover{background:var(--surface-2);transform:translateX(3px)}
    :host-context([dir="rtl"]) .menu-item:hover{transform:translateX(-3px)}
    .menu-item.active{background:var(--accent-gradient);color:#fff;font-weight:600;box-shadow:0 6px 16px rgba(109,93,246,.35)}
    .menu-item.sub{padding:9px 12px;padding-inline-start:34px;font-size:14px}
    .group-head .chev{margin-inline-start:auto;transition:transform .25s;display:grid;place-items:center}
    :host-context([dir="rtl"]) .chev{transform:scaleX(-1)}
    :host-context([dir="rtl"]) .chev.open{transform:scaleX(-1) rotate(90deg)}
    .chev.open{transform:rotate(90deg)}
    .submenu{display:flex;flex-direction:column;gap:2px;animation:page-in .3s ease both}
    .collapsed .label,.collapsed .chev{display:none}
    .collapsed .menu-item{justify-content:center;padding:11px 6px}
    .collapsed .brand{justify-content:center}
    .collapsed .brand-name{display:none}
    .collapse-btn{margin-top:10px;border-top:1px solid var(--border);border-radius:0 0 14px 14px}
    .main{flex:1;min-width:0;display:flex;flex-direction:column}
    .topbar{background:var(--glass-menu);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);box-shadow:none;position:sticky;top:0;z-index:50;display:flex;align-items:center;gap:12px;
      padding:calc(12px + env(safe-area-inset-top,0px)) calc(20px + env(safe-area-inset-right,0px)) 12px calc(20px + env(safe-area-inset-left,0px));
      border-bottom:1px solid var(--border)}
    .topbar>*{flex:none}
    .topbar>.spacer{flex:1 1 auto;min-width:0}
    .top-title{font-weight:900;font-size:18px;display:none}
    .spacer{flex:1}
    .burger{display:none}
    .pop-wrap{position:relative}
    .topbar .popover{position:absolute;top:calc(100% + 10px);inset-inline-end:0;width:300px;max-width:calc(100vw - 32px);z-index:80;background:var(--glass-menu);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);animation:page-in .25s ease both}
    .topbar .popover.small{width:220px;padding:10px}
    .seg{display:flex;gap:4px;background:var(--surface-2);padding:4px;border-radius:13px;margin-bottom:14px}
    .seg button{flex:1;border:none;background:transparent;padding:8px 6px;border-radius:10px;font-weight:800;font-size:12.5px;
      color:var(--muted);display:flex;align-items:center;justify-content:center;gap:5px}
    .seg button.active{background:var(--accent-gradient);color:#fff}
    .swatches{display:grid;grid-template-columns:repeat(8,1fr);gap:8px}
    .swatch{width:100%;aspect-ratio:1;border-radius:50%;border:2px solid transparent;transition:transform .15s}
    .swatch:hover{transform:scale(1.15)}
    .swatch.selected{border-color:var(--text);transform:scale(1.12)}
    .pop-item{display:flex;align-items:center;gap:10px;width:100%;padding:10px 12px;border:none;background:transparent;
      border-radius:11px;font-weight:700;font-size:14px;text-align:start}
    .pop-item:hover,.pop-item.active{background:var(--accent-soft)}
    .pop-item.danger{color:var(--danger)}
    .user-btn{gap:9px}
    .avatar{width:36px;height:36px;flex:none;border-radius:50%;background:var(--accent-gradient);color:#fff;display:grid;place-items:center}
    .username{font-weight:700;font-size:14px;max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .content{flex:1;min-width:0}
    .scrim{display:none}
    @media (max-width:1024px){ .sidebar{position:fixed} }
    .topbar .icon-btn{width:38px;height:38px;min-height:38px;border-radius:999px;background:var(--surface);border:1px solid var(--border)}
    @media (max-width:900px){
      .sidebar{position:fixed;inset-inline-start:0;top:0;width:min(var(--sidebar-w),86vw);transform:translateX(-110%);visibility:hidden;
        transition:transform .3s cubic-bezier(.22,1,.36,1),visibility 0s linear .3s}
      :host-context([dir="rtl"]) .sidebar{transform:translateX(110%)}
      .mobile-open .sidebar{transform:none;visibility:visible;transition:transform .3s cubic-bezier(.22,1,.36,1);box-shadow:var(--shadow)}
      .collapsed .sidebar{width:var(--sidebar-w)}
      .collapsed .label,.collapsed .brand-name{display:inline}
      .collapsed .chev{display:grid}
      .collapsed .menu-item{justify-content:flex-start;padding:11px 13px}
      .burger{display:grid}
      .top-title{display:block}
      .username{display:none}
      .scrim{display:block;position:fixed;inset:0;background:rgba(12,14,28,.45);z-index:55;opacity:0;pointer-events:none;transition:opacity .3s}
      .mobile-open .scrim{opacity:1;pointer-events:auto}
      .topbar{gap:6px;padding:calc(10px + env(safe-area-inset-top,0px)) calc(12px + env(safe-area-inset-right,0px)) 10px calc(12px + env(safe-area-inset-left,0px))}
      .top-title{font-size:16px}
      .user-btn{padding:1px;border-radius:999px}
      .topbar .popover,.topbar .popover.small{position:fixed;top:calc(66px + env(safe-area-inset-top,0px));inset-inline:12px;width:auto;max-width:none}
    }
    @media (max-width:380px){ .top-title{display:none} }
  `],
})
export class Shell implements OnInit {
  i18n = inject(I18n);
  theme = inject(Theme);
  auth = inject(Auth);
  toasts = inject(Toasts);
  private router = inject(Router);
  menu = MENU;
  langs = SUPPORTED_LANGS;
  collapsed = signal(localStorage.getItem('flowds-sidebar') === 'collapsed');
  mobileOpen = signal(false);
  pop = signal('');
  openGroups = signal<Set<string>>(new Set());

  ngOnInit(): void {
    this.auth.loadMe();
    this.openCurrentGroup(this.router.url);
    this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => this.openCurrentGroup(e.urlAfterRedirects));
  }

  private openCurrentGroup(url: string): void {
    const path = url.split(/[?#]/)[0];
    const group = MENU.find((m): m is MenuGroup =>
      'items' in m && m.items.some((i) => i.path === path));
    this.openGroups.set(new Set(group ? [group.key] : []));
  }

  isGroup(entry: MenuItem | MenuGroup): entry is MenuGroup { return 'items' in entry; }

  toggleCollapsed(): void {
    this.collapsed.set(!this.collapsed());
    localStorage.setItem('flowds-sidebar', this.collapsed() ? 'collapsed' : 'open');
  }

  toggleGroup(key: string): void {
    if (this.collapsed()) { this.collapsed.set(false); localStorage.setItem('flowds-sidebar', 'open'); }
    this.openGroups.update((set) => {
      const next = new Set(set);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }

  togglePop(name: string): void { this.pop.set(this.pop() === name ? '' : name); }
  setLang(code: Lang): void { this.i18n.setLang(code); this.pop.set(''); }
  setMode(mode: ThemeMode): void { this.theme.setMode(mode); }

  logout(): void {
    this.auth.clear();
    void this.router.navigate(['/login']);
  }
}
