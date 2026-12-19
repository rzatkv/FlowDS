import { Component, OnDestroy, OnInit, effect, inject, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SwUpdate } from '@angular/service-worker';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Toasts } from './core/api';
import { I18n } from './core/i18n';
import { Icon } from './shared/icon';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

@Component({
  selector: 'app-root', standalone: true, imports: [RouterOutlet, Icon],
  template: `<router-outlet />
    @if (installPrompt()) {
      <div class="install-bar glass" role="dialog"
           [attr.aria-label]="i18n.t('نصب برنامه', 'Install app')">
        <img src="icons/icon-192.png" alt="" width="40" height="40">
        <span class="install-text">{{ i18n.t('FlowDS را روی این دستگاه نصب کنید', 'Install FlowDS on this device') }}</span>
        <button type="button" class="btn btn-primary btn-sm" (click)="install()">
          {{ i18n.t('نصب', 'Install') }}
        </button>
        <button type="button" class="btn btn-ghost icon-btn" (click)="dismissInstall()"
                [attr.aria-label]="i18n.t('بستن', 'Close')"><app-icon name="x" [size]="17" /></button>
      </div>
    }`,
  styles: [`
    .install-bar{position:fixed;z-index:190;inset-inline:12px;bottom:calc(12px + env(safe-area-inset-bottom,0px));
      max-width:520px;margin-inline:auto;display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:20px}
    .install-bar img{border-radius:11px;flex:none}
    .install-text{flex:1;min-width:0;font-weight:700;font-size:14px}
    .install-bar .icon-btn{width:36px;height:36px;min-height:36px;border-radius:999px;flex:none}
  `],
})
export class App implements OnInit, OnDestroy {
  toasts = inject(Toasts);
  private snackBar = inject(MatSnackBar);
  private seenToastIds = new Set<number>();

  constructor() {
    // Every existing caller keeps using Toasts.ok/err; Angular
    // Material's MatSnackBar renders them (glass styling in styles.css).
    effect(() => {
      for (const toast of this.toasts.items()) {
        if (this.seenToastIds.has(toast.id)) continue;
        this.seenToastIds.add(toast.id);
        this.snackBar.open(toast.text, undefined, {
          duration: 6000,
          horizontalPosition: 'center',
          verticalPosition: 'top',
          panelClass: ['flowds-toast', `flowds-toast-${toast.kind}`],
        });
      }
    });
  }
  i18n = inject(I18n);
  private swUpdate = inject(SwUpdate);
  installPrompt = signal<BeforeInstallPromptEvent | null>(null);
  private updateTimer: ReturnType<typeof setInterval> | null = null;
  private reloading = false;

  private onBeforeInstallPrompt = (e: Event): void => {
    // Offer installation in-app instead of relying on the browser menu;
    // never when already running as the installed app or after dismissal.
    e.preventDefault();
    if (window.matchMedia('(display-mode: standalone)').matches) return;
    if (sessionStorage.getItem('flowds-install-dismissed')) return;
    this.installPrompt.set(e as BeforeInstallPromptEvent);
  };

  private tableObserver: MutationObserver | null = null;

  private annotateTables(): void {
    // Mobile tables render as labelled cards; copy each header text onto
    // its cells so no column is cut off or unlabelled on phones.
    document.querySelectorAll<HTMLTableElement>('table.tbl').forEach((table) => {
      const heads = Array.from(table.querySelectorAll('thead th'))
        .map((th) => (th.textContent || '').trim());
      if (!heads.length) return;
      table.querySelectorAll('tbody tr').forEach((row) => {
        Array.from(row.children).forEach((cell, i) => {
          if (heads[i]) cell.setAttribute('data-label', heads[i]);
        });
      });
    });
  }

  ngOnInit(): void {
    window.addEventListener('beforeinstallprompt', this.onBeforeInstallPrompt);
    this.annotateTables();
    this.tableObserver = new MutationObserver(() => this.annotateTables());
    this.tableObserver.observe(document.body, { childList: true, subtree: true });
    if (!this.swUpdate.isEnabled) return;
    // A repaired panel must reach installed PWAs: without this the service
    // worker kept serving the old build until every tab was closed.
    this.swUpdate.versionUpdates.subscribe((event) => {
      if (event.type === 'VERSION_READY' && !this.reloading) {
        this.reloading = true;
        this.toasts.ok(this.i18n.t(
          'نسخه جدید آماده است؛ صفحه بازخوانی می‌شود…',
          'A new version is ready; reloading…'));
        void this.swUpdate.activateUpdate()
          .catch(() => undefined)
          .then(() => setTimeout(() => window.location.reload(), 1600));
      }
    });
    this.swUpdate.unrecoverable.subscribe(() => {
      if (!this.reloading) { this.reloading = true; window.location.reload(); }
    });
    const check = (): void => { void this.swUpdate.checkForUpdate().catch(() => undefined); };
    check();
    // A repair must reach an open panel within minutes, not an hour:
    // re-check on focus/visibility return and every minute.
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') check();
    });
    this.updateTimer = setInterval(check, 60 * 1000);
    // When a repaired build's worker takes control, reload once so the
    // open panel never keeps running the previous build's JS/CSS.
    navigator.serviceWorker?.addEventListener('controllerchange', () => {
      if (!this.reloading) { this.reloading = true; window.location.reload(); }
    });
  }

  ngOnDestroy(): void {
    window.removeEventListener('beforeinstallprompt', this.onBeforeInstallPrompt);
    if (this.updateTimer) clearInterval(this.updateTimer);
    this.tableObserver?.disconnect();
  }

  async install(): Promise<void> {
    const prompt = this.installPrompt();
    if (!prompt) return;
    this.installPrompt.set(null);
    await prompt.prompt();
    await prompt.userChoice.catch(() => undefined);
  }

  dismissInstall(): void {
    sessionStorage.setItem('flowds-install-dismissed', '1');
    this.installPrompt.set(null);
  }
}
