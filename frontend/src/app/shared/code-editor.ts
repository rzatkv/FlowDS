import {
  AfterViewInit, Component, ElementRef, EventEmitter, Input, OnChanges,
  OnDestroy, Output, SimpleChanges, ViewChild,
} from '@angular/core';
import type { EditorView as EditorViewType } from 'codemirror';
import type { Compartment as CompartmentType } from '@codemirror/state';
import type { StateEffect as StateEffectType } from '@codemirror/state';

/**
 * CodeMirror 6 editor for shell bodies and email-template HTML.
 * Replaces the plain textareas: line numbers, history, bracket matching,
 * HTML highlighting, and — for shells — the forbidden lines painted red
 * live (spec: «نوشته ممنوعه قرمز»), driven by the caller's validation.
 * The value API mirrors ngModel closely enough for the existing forms:
 * [value] in, (valueChange) out; external changes (variable insert
 * buttons, opening edit) are synced into the document.
 */

// CodeMirror modules are imported lazily in ngAfterViewInit (like xterm
// and three) so the editor stays out of the initial bundle; the invalid
// -line effect/field/theme are built there from the loaded modules.
type InvalidLinesEffect = ReturnType<typeof StateEffectType.define<number[]>>;
let setInvalidLines: InvalidLinesEffect | null = null;

const editorThemeSpec = {
  '&': {
    backgroundColor: 'var(--surface-2)',
    color: 'var(--text)',
    border: '1.5px solid var(--border)',
    borderRadius: '14px',
    fontSize: '13.5px',
  },
  '&.cm-focused': {
    outline: 'none',
    borderColor: 'var(--accent)',
    boxShadow: '0 0 0 4px var(--accent-soft)',
  },
  '.cm-content': {
    fontFamily: 'ui-monospace,SFMono-Regular,Menlo,Consolas,monospace',
    padding: '10px 0',
    caretColor: 'var(--accent)',
  },
  '.cm-gutters': {
    backgroundColor: 'transparent',
    color: 'var(--muted)',
    border: 'none',
    borderInlineEnd: '1px solid var(--border)',
  },
  '.cm-activeLine': { backgroundColor: 'var(--accent-soft)' },
  '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--accent)' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': {
    backgroundColor: 'rgba(109,93,246,.28)',
  },
  '.cm-invalid-line': {
    backgroundColor: 'rgba(220,38,38,.14)',
    color: 'var(--danger)',
    fontWeight: '700',
  },
  '.cm-scroller': { overflow: 'auto', maxHeight: '420px' },
};

@Component({
  selector: 'app-code-editor',
  standalone: true,
  template: '<div #host dir="ltr" [attr.aria-label]="label"></div>',
  styles: [':host{display:block;min-width:0}'],
})
export class CodeEditor implements AfterViewInit, OnChanges, OnDestroy {
  @Input() value = '';
  @Input() language: 'shell' | 'html' = 'shell';
  @Input() invalidLines: number[] = [];
  @Input() placeholder = '';
  @Input() label = '';
  @Output() valueChange = new EventEmitter<string>();
  @ViewChild('host', { static: true }) host!: ElementRef<HTMLDivElement>;

  private view: EditorViewType | null = null;
  private languageCompartment: CompartmentType | null = null;
  private htmlExtension: (() => unknown) | null = null;
  private destroyed = false;
  private syncing = false;

  async ngAfterViewInit(): Promise<void> {
    const [{ basicSetup, EditorView }, state, view, langHtml] = await Promise.all([
      import('codemirror'),
      import('@codemirror/state'),
      import('@codemirror/view'),
      import('@codemirror/lang-html'),
    ]);
    if (this.destroyed) return;
    this.htmlExtension = langHtml.html as () => unknown;
    this.languageCompartment = new state.Compartment();
    setInvalidLines = state.StateEffect.define<number[]>();
    const invalidEffect = setInvalidLines;
    const invalidLineField = state.StateField.define({
      create: () => view.Decoration.none,
      update(decorations, tr) {
        let next = decorations.map(tr.changes);
        for (const effect of tr.effects) {
          if (effect.is(invalidEffect)) {
            const ranges = effect.value
              .filter((line: number) => line >= 1 && line <= tr.state.doc.lines)
              .map((line: number) => view.Decoration
                .line({ class: 'cm-invalid-line' })
                .range(tr.state.doc.line(line).from));
            next = view.Decoration.set(ranges, true);
          }
        }
        return next;
      },
      provide: (field) => EditorView.decorations.from(field),
    });
    const updateListener = EditorView.updateListener.of((update) => {
      if (update.docChanged && !this.syncing) {
        this.valueChange.emit(update.state.doc.toString());
      }
    });
    this.view = new EditorView({
      parent: this.host.nativeElement,
      state: state.EditorState.create({
        doc: this.value ?? '',
        extensions: [
          basicSetup,
          EditorView.theme(editorThemeSpec),
          invalidLineField,
          this.languageCompartment.of(
            this.language === 'html' ? langHtml.html() : []),
          EditorView.lineWrapping,
          ...(this.placeholder ? [view.placeholder(this.placeholder)] : []),
          updateListener,
        ],
      }),
    });
    this.applyInvalidLines();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.view) return;
    if (changes['language'] && this.languageCompartment) {
      this.view.dispatch({
        effects: this.languageCompartment.reconfigure(
          this.language === 'html' && this.htmlExtension
            ? (this.htmlExtension() as never) : []),
      });
    }
    if (changes['value']) {
      const current = this.view.state.doc.toString();
      const next = this.value ?? '';
      if (next !== current) {
        // External change (edit-open, variable insert): replace the doc
        // without echoing valueChange back into the form.
        this.syncing = true;
        this.view.dispatch({
          changes: { from: 0, to: current.length, insert: next },
        });
        this.syncing = false;
      }
    }
    if (changes['invalidLines'] || changes['value']) this.applyInvalidLines();
  }

  private applyInvalidLines(): void {
    if (this.view && setInvalidLines) {
      this.view.dispatch({ effects: setInvalidLines.of(this.invalidLines ?? []) });
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.view?.destroy();
    this.view = null;
  }
}
