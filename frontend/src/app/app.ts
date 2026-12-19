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
    .toasts{position:fixed;bottom:18px;inset-inline-start:18px;z-index:200;display:flex;flex-direction:column;gap:10px;max-width:min(420px,calc(100vw - 36px))}
    .toast{display:flex;gap:10px;align-items:flex-start;background:var(--surface);border:1px solid var(--border);border-inline-start:4px solid var(--accent);border-radius:14px;padding:12px 14px;box-shadow:0 12px 32px rgba(0,0,0,.18);font-weight:700}
    .toast.ok{border-inline-start-color:var(--success)}
    .toast.err{border-inline-start-color:var(--danger)}
  `],
})
export class App { toasts = inject(Toasts); }
