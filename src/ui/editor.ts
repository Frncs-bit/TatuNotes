// Editor Markdown Live Preview (CodeMirror 6 — estilo Obsidian).
// - Linhas sem o cursor: renderizadas limpas (oculta #, **, *, `, >, -, [ ], $...$).
// - Linha com o cursor: revela a sintaxe crua para edição direta (ex.: apagar um #),
//   mantendo a tipografia e preparando classes semânticas para futuros temas CSS.
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { syntaxTree } from '@codemirror/language';
import { EditorState, type Range } from '@codemirror/state';
import {
  Decoration,
  type DecorationSet,
  EditorView,
  keymap,
  placeholder,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from '@codemirror/view';
import { GFM } from '@lezer/markdown';
import katex from 'katex';
import 'katex/dist/katex.min.css';

// ---------- Widgets inline (renderizados nas linhas inativas) ----------
class CheckboxWidget extends WidgetType {
  constructor(
    readonly checked: boolean,
    readonly boxFrom: number,
    readonly boxTo: number,
  ) {
    super();
  }

  eq(other: CheckboxWidget) {
    return this.checked === other.checked && this.boxFrom === other.boxFrom && this.boxTo === other.boxTo;
  }

  toDOM(view: EditorView) {
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.className = 'cm-task-box';
    input.checked = this.checked;
    input.setAttribute('aria-label', this.checked ? 'Concluído' : 'Pendente');
    input.addEventListener('mousedown', (e) => {
      // Impede que o clique coloque o cursor na linha (mantém alternância limpa com 1 clique)
      e.preventDefault();
      e.stopPropagation();
      const next = this.checked ? '[ ]' : '[x]';
      view.dispatch({ changes: { from: this.boxFrom, to: this.boxTo, insert: next } });
    });
    return input;
  }

  ignoreEvent() {
    return true;
  }
}

class BulletWidget extends WidgetType {
  toDOM() {
    const span = document.createElement('span');
    span.className = 'cm-bullet';
    span.setAttribute('aria-hidden', 'true');
    span.textContent = '•';
    return span;
  }
}

class HrWidget extends WidgetType {
  toDOM() {
    const span = document.createElement('span');
    span.className = 'cm-hr-line';
    span.setAttribute('aria-hidden', 'true');
    return span;
  }
}

class MathWidget extends WidgetType {
  constructor(
    readonly latex: string,
    readonly display: boolean,
    readonly from: number,
  ) {
    super();
  }

  eq(other: MathWidget) {
    return this.latex === other.latex && this.display === other.display && this.from === other.from;
  }

  toDOM(view: EditorView) {
    const span = document.createElement('span');
    span.className = `cm-math-widget${this.display ? ' is-display' : ''}`;
    span.title = 'Clique para editar a fórmula LaTeX';
    try {
      span.innerHTML = katex.renderToString(this.latex, {
        displayMode: this.display,
        throwOnError: false,
      });
    } catch {
      span.textContent = this.latex;
    }
    span.addEventListener('mousedown', (e) => {
      e.preventDefault();
      view.dispatch({ selection: { anchor: this.from + 1 } });
      view.focus();
    });
    return span;
  }

  ignoreEvent() {
    return true;
  }
}

// ---------- Decorações reutilizáveis ----------
const hiddenMark = Decoration.replace({});
const syntaxMark = Decoration.mark({ class: 'cm-md-mark' });
const boldMark = Decoration.mark({ class: 'cm-md-bold' });
const italicMark = Decoration.mark({ class: 'cm-md-italic' });
const strikeMark = Decoration.mark({ class: 'cm-md-strike' });
const inlineCodeMark = Decoration.mark({ class: 'cm-md-code' });
const taskDoneLine = Decoration.line({ class: 'cm-task-done' });
const quoteLine = Decoration.line({ class: 'cm-md-quote' });
const codeBlockLine = Decoration.line({ class: 'cm-md-codeblock' });
const headingLines = [
  Decoration.line({ class: 'cm-h1' }),
  Decoration.line({ class: 'cm-h2' }),
  Decoration.line({ class: 'cm-h3' }),
  Decoration.line({ class: 'cm-h4' }),
];

function activeLineNumbers(state: EditorState): Set<number> {
  const active = new Set<number>();
  for (const r of state.selection.ranges) {
    const startLine = state.doc.lineAt(r.from).number;
    const endLine = state.doc.lineAt(r.to).number;
    for (let ln = startLine; ln <= endLine; ln++) active.add(ln);
  }
  return active;
}

function buildLiveDecorations(view: EditorView): DecorationSet {
  const { state } = view;
  const doc = state.doc;
  const activeLines = activeLineNumbers(state);
  const decos: Range<Decoration>[] = [];
  const codeLines = new Set<number>();

  for (const { from, to } of view.visibleRanges) {
    // 1. Percorre a árvore Markdown (GFM)
    syntaxTree(state).iterate({
      from,
      to,
      enter(node) {
        const name = node.name;
        const startLine = doc.lineAt(node.from);
        const isActive = activeLines.has(startLine.number);

        // Headings ATX (# .. ####)
        if (name === 'ATXHeading1' || name === 'ATXHeading2' || name === 'ATXHeading3' || name === 'ATXHeading4') {
          const level = Number(name.slice(-1)) - 1;
          decos.push(headingLines[level].range(startLine.from));
          return;
        }
        if (name === 'HeaderMark') {
          // Oculta "# " quando a linha não está selecionada; revela quando ativa
          const afterSpace = doc.sliceString(node.to, node.to + 1) === ' ' ? node.to + 1 : node.to;
          decos.push((isActive ? syntaxMark : hiddenMark).range(node.from, afterSpace));
          return;
        }

        // Negrito / Itálico / Riscado / Código inline
        if (name === 'StrongEmphasis') {
          decos.push(boldMark.range(node.from, node.to));
          return;
        }
        if (name === 'Emphasis') {
          decos.push(italicMark.range(node.from, node.to));
          return;
        }
        if (name === 'Strikethrough') {
          decos.push(strikeMark.range(node.from, node.to));
          return;
        }
        if (name === 'InlineCode') {
          decos.push(inlineCodeMark.range(node.from, node.to));
          return;
        }
        if (name === 'EmphasisMark' || name === 'StrikethroughMark' || name === 'CodeMark') {
          // Só oculta marcas que não cruzam linha (fenced code ``` tratado abaixo)
          const sameLine = startLine.number === doc.lineAt(node.to).number;
          if (sameLine && node.to - node.from <= 3) {
            decos.push((isActive ? syntaxMark : hiddenMark).range(node.from, node.to));
          }
          return;
        }

        // Blocos de código (``` ... ```)
        if (name === 'FencedCode') {
          const endLine = doc.lineAt(node.to).number;
          for (let ln = startLine.number; ln <= endLine; ln++) {
            codeLines.add(ln);
            decos.push(codeBlockLine.range(doc.line(ln).from));
          }
          return;
        }

        // Citações (> )
        if (name === 'Blockquote') {
          const endLine = doc.lineAt(node.to).number;
          for (let ln = startLine.number; ln <= endLine; ln++) {
            decos.push(quoteLine.range(doc.line(ln).from));
          }
          return;
        }
        if (name === 'QuoteMark') {
          const afterSpace = doc.sliceString(node.to, node.to + 1) === ' ' ? node.to + 1 : node.to;
          decos.push((isActive ? syntaxMark : hiddenMark).range(node.from, afterSpace));
          return;
        }

        // Linha horizontal (---)
        if (name === 'HorizontalRule') {
          if (!isActive) {
            decos.push(Decoration.replace({ widget: new HrWidget() }).range(node.from, node.to));
          } else {
            decos.push(syntaxMark.range(node.from, node.to));
          }
          return;
        }

        // Listas & Task Lists (- [ ] Item / - [x] Item)
        if (name === 'ListMark') {
          const rawMark = doc.sliceString(node.from, node.to);
          const rest = doc.sliceString(node.to, Math.min(startLine.to, node.to + 6));
          const taskMatch = rest.match(/^ \[([ xX])\]/);
          if (taskMatch) {
            const checked = taskMatch[1].toLowerCase() === 'x';
            if (checked) decos.push(taskDoneLine.range(startLine.from));
            const boxFrom = node.to + 1;
            const boxTo = boxFrom + 3; // "[ ]" ou "[x]"
            const replaceEnd = doc.sliceString(boxTo, boxTo + 1) === ' ' ? boxTo + 1 : boxTo;
            if (!isActive) {
              decos.push(
                Decoration.replace({
                  widget: new CheckboxWidget(checked, boxFrom, boxTo),
                }).range(node.from, replaceEnd),
              );
            } else {
              decos.push(syntaxMark.range(node.from, replaceEnd));
            }
          } else if (rawMark === '-' || rawMark === '*' || rawMark === '+') {
            if (!isActive) {
              decos.push(Decoration.replace({ widget: new BulletWidget() }).range(node.from, node.to));
            } else {
              decos.push(syntaxMark.range(node.from, node.to));
            }
          }
        }
      },
    });

    // 2. LaTeX inline ($...$) e bloco em linha única ($$...$$) nas linhas inativas fora de código
    const firstLine = doc.lineAt(from).number;
    const lastLine = doc.lineAt(to).number;
    const mathRe = /\$\$([^$\n]+?)\$\$|\$([^$\n]+?)\$/g;
    for (let ln = firstLine; ln <= lastLine; ln++) {
      if (activeLines.has(ln) || codeLines.has(ln)) continue;
      const line = doc.line(ln);
      if (!line.text.includes('$')) continue;
      mathRe.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = mathRe.exec(line.text)) !== null) {
        const display = m[1] !== undefined;
        const expr = (m[1] ?? m[2] ?? '').trim();
        if (!expr) continue;
        const mFrom = line.from + m.index;
        const mTo = mFrom + m[0].length;
        decos.push(
          Decoration.replace({
            widget: new MathWidget(expr, display, mFrom),
          }).range(mFrom, mTo),
        );
      }
    }
  }

  return Decoration.set(decos, true);
}

const livePreviewPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = buildLiveDecorations(view);
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.selectionSet || update.viewportChanged) {
        this.decorations = buildLiveDecorations(update.view);
      }
    }
  },
  { decorations: (v) => v.decorations },
);

// Atalhos rápidos Ctrl+B / Ctrl+I envolvendo a seleção
function wrapSelection(marker: string) {
  return (view: EditorView) => {
    const sel = view.state.selection.main;
    const selected = view.state.sliceDoc(sel.from, sel.to);
    const insert = `${marker}${selected}${marker}`;
    view.dispatch({
      changes: { from: sel.from, to: sel.to, insert },
      selection: selected
        ? { anchor: sel.from + marker.length, head: sel.to + marker.length }
        : { anchor: sel.from + marker.length },
    });
    return true;
  };
}

export interface MountedMarkdownEditor {
  destroy: () => void;
  getMarkdown: () => string;
}

export function mountMarkdownEditor(
  host: HTMLElement,
  initialMarkdown: string,
  onSave: (markdown: string) => Promise<void>,
  statusEl?: HTMLElement | null,
  placeholderText = 'Comece a escrever… (# Título, - [ ] Tarefa, **negrito**, $E=mc^2$)',
): MountedMarkdownEditor {
  let lastSaved = initialMarkdown;
  let timer = 0;

  const flush = async (md: string) => {
    clearTimeout(timer);
    if (md === lastSaved) {
      if (statusEl) statusEl.textContent = 'Salvo';
      return;
    }
    if (statusEl) statusEl.textContent = 'Salvando…';
    try {
      await onSave(md);
      lastSaved = md;
      if (statusEl) statusEl.textContent = 'Salvo';
    } catch {
      if (statusEl) statusEl.textContent = 'Erro ao salvar';
    }
  };

  const view = new EditorView({
    parent: host,
    state: EditorState.create({
      doc: initialMarkdown,
      extensions: [
        history(),
        markdown({ base: markdownLanguage, extensions: [GFM] }),
        EditorView.lineWrapping,
        placeholder(placeholderText),
        livePreviewPlugin,
        keymap.of([
          { key: 'Mod-b', run: wrapSelection('**') },
          { key: 'Mod-i', run: wrapSelection('*') },
          indentWithTab,
          ...historyKeymap,
          ...defaultKeymap,
        ]),
        EditorView.updateListener.of((u) => {
          if (!u.docChanged) return;
          if (statusEl) statusEl.textContent = 'Editando…';
          clearTimeout(timer);
          const next = u.state.doc.toString();
          timer = window.setTimeout(() => {
            void flush(next);
          }, 650);
        }),
      ],
    }),
  });

  return {
    getMarkdown: () => view.state.doc.toString(),
    destroy: () => {
      clearTimeout(timer);
      const md = view.state.doc.toString();
      if (md !== lastSaved) void onSave(md);
      view.destroy();
    },
  };
}
