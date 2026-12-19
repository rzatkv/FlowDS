import {
  AfterViewInit, Component, ElementRef, Input, OnDestroy, ViewChild, inject, signal,
} from '@angular/core';
import type { Terminal } from '@xterm/xterm';
import type { FitAddon } from '@xterm/addon-fit';
import { I18n } from '../core/i18n';
import { isForbiddenTerminalCommand } from '../core/shell-validation';
import { Icon } from './icon';

export interface TerminalExecResult { output: string | null; error: string | null }
export type TerminalExecutor = (command: string) => Promise<TerminalExecResult>;

/** Scrollback + history survive tab switches, per device, like a real session. */
const sessions = new Map<number, { lines: string[]; history: string[] }>();

const COMPLETIONS = [
  'show', 'show version', 'show running-config', 'show startup-config',
  'show ip interface brief', 'show interfaces', 'show vlan brief',
  'show ip route', 'show mac address-table', 'show logging', 'show clock',
  'configure terminal', 'interface', 'description', 'shutdown', 'no shutdown',
  'exit', 'end', 'write memory', 'copy running-config startup-config',
  'ping', 'traceroute', 'terminal length 0',
];

/**
 * aaPanel-style device terminal: full dark screen (xterm.js), type directly
 * in the terminal, blinking block cursor, ANSI colors, scrollback, mouse
 * selection + copy, command history, Ctrl+C/L/U/A/E/W, toolbar with
 * clear / copy / fullscreen / disconnect. Only `reload` is forbidden.
 */
@Component({
  selector: 'app-device-terminal',
  standalone: true,
  imports: [Icon],
  template: `
  <div #wrap class="aa-terminal" dir="ltr">
    <div class="aa-terminal-bar">
      <span class="aa-terminal-dot" [class.off]="!connected()"></span>
      <span class="aa-terminal-title">{{ label }}</span>
      <span class="aa-terminal-state">
        {{ connected()
          ? i18n.t('متصل', 'Connected')
          : i18n.t('قطع شده', 'Disconnected') }}
      </span>
      <span class="spacer"></span>
      <button type="button" class="aa-terminal-btn" (click)="copySelection()"
              [title]="i18n.t('کپی', 'Copy')" [attr.aria-label]="i18n.t('کپی', 'Copy')">
        <app-icon name="copy" [size]="15" />
      </button>
      <button type="button" class="aa-terminal-btn" (click)="clear()"
              [title]="i18n.t('پاک کردن', 'Clear')" [attr.aria-label]="i18n.t('پاک کردن', 'Clear')">
        <app-icon name="trash" [size]="15" />
      </button>
      <button type="button" class="aa-terminal-btn" (click)="toggleFullscreen()"
              [title]="i18n.t('تمام‌صفحه', 'Fullscreen')" [attr.aria-label]="i18n.t('تمام‌صفحه', 'Fullscreen')">
        <app-icon name="resize" [size]="15" />
      </button>
      @if (connected()) {
        <button type="button" class="aa-terminal-btn danger" (click)="disconnect()"
                [title]="i18n.t('قطع اتصال', 'Disconnect')" [attr.aria-label]="i18n.t('قطع اتصال', 'Disconnect')">
          <app-icon name="logout" [size]="15" />
        </button>
      } @else {
        <button type="button" class="aa-terminal-btn ok" (click)="reconnect()"
                [title]="i18n.t('اتصال دوباره', 'Reconnect')" [attr.aria-label]="i18n.t('اتصال دوباره', 'Reconnect')">
          <app-icon name="refresh" [size]="15" />
        </button>
      }
    </div>
    <div #screen class="aa-terminal-screen"></div>
  </div>
  `,
  styles: [`
    :host{display:block;min-width:0;max-width:100%}
    .aa-terminal{max-width:100%;background:#000;border:1px solid rgba(255,255,255,.16);border-radius:14px;
      overflow:hidden;box-shadow:0 18px 44px rgba(0,0,0,.35);display:flex;flex-direction:column}
    .aa-terminal:fullscreen{border-radius:0;border:0}
    .aa-terminal-bar{display:flex;align-items:center;gap:8px;padding:7px 10px;
      background:#1c1e24;color:#cfd3dc;font-size:12.5px;border-bottom:1px solid rgba(255,255,255,.09);
      font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;user-select:none}
    .aa-terminal-dot{width:9px;height:9px;border-radius:50%;background:#22c55e;flex:none;
      box-shadow:0 0 7px rgba(34,197,94,.8)}
    .aa-terminal-dot.off{background:#ef4444;box-shadow:0 0 7px rgba(239,68,68,.8)}
    .aa-terminal-title{font-weight:700;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .aa-terminal-state{color:#8b919e;white-space:nowrap}
    .aa-terminal-btn{display:inline-grid;place-items:center;width:30px;height:30px;flex:none;
      border:1px solid rgba(255,255,255,.14);border-radius:8px;background:rgba(255,255,255,.05);
      color:#cfd3dc;cursor:pointer;transition:background .15s,color .15s}
    .aa-terminal-btn:hover{background:rgba(255,255,255,.14);color:#fff}
    .aa-terminal-btn.danger:hover{background:rgba(239,68,68,.25);color:#ffb4b4}
    .aa-terminal-btn.ok:hover{background:rgba(34,197,94,.25);color:#b7f4c9}
    .aa-terminal-screen{height:min(62dvh,560px);min-height:320px;padding:8px 4px 4px 10px;background:#000}
    .aa-terminal:fullscreen .aa-terminal-screen{flex:1;height:auto;min-height:0}
    @media (max-width:700px){.aa-terminal-screen{height:58dvh;min-height:280px}}
  `],
})
export class DeviceTerminal implements AfterViewInit, OnDestroy {
  i18n = inject(I18n);

  @Input() deviceId = 0;
  @Input() label = '';
  @Input() prompt = 'device#';
  @Input() execute: TerminalExecutor = () => Promise.resolve({ output: null, error: null });

  @ViewChild('wrap') wrap?: ElementRef<HTMLDivElement>;
  @ViewChild('screen') screen?: ElementRef<HTMLDivElement>;

  connected = signal(true);

  private term: Terminal | null = null;
  private fit: FitAddon | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private line = '';
  private cursor = 0;
  private history: string[] = [];
  private historyIdx = -1;
  private historyDraft = '';
  private busy = false;
  private runToken = 0;
  private queue: string[] = [];
  private disposed = false;

  ngAfterViewInit(): void { void this.init(); }

  /** xterm.js is loaded lazily so it stays out of the initial bundle. */
  private async init(): Promise<void> {
    const el = this.screen?.nativeElement;
    if (!el) return;
    const [{ Terminal }, { FitAddon }] = await Promise.all([
      import('@xterm/xterm'), import('@xterm/addon-fit'),
    ]);
    if (this.disposed) return;
    const term = new Terminal({
      cursorBlink: true,
      cursorStyle: 'block',
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace',
      fontSize: 14,
      lineHeight: 1.25,
      scrollback: 5000,
      allowTransparency: false,
      macOptionIsMeta: true,
      rightClickSelectsWord: true,
      theme: {
        background: '#000000',
        foreground: '#e8e8e8',
        cursor: '#00e676',
        cursorAccent: '#000000',
        selectionBackground: 'rgba(0,230,118,.35)',
        selectionInactiveBackground: 'rgba(255,255,255,.22)',
        black: '#000000', red: '#ff5555', green: '#50fa7b', yellow: '#f1fa8c',
        blue: '#6272a4', magenta: '#ff79c6', cyan: '#8be9fd', white: '#f8f8f2',
        brightBlack: '#6272a4', brightRed: '#ff6e6e', brightGreen: '#69ff94',
        brightYellow: '#ffffa5', brightBlue: '#d6acff', brightMagenta: '#ff92df',
        brightCyan: '#a4ffff', brightWhite: '#ffffff',
      },
    });
    this.term = term;
    this.fit = new FitAddon();
    term.loadAddon(this.fit);
    term.open(el);
    this.fitNow();

    this.resizeObserver = new ResizeObserver(() => this.fitNow());
    this.resizeObserver.observe(el);
    document.addEventListener('fullscreenchange', this.onFullscreenChange);

    // Copy on select, like aaPanel.
    term.onSelectionChange(() => {
      const text = term.getSelection();
      if (text) void navigator.clipboard?.writeText(text).catch(() => undefined);
    });
    term.attachCustomKeyEventHandler((event) => {
      if (event.type !== 'keydown') return true;
      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.shiftKey && event.key.toLowerCase() === 'c') {
        event.preventDefault(); this.copySelection(); return false;
      }
      if (mod && event.shiftKey && event.key.toLowerCase() === 'v') {
        event.preventDefault(); void this.pasteClipboard(); return false;
      }
      return true;
    });
    term.onData((data) => this.onData(data));

    const saved = sessions.get(this.deviceId);
    if (saved?.lines.length) {
      this.history = [...saved.history];
      for (const savedLine of saved.lines) term.write(`${savedLine}\r\n`);
    } else {
      this.banner();
    }
    this.writePrompt();
    term.focus();
  }

  ngOnDestroy(): void {
    this.disposed = true;
    this.saveSession();
    document.removeEventListener('fullscreenchange', this.onFullscreenChange);
    this.resizeObserver?.disconnect();
    this.term?.dispose();
    this.term = null;
  }

  focus(): void { this.term?.focus(); }

  clear(): void {
    if (!this.term) return;
    this.term.clear();
    sessions.delete(this.deviceId);
    if (!this.busy) { this.line = ''; this.cursor = 0; this.writePrompt(); }
    this.term.focus();
  }

  copySelection(): void {
    if (!this.term) return;
    const selected = this.term.getSelection();
    const text = selected || this.bufferText();
    if (text) void navigator.clipboard?.writeText(text).catch(() => undefined);
    this.term.focus();
  }

  toggleFullscreen(): void {
    const el = this.wrap?.nativeElement;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void el.requestFullscreen().catch(() => undefined);
    setTimeout(() => { this.fitNow(); this.term?.focus(); }, 80);
  }

  disconnect(): void {
    if (!this.connected()) return;
    this.connected.set(false);
    this.runToken++; // discard any in-flight result
    this.busy = false;
    this.queue = [];
    this.term?.write('\r\n\x1b[31mConnection closed.\x1b[0m\r\n');
    this.saveSession();
  }

  reconnect(): void {
    if (this.connected()) return;
    this.connected.set(true);
    this.line = ''; this.cursor = 0;
    this.term?.write('\x1b[32mConnected.\x1b[0m\r\n');
    this.writePrompt();
    this.term?.focus();
  }

  private onFullscreenChange = (): void => {
    setTimeout(() => { this.fitNow(); this.term?.focus(); }, 60);
  };

  private fitNow(): void {
    try { this.fit?.fit(); } catch { /* screen not laid out yet */ }
  }

  private banner(): void {
    const t = this.term;
    if (!t) return;
    t.write(`\x1b[1;32mFlowDS Terminal\x1b[0m  ${this.label}\r\n`);
    // Terminal screen text stays English/LTR like a real device console;
    // Persian would render reversed inside xterm's bidi handling.
    t.write('\x1b[90mOnly the reload command is not allowed; every command is logged.\x1b[0m\r\n\r\n');
  }

  private writePrompt(): void {
    this.term?.write(`\x1b[1;32m${this.prompt}\x1b[0m `);
  }

  private bufferText(): string {
    const buffer = this.term?.buffer.active;
    if (!buffer) return '';
    const lines: string[] = [];
    for (let i = 0; i < buffer.length; i++) {
      lines.push(buffer.getLine(i)?.translateToString(true) ?? '');
    }
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    return lines.join('\n');
  }

  private saveSession(): void {
    if (!this.term) return;
    const text = this.bufferText();
    sessions.set(this.deviceId, {
      lines: text ? text.split('\n').slice(-2000) : [],
      history: [...this.history],
    });
  }

  private async pasteClipboard(): Promise<void> {
    try {
      const text = await navigator.clipboard.readText();
      if (text) this.onData(text);
    } catch { /* clipboard permission denied; native paste still works */ }
  }

  /** Redraw the editable line after the prompt, keeping the cursor in place. */
  private redrawLine(): void {
    const t = this.term;
    if (!t) return;
    t.write(`\r\x1b[K\x1b[1;32m${this.prompt}\x1b[0m ${this.line}`);
    const back = this.line.length - this.cursor;
    if (back > 0) t.write(`\x1b[${back}D`);
  }

  private setLine(value: string): void {
    this.line = value;
    this.cursor = value.length;
    this.redrawLine();
  }

  private onData(data: string): void {
    if (!this.connected() || this.disposed) return;
    let i = 0;
    while (i < data.length) {
      const ch = data[i];
      if (ch === '\x1b') { i += this.onEscape(data.slice(i)); continue; }
      if (ch === '\r' || ch === '\n') {
        // Swallow the \n half of a pasted \r\n pair.
        if (ch === '\r' && data[i + 1] === '\n') i++;
        i++;
        this.submitLine();
        continue;
      }
      if (ch === '\x7f' || ch === '\b') { // Backspace
        i++;
        if (!this.busy && this.cursor > 0) {
          this.line = this.line.slice(0, this.cursor - 1) + this.line.slice(this.cursor);
          this.cursor--;
          this.redrawLine();
        }
        continue;
      }
      if (ch === '\t') { i++; this.complete(); continue; }
      if (ch < ' ') { i++; this.onControl(ch); continue; }
      // Printable run (typing or paste): insert up to the next control char.
      let j = i;
      while (j < data.length && data[j] >= ' ' && data[j] !== '\x7f') j++;
      const text = data.slice(i, j);
      i = j;
      if (!this.busy) {
        this.line = this.line.slice(0, this.cursor) + text + this.line.slice(this.cursor);
        this.cursor += text.length;
        this.historyIdx = -1;
        this.redrawLine();
      }
    }
  }

  /** Returns how many chars the escape sequence consumed. */
  private onEscape(seq: string): number {
    const match = /^\x1b(?:\[([0-9;]*)([A-Za-z~])|O([A-Za-z]))/.exec(seq);
    if (!match) return 1;
    const code = match[2] ?? match[3] ?? '';
    if (!this.busy) {
      if (code === 'A') this.historyStep(-1);          // Up
      else if (code === 'B') this.historyStep(1);      // Down
      else if (code === 'C') {                          // Right
        if (this.cursor < this.line.length) { this.cursor++; this.term?.write('\x1b[C'); }
      } else if (code === 'D') {                        // Left
        if (this.cursor > 0) { this.cursor--; this.term?.write('\x1b[D'); }
      } else if (code === 'H' || (code === '~' && match[1] === '1')) {
        this.cursor = 0; this.redrawLine();             // Home
      } else if (code === 'F' || (code === '~' && match[1] === '4')) {
        this.cursor = this.line.length; this.redrawLine(); // End
      } else if (code === '~' && match[1] === '3') {   // Delete
        if (this.cursor < this.line.length) {
          this.line = this.line.slice(0, this.cursor) + this.line.slice(this.cursor + 1);
          this.redrawLine();
        }
      }
    }
    return match[0].length;
  }

  private onControl(ch: string): void {
    if (ch === '\x03') { // Ctrl+C
      this.term?.write('^C\r\n');
      this.queue = [];
      if (this.busy) { this.runToken++; this.busy = false; }
      this.line = ''; this.cursor = 0; this.historyIdx = -1;
      this.writePrompt();
      return;
    }
    if (this.busy) return;
    if (ch === '\x0c') { // Ctrl+L
      const draft = this.line;
      this.term?.clear();
      this.line = draft; this.cursor = draft.length;
      this.redrawLine();
    } else if (ch === '\x01') { this.cursor = 0; this.redrawLine(); }        // Ctrl+A
    else if (ch === '\x05') { this.cursor = this.line.length; this.redrawLine(); } // Ctrl+E
    else if (ch === '\x15') { this.setLine(''); }                              // Ctrl+U
    else if (ch === '\x0b') {                                                  // Ctrl+K
      this.line = this.line.slice(0, this.cursor); this.redrawLine();
    } else if (ch === '\x17') {                                                // Ctrl+W
      const before = this.line.slice(0, this.cursor).replace(/\S+\s*$/, '');
      this.line = before + this.line.slice(this.cursor);
      this.cursor = before.length;
      this.redrawLine();
    }
  }

  private historyStep(direction: -1 | 1): void {
    if (!this.history.length) return;
    if (this.historyIdx === -1) {
      if (direction === 1) return;
      this.historyDraft = this.line;
      this.historyIdx = this.history.length - 1;
    } else {
      this.historyIdx += direction;
      if (this.historyIdx >= this.history.length) {
        this.historyIdx = -1;
        this.setLine(this.historyDraft);
        return;
      }
      this.historyIdx = Math.max(0, this.historyIdx);
    }
    this.setLine(this.history[this.historyIdx] ?? '');
  }

  private complete(): void {
    if (this.busy || this.cursor !== this.line.length) return;
    const prefix = this.line.toLowerCase();
    if (!prefix.trim()) return;
    const pool = [...this.history].reverse().concat(COMPLETIONS);
    const matches = [...new Set(pool.filter((c) => c.toLowerCase().startsWith(prefix)))];
    if (matches.length === 1) { this.setLine(matches[0]); return; }
    if (matches.length > 1) {
      // Extend to the longest common prefix, list candidates on a second Tab.
      let common = matches[0];
      for (const m of matches) {
        while (!m.toLowerCase().startsWith(common.toLowerCase())) common = common.slice(0, -1);
      }
      if (common.length > this.line.length) { this.setLine(common); return; }
      this.term?.write(`\r\n${matches.slice(0, 24).join('   ')}\r\n`);
      this.redrawLine();
    }
  }

  private submitLine(): void {
    const command = this.line.trim();
    this.term?.write('\r\n');
    this.line = ''; this.cursor = 0; this.historyIdx = -1;
    if (!command) { if (!this.busy) this.writePrompt(); return; }
    if (this.history[this.history.length - 1] !== command) this.history.push(command);
    if (this.busy) { this.queue.push(command); return; }
    void this.run(command);
  }

  private async run(command: string): Promise<void> {
    if (isForbiddenTerminalCommand(command)) {
      this.term?.write('\x1b[31mThe reload command is not allowed.\x1b[0m\r\n');
      this.afterRun();
      return;
    }
    this.busy = true;
    const token = ++this.runToken;
    let result: TerminalExecResult;
    try {
      result = await this.execute(command);
    } catch (err) {
      result = { output: null, error: err instanceof Error ? err.message : String(err) };
    }
    if (this.disposed || token !== this.runToken) return; // Ctrl+C / disconnect
    this.busy = false;
    if (result.output) this.writeOutput(result.output);
    if (result.error) this.term?.write(`\x1b[31m${this.normalize(result.error)}\x1b[0m`);
    this.afterRun();
  }

  private afterRun(): void {
    this.saveSession();
    const next = this.queue.shift();
    if (next) {
      this.term?.write(`\x1b[1;32m${this.prompt}\x1b[0m ${next}\r\n`);
      void this.run(next);
      return;
    }
    if (this.connected()) this.writePrompt();
    this.term?.scrollToBottom();
  }

  private normalize(text: string): string {
    const out = text.replace(/\r?\n/g, '\r\n');
    return out.endsWith('\r\n') ? out : `${out}\r\n`;
  }

  private writeOutput(text: string): void {
    // Device output may already carry ANSI colors; pass them through.
    this.term?.write(this.normalize(text));
  }
}
