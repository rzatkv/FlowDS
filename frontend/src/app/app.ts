import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Toasts } from './core/api';
import { Icon } from './shared/icon';

@Component({
  selector: 'app-root', standalone: true, imports: [RouterOutlet, Icon],
  template: `<router-outlet />
    <div class="toasts" aria-live="polite">
      @for (toast of toasts.items(); track toast.id) {
        <div class="toast" [class.err]="toast.kind === 'err'" [class.ok]="toast.kind === 'ok'">
          <app-icon [name]="toast.kind === 'err' ? 'x' : 'check'" [size]="17" />
          <span>{{ toast.text }}</span>
        </div>
      }
    </div>`,
  styles: [`
    .toasts{position:fixed;top:18px;left:50%;transform:translateX(-50%);z-index:200;display:flex;flex-direction:column;gap:10px;width:min(560px,calc(100vw - 36px))}
    .toast{display:flex;gap:10px;align-items:flex-start;background:var(--glass-menu);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);border:1px solid var(--glass-border);border-inline-start:4px solid var(--accent);border-radius:16px;padding:12px 14px;box-shadow:var(--shadow-lg);font-weight:600}
    .toast.ok{border-inline-start-color:var(--success)}
    .toast.err{border-inline-start-color:var(--danger)}
  `],
})
export class App { toasts = inject(Toasts); }
