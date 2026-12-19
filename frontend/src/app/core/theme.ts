import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { THEME_PRESETS, THEME_PRESET_IDS } from './theme-presets';

export type ThemeMode = 'light' | 'dark' | 'auto';
export interface SavedTheme { mode: ThemeMode; preset: string }

const MODE_KEY = 'flowds-theme-mode';
const PRESET_KEY = 'flowds-theme-preset';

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
    this.apply();
    this.persist();
  }

  setPreset(id: string): void {
    if (!THEME_PRESET_IDS.includes(id)) return;
    this.preset.set(id);
    localStorage.setItem(PRESET_KEY, id);
    this.apply();
    this.persist();
  }

  /** Apply the per-staff theme returned by the API after login. */
  applySaved(saved: unknown): void {
    if (!saved || typeof saved !== 'object') return;
    const s = saved as Partial<SavedTheme>;
    if (s.mode === 'light' || s.mode === 'dark' || s.mode === 'auto') {
      this.mode.set(s.mode);
      localStorage.setItem(MODE_KEY, s.mode);
    }
    if (typeof s.preset === 'string' && THEME_PRESET_IDS.includes(s.preset)) {
      this.preset.set(s.preset);
      localStorage.setItem(PRESET_KEY, s.preset);
    }
    this.apply();
  }

  private persist(): void {
    if (!localStorage.getItem('flowds-logged-in')) return;
    this.http.patch('/api/v1/auth/me/', { theme: { mode: this.mode(), preset: this.preset() } })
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
