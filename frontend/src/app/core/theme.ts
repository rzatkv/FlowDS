import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { THEME_PRESETS, THEME_PRESET_IDS } from './theme-presets';

export type ThemeMode = 'light' | 'dark' | 'auto';
export interface SavedTheme { mode: ThemeMode; preset: string; updated_at?: number }

const MODE_KEY = 'flowds-theme-mode';
const PRESET_KEY = 'flowds-theme-preset';
const UPDATED_KEY = 'flowds-theme-updated-at';

@Injectable({ providedIn: 'root' })
export class Theme {
  private http = inject(HttpClient);
  readonly mode = signal<ThemeMode>((localStorage.getItem(MODE_KEY) as ThemeMode) || 'auto');
  readonly preset = signal<string>(localStorage.getItem(PRESET_KEY) || 'default');
  readonly presets = THEME_PRESETS;
  private media = window.matchMedia('(prefers-color-scheme: dark)');

  constructor() {
    this.media.addEventListener('change', () => { if (this.mode() === 'auto') this.apply(); });
    this.apply();
  }

  resolvedMode(): 'light' | 'dark' {
    const mode = this.mode();
    return mode === 'auto' ? (this.media.matches ? 'dark' : 'light') : mode;
  }

  setMode(mode: ThemeMode): void {
    this.mode.set(mode);
    localStorage.setItem(MODE_KEY, mode);
    localStorage.setItem(UPDATED_KEY, String(Date.now()));
    this.apply();
    this.persist();
  }

  setPreset(id: string): void {
    if (!THEME_PRESET_IDS.includes(id)) return;
    this.preset.set(id);
    localStorage.setItem(PRESET_KEY, id);
    localStorage.setItem(UPDATED_KEY, String(Date.now()));
    this.apply();
    this.persist();
  }

  /** Apply the per-staff theme returned by the API after login.
   *  The user's newest explicit choice always wins: a stale server
   *  value must never flip dark back to light (or vice versa). */
  applySaved(saved: unknown): void {
    if (!saved || typeof saved !== 'object') return;
    const s = saved as Partial<SavedTheme>;
    const hasServer = s.mode === 'light' || s.mode === 'dark' || s.mode === 'auto';
    if (!hasServer) { this.persist(); return; }
    const localAt = Number(localStorage.getItem(UPDATED_KEY) || 0);
    const serverAt = Number(s.updated_at || 0);
    const hasLocal = !!localStorage.getItem(MODE_KEY);
    if (hasLocal && localAt >= serverAt) {
      // Local choice is newer (or server has no timestamp): keep it
      // and sync it up so other devices converge on it.
      this.apply();
      this.persist();
      return;
    }
    this.mode.set(s.mode as ThemeMode);
    localStorage.setItem(MODE_KEY, s.mode as ThemeMode);
    if (typeof s.preset === 'string' && THEME_PRESET_IDS.includes(s.preset)) {
      this.preset.set(s.preset);
      localStorage.setItem(PRESET_KEY, s.preset);
    }
    if (serverAt) localStorage.setItem(UPDATED_KEY, String(serverAt));
    this.apply();
  }

  private persist(): void {
    if (!localStorage.getItem('flowds-logged-in')) return;
    this.http.patch('/api/v1/auth/me/', { theme: { mode: this.mode(), preset: this.preset(), updated_at: Number(localStorage.getItem(UPDATED_KEY) || Date.now()) } })
      .subscribe({ error: () => undefined });
  }

  private apply(): void {
    const resolved = this.resolvedMode();
    const preset = THEME_PRESETS.find((p) => p.id === this.preset()) ?? THEME_PRESETS[0];
    const vars = preset[resolved];
    const root = document.documentElement;
    root.dataset['mode'] = resolved;
    root.dataset['themeMode'] = this.mode();
    root.dataset['preset'] = preset.id;
    root.style.setProperty('--accent', vars.accent);
    root.style.setProperty('--accent-2', vars.accent2);
    root.style.setProperty('--accent-soft', vars.accentSoft);
    root.style.setProperty('--accent-gradient', vars.gradient);
    root.style.setProperty('--hero-gradient', vars.hero);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', vars.accent);
  }
}
