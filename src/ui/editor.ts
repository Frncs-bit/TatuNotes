// Editor Markdown Live Preview Pro (CodeMirror 6 — estilo Obsidian).
// - Linhas sem cursor: títulos, negrito, checklist, LaTeX, tabelas GFM e blocos de código interativos.
// - Blocos multi-linha (CodeBlockWidget e TableWidget) via StateField.
// - Menu rápido "/" (com scroll automático nas setas) e botão direito / tecla ContextMenu envolvendo texto.
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { syntaxTree } from '@codemirror/language';
import { EditorState, type Range, StateField } from '@codemirror/state';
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
import { esc } from './dom';
import { highlightCodeBlock, renderMarkdownInto, setSanitizedHTML } from './markdown';

// ---------- Widgets inline (linhas inativas) ----------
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

// ---------- Widget especial de Bloco de Código (StateField block replacement) ----------
class CodeBlockWidget extends WidgetType {
  constructor(
    readonly code: string,
    readonly lang: string,
    readonly from: number,
  ) {
    super();
  }

  eq(other: CodeBlockWidget) {
    return this.code === other.code && this.lang === other.lang && this.from === other.from;
  }

  toDOM(view: EditorView) {
    const { html, label, lang } = highlightCodeBlock(this.code, this.lang);
    const wrap = document.createElement('div');
    wrap.className = 'md-code-card cm-code-widget';

    const head = document.createElement('div');
    head.className = 'md-code-head';
    head.innerHTML = `
      <span class="md-code-lang">${esc(label)}</span>
      <div class="md-code-actions">
        <button type="button" class="md-code-btn" data-copy>Copiar</button>
        <button type="button" class="md-code-btn" data-edit>Editar</button>
      </div>`;

    const pre = document.createElement('pre');
    pre.className = 'md-code-pre';
    const codeEl = document.createElement('code');
    codeEl.className = `hljs language-${lang}`;
    setSanitizedHTML(codeEl, html);
    pre.append(codeEl);

    wrap.append(head, pre);

    const copyBtn = head.querySelector<HTMLButtonElement>('[data-copy]')!;
    copyBtn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      void navigator.clipboard?.writeText(this.code).then(() => {
        copyBtn.textContent = 'Copiado!';
        copyBtn.classList.add('is-copied');
        window.setTimeout(() => {
          copyBtn.textContent = 'Copiar';
          copyBtn.classList.remove('is-copied');
        }, 1600);
      });
    });

    const enterEdit = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const targetPos = Math.min(view.state.doc.length, this.from + 3);
      view.dispatch({ selection: { anchor: targetPos } });
      view.focus();
    };
    head.querySelector<HTMLButtonElement>('[data-edit]')!.addEventListener('mousedown', enterEdit);
    pre.addEventListener('mousedown', enterEdit);

    return wrap;
  }

  ignoreEvent() {
    return true;
  }
}

// ---------- Widget especial de Tabela GFM (StateField block replacement) ----------
class TableWidget extends WidgetType {
  constructor(
    readonly rawMarkdown: string,
    readonly from: number,
  ) {
    super();
  }

  eq(other: TableWidget) {
    return this.rawMarkdown === other.rawMarkdown && this.from === other.from;
  }

  toDOM(view: EditorView) {
    const wrap = document.createElement('div');
    wrap.className = 'md-table-wrap cm-table-widget';
    wrap.title = 'Clique para editar a tabela Markdown';
    renderMarkdownInto(wrap, this.rawMarkdown);
    wrap.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      view.dispatch({ selection: { anchor: Math.min(view.state.doc.length, this.from + 2) } });
      view.focus();
    });
    return wrap;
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

/** StateField para blocos multi-linha (Código Fenced + Tabelas GFM). */
function buildBlockWidgetDecorations(state: EditorState): DecorationSet {
  const doc = state.doc;
  const activeLines = activeLineNumbers(state);
  const decos: Range<Decoration>[] = [];

  syntaxTree(state).iterate({
    enter(node) {
      if (node.name === 'FencedCode') {
        const startLine = doc.lineAt(node.from);
        const endLine = doc.lineAt(node.to);
        const closeText = endLine.text.trim();
        const isClosed =
          endLine.number > startLine.number && (closeText.startsWith('```') || closeText.startsWith('~~~'));
        if (!isClosed) return false;

        for (let ln = startLine.number; ln <= endLine.number; ln++) {
          if (activeLines.has(ln)) return false;
        }

        const openLine = startLine.text.trim();
        const lang = openLine.replace(/^(`{3,}|~{3,})/, '').trim();
        const codeLines: string[] = [];
        for (let ln = startLine.number + 1; ln <= endLine.number - 1; ln++) {
          codeLines.push(doc.line(ln).text);
        }
        decos.push(
          Decoration.replace({
            widget: new CodeBlockWidget(codeLines.join('\n'), lang, node.from),
            block: true,
          }).range(startLine.from, endLine.to),
        );
        return false;
      }

      if (node.name === 'Table') {
        const startLine = doc.lineAt(node.from);
        const endLine = doc.lineAt(node.to);
        for (let ln = startLine.number; ln <= endLine.number; ln++) {
          if (activeLines.has(ln)) return false;
        }
        const raw = doc.sliceString(startLine.from, endLine.to);
        decos.push(
          Decoration.replace({
            widget: new TableWidget(raw, startLine.from),
            block: true,
          }).range(startLine.from, endLine.to),
        );
        return false;
      }
    },
  });

  return Decoration.set(decos, true);
}

const blockWidgetField = StateField.define<DecorationSet>({
  create(state) {
    return buildBlockWidgetDecorations(state);
  },
  update(decos, tr) {
    if (tr.docChanged || tr.selection) {
      return buildBlockWidgetDecorations(tr.state);
    }
    return decos;
  },
  provide: (f) => EditorView.decorations.from(f),
});

function buildLiveDecorations(view: EditorView): DecorationSet {
  const { state } = view;
  const doc = state.doc;
  const activeLines = activeLineNumbers(state);
  const decos: Range<Decoration>[] = [];
  const codeLines = new Set<number>();

  for (const { from, to } of view.visibleRanges) {
    syntaxTree(state).iterate({
      from,
      to,
      enter(node) {
        const name = node.name;
        const startLine = doc.lineAt(node.from);
        const isActive = activeLines.has(startLine.number);

        if (name === 'Table') {
          // Tabelas inativas são renderizadas pelo TableWidget; ativas exibem sintaxe crua
          return false;
        }

        if (name === 'ATXHeading1' || name === 'ATXHeading2' || name === 'ATXHeading3' || name === 'ATXHeading4') {
          const level = Number(name.slice(-1)) - 1;
          decos.push(headingLines[level].range(startLine.from));
          return;
        }
        if (name === 'HeaderMark') {
          const afterSpace = doc.sliceString(node.to, node.to + 1) === ' ' ? node.to + 1 : node.to;
          decos.push((isActive ? syntaxMark : hiddenMark).range(node.from, afterSpace));
          return;
        }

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
          const sameLine = startLine.number === doc.lineAt(node.to).number;
          if (sameLine && node.to - node.from <= 3) {
            decos.push((isActive ? syntaxMark : hiddenMark).range(node.from, node.to));
          }
          return;
        }

        if (name === 'FencedCode') {
          const endLine = doc.lineAt(node.to).number;
          for (let ln = startLine.number; ln <= endLine; ln++) {
            codeLines.add(ln);
            decos.push(codeBlockLine.range(doc.line(ln).from));
          }
          return;
        }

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

        if (name === 'HorizontalRule') {
          if (!isActive) {
            decos.push(Decoration.replace({ widget: new HrWidget() }).range(node.from, node.to));
          } else {
            decos.push(syntaxMark.range(node.from, node.to));
          }
          return;
        }

        if (name === 'ListMark') {
          const rawMark = doc.sliceString(node.from, node.to);
          const rest = doc.sliceString(node.to, Math.min(startLine.to, node.to + 6));
          const taskMatch = rest.match(/^ \[([ xX])\]/);
          if (taskMatch) {
            const checked = taskMatch[1].toLowerCase() === 'x';
            if (checked) decos.push(taskDoneLine.range(startLine.from));
            const boxFrom = node.to + 1;
            const boxTo = boxFrom + 3;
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

// ---------- Comandos & Atalhos do Editor ----------
function wrapSelection(before: string, after = before) {
  return (view: EditorView) => {
    const sel = view.state.selection.main;
    const selected = view.state.sliceDoc(sel.from, sel.to);
    const insert = `${before}${selected}${after}`;
    view.dispatch({
      changes: { from: sel.from, to: sel.to, insert },
      selection: selected
        ? { anchor: sel.from + before.length, head: sel.to + before.length }
        : { anchor: sel.from + before.length },
    });
    return true;
  };
}

function setHeadingLevel(level: number) {
  return (view: EditorView) => {
    const line = view.state.doc.lineAt(view.state.selection.main.head);
    const prefix = `${'#'.repeat(level)} `;
    const m = line.text.match(/^(#{1,6})\s+/);
    if (m) {
      const replacement = m[1].length === level ? '' : prefix;
      view.dispatch({ changes: { from: line.from, to: line.from + m[0].length, insert: replacement } });
    } else {
      view.dispatch({ changes: { from: line.from, to: line.from, insert: prefix } });
    }
    return true;
  };
}

function toggleChecklist(view: EditorView) {
  const line = view.state.doc.lineAt(view.state.selection.main.head);
  const m = line.text.match(/^(\s*)- \[[ xX]\] /);
  if (m) {
    view.dispatch({ changes: { from: line.from + m[1].length, to: line.from + m[0].length, insert: '' } });
  } else {
    const indent = line.text.match(/^\s*/)?.[0] ?? '';
    view.dispatch({ changes: { from: line.from + indent.length, to: line.from + indent.length, insert: '- [ ] ' } });
  }
  return true;
}

function insertCodeFence(lang = 'text') {
  return (view: EditorView) => {
    const sel = view.state.selection.main;
    const selected = view.state.sliceDoc(sel.from, sel.to);
    const body = selected || 'bloco de texto';
    const header = `\`\`\`${lang}\n`;
    const insert = `${header}${body}\n\`\`\``;
    const anchor = sel.from + header.length;
    const head = anchor + body.length;
    view.dispatch({
      changes: { from: sel.from, to: sel.to, insert },
      selection: selected ? { anchor: head } : { anchor, head },
    });
    return true;
  };
}

function insertLink(view: EditorView) {
  const sel = view.state.selection.main;
  const selected = view.state.sliceDoc(sel.from, sel.to) || 'texto';
  const insert = `[${selected}](https://)`;
  view.dispatch({
    changes: { from: sel.from, to: sel.to, insert },
    selection: { anchor: sel.from + selected.length + 3, head: sel.from + insert.length - 1 },
  });
  return true;
}

function smartListEnter(view: EditorView): boolean {
  const sel = view.state.selection.main;
  if (!sel.empty) return false;
  const line = view.state.doc.lineAt(sel.head);
  if (sel.head < line.to) return false;

  const taskM = line.text.match(/^(\s*- )\[[ xX]\] (.*)$/);
  if (taskM) {
    if (!taskM[2].trim()) {
      view.dispatch({ changes: { from: line.from, to: line.to, insert: '' } });
      return true;
    }
    const next = `\n${taskM[1]}[ ] `;
    view.dispatch({ changes: { from: sel.head, insert: next }, selection: { anchor: sel.head + next.length } });
    return true;
  }

  const bulletM = line.text.match(/^(\s*[-*+] )(.*)$/);
  if (bulletM) {
    if (!bulletM[2].trim()) {
      view.dispatch({ changes: { from: line.from, to: line.to, insert: '' } });
      return true;
    }
    const next = `\n${bulletM[1]}`;
    view.dispatch({ changes: { from: sel.head, insert: next }, selection: { anchor: sel.head + next.length } });
    return true;
  }
  return false;
}

/** Seleciona o bloco de texto contíguo (parágrafo) ao redor do cursor quando acionado pela tecla ContextMenu. */
function selectSurroundingBlock(view: EditorView): { from: number; to: number } {
  const doc = view.state.doc;
  const cur = doc.lineAt(view.state.selection.main.head);
  if (!cur.text.trim()) return { from: cur.from, to: cur.to };

  let startLn = cur.number;
  while (startLn > 1 && doc.line(startLn - 1).text.trim().length > 0) {
    startLn--;
  }
  let endLn = cur.number;
  while (endLn < doc.lines && doc.line(endLn + 1).text.trim().length > 0) {
    endLn++;
  }
  const from = doc.line(startLn).from;
  const to = doc.line(endLn).to;
  view.dispatch({ selection: { anchor: from, head: to } });
  return { from, to };
}

// ---------- Menu Rápido de Blocos ("/" e Botão Direito / ContextMenu) ----------
interface BlockMenuItem {
  label: string;
  hint: string;
  apply: (selected: string) => { text: string; selStart: number; selEnd: number };
}

const prefixLines = (prefix: string, selected: string, fallback = '') => {
  const content = selected || fallback;
  if (!content) return { text: prefix, selStart: prefix.length, selEnd: prefix.length };
  const text = content
    .split('\n')
    .map((ln) => `${prefix}${ln}`)
    .join('\n');
  return { text, selStart: text.length, selEnd: text.length };
};

const BLOCK_MENU_ITEMS: BlockMenuItem[] = [
  {
    label: 'Código',
    hint: '```text',
    apply: (selected) => {
      const body = selected || 'bloco de texto';
      const header = '```text\n';
      const text = `${header}${body}\n\`\`\``;
      return selected
        ? { text, selStart: header.length + body.length, selEnd: header.length + body.length }
        : { text, selStart: header.length, selEnd: header.length + body.length };
    },
  },
  {
    label: 'Título 1',
    hint: '# Título',
    apply: (sel) => prefixLines('# ', sel),
  },
  {
    label: 'Título 2',
    hint: '## Seção',
    apply: (sel) => prefixLines('## ', sel),
  },
  {
    label: 'Título 3',
    hint: '### Subseção',
    apply: (sel) => prefixLines('### ', sel),
  },
  {
    label: 'Negrito',
    hint: '**texto**',
    apply: (sel) => {
      const body = sel || 'texto';
      const text = `**${body}**`;
      return sel ? { text, selStart: text.length, selEnd: text.length } : { text, selStart: 2, selEnd: 2 + body.length };
    },
  },
  {
    label: 'Itálico',
    hint: '*texto*',
    apply: (sel) => {
      const body = sel || 'texto';
      const text = `*${body}*`;
      return sel ? { text, selStart: text.length, selEnd: text.length } : { text, selStart: 1, selEnd: 1 + body.length };
    },
  },
  {
    label: 'Código inline',
    hint: '`código`',
    apply: (sel) => {
      const body = sel || 'código';
      const text = `\`${body}\``;
      return sel ? { text, selStart: text.length, selEnd: text.length } : { text, selStart: 1, selEnd: 1 + body.length };
    },
  },
  {
    label: 'Lista de tarefas',
    hint: '- [ ] Tarefa',
    apply: (sel) => prefixLines('- [ ] ', sel),
  },
  {
    label: 'Citação',
    hint: '> Destaque',
    apply: (sel) => prefixLines('> ', sel),
  },
  {
    label: 'Fórmula LaTeX',
    hint: '$$ ... $$',
    apply: (sel) => {
      const body = sel || 'E = mc^2';
      const text = `$$\n${body}\n$$`;
      return sel ? { text, selStart: text.length, selEnd: text.length } : { text, selStart: 3, selEnd: 3 + body.length };
    },
  },
  {
    label: 'Tabela',
    hint: '| Col 1 | Col 2 |',
    apply: (sel) => {
      const firstCell = sel ? sel.replace(/\n+/g, ' ').trim() : 'Coluna 1';
      const text = `| ${firstCell} | Coluna 2 |\n| --- | --- |\n| valor | valor |`;
      return { text, selStart: text.length, selEnd: text.length };
    },
  },
  {
    label: 'Divisor',
    hint: '---',
    apply: (sel) => {
      const text = sel ? `${sel}\n\n---\n` : '---\n';
      return { text, selStart: text.length, selEnd: text.length };
    },
  },
];

export const EDITOR_SHORTCUTS: { keys: string; label: string }[] = [
  { keys: 'Ctrl + B', label: 'Negrito' },
  { keys: 'Ctrl + I', label: 'Itálico' },
  { keys: 'Ctrl + E', label: 'Código inline' },
  { keys: 'Ctrl + Shift + C', label: 'Bloco de código' },
  { keys: 'Ctrl + Shift + X', label: 'Tachado' },
  { keys: 'Ctrl + Shift + L', label: 'Lista de tarefas' },
  { keys: 'Ctrl + Shift + M', label: 'Fórmula LaTeX ($...$)' },
  { keys: 'Ctrl + K', label: 'Inserir link' },
  { keys: 'Ctrl + 1 / 2 / 3 / 4', label: 'Títulos H1–H4' },
  { keys: 'Ctrl + S', label: 'Salvar agora' },
  { keys: '/', label: 'Menu rápido de blocos' },
  { keys: 'Botão direito / Tecla Menu', label: 'Envolver bloco selecionado (Shift + dir. = menu nativo)' },
];

export interface MountedMarkdownEditor {
  destroy: () => void;
  getMarkdown: () => string;
}

export function mountMarkdownEditor(
  host: HTMLElement,
  initialMarkdown: string,
  onSave: (markdown: string) => Promise<void>,
  statusEl?: HTMLElement | null,
  placeholderText = 'Comece a escrever… (digite "/" ou use o botão direito para blocos)',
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

  // Menu flutuante unificado (modo 'slash' ou modo 'context')
  let menuEl: HTMLDivElement | null = null;
  let menuMode: 'slash' | 'context' = 'slash';
  let replaceRange: { from: number; to: number } | null = null;
  let menuFiltered: BlockMenuItem[] = [];
  let menuIndex = 0;

  const closeMenu = () => {
    menuEl?.remove();
    menuEl = null;
    replaceRange = null;
    menuFiltered = [];
  };

  const applyMenuItem = (view: EditorView, item: BlockMenuItem) => {
    const range = replaceRange ?? view.state.selection.main;
    const selected = menuMode === 'context' ? view.state.sliceDoc(range.from, range.to) : '';
    const { text, selStart, selEnd } = item.apply(selected);
    view.dispatch({
      changes: { from: range.from, to: range.to, insert: text },
      selection: { anchor: range.from + selStart, head: range.from + selEnd },
    });
    closeMenu();
    view.focus();
  };

  const renderMenuAt = (view: EditorView, leftPx: number, topPx: number) => {
    if (!menuFiltered.length) return closeMenu();
    menuIndex = Math.max(0, Math.min(menuIndex, menuFiltered.length - 1));

    if (!menuEl) {
      menuEl = document.createElement('div');
      menuEl.className = 'cm-slash-menu';
      menuEl.setAttribute('role', 'listbox');
      document.body.append(menuEl);
    }

    menuEl.innerHTML = menuFiltered
      .map(
        (it, i) => `
        <button type="button" class="cm-slash-item${i === menuIndex ? ' is-active' : ''}" data-sidx="${i}" role="option" aria-selected="${i === menuIndex}">
          <span>${esc(it.label)}</span>
          <code>${esc(it.hint)}</code>
        </button>`,
      )
      .join('');

    const top = Math.min(window.innerHeight - 290, Math.max(12, topPx));
    const left = Math.min(window.innerWidth - 264, Math.max(12, leftPx));
    menuEl.style.top = `${top}px`;
    menuEl.style.left = `${left}px`;

    // Faz scroll automático mantendo o item ativo sempre visível ao navegar pelas setas
    menuEl.querySelector<HTMLElement>('.cm-slash-item.is-active')?.scrollIntoView({ block: 'nearest' });

    menuEl.querySelectorAll<HTMLButtonElement>('[data-sidx]').forEach((btn) =>
      btn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const item = menuFiltered[Number(btn.dataset.sidx)];
        if (item) applyMenuItem(view, item);
      }),
    );
  };

  const updateActiveItemVisual = () => {
    if (!menuEl) return;
    menuEl.querySelectorAll<HTMLButtonElement>('[data-sidx]').forEach((btn, i) => {
      const active = i === menuIndex;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
      if (active) btn.scrollIntoView({ block: 'nearest' });
    });
  };

  const updateSlashMenu = (view: EditorView) => {
    if (menuEl && menuMode === 'context') return;
    const sel = view.state.selection.main;
    if (!sel.empty) return closeMenu();
    const line = view.state.doc.lineAt(sel.head);
    const before = line.text.slice(0, sel.head - line.from);
    const m = before.match(/(?:^|\s)\/([a-zA-Z0-9áéíóúãõç]*)$/);
    if (!m) return closeMenu();

    const query = m[1].toLowerCase();
    menuMode = 'slash';
    menuFiltered = BLOCK_MENU_ITEMS.filter(
      (it) => it.label.toLowerCase().includes(query) || it.hint.toLowerCase().includes(query),
    );
    if (!menuFiltered.length) return closeMenu();

    replaceRange = { from: sel.head - m[1].length - 1, to: sel.head };
    const coords = view.coordsAtPos(sel.head);
    if (!coords) return closeMenu();
    renderMenuAt(view, coords.left, coords.bottom + 6);
  };

  const openContextBlockMenu = (view: EditorView, coords: { x: number; y: number }, fromKeyboard: boolean) => {
    let sel = view.state.selection.main;
    if (fromKeyboard && sel.empty) {
      const blk = selectSurroundingBlock(view);
      sel = view.state.selection.main;
      replaceRange = blk;
    } else {
      replaceRange = { from: sel.from, to: sel.to };
    }
    menuMode = 'context';
    menuFiltered = [...BLOCK_MENU_ITEMS];
    menuIndex = 0;
    renderMenuAt(view, coords.x, coords.y);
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
        blockWidgetField,
        livePreviewPlugin,
        EditorView.domEventHandlers({
          contextmenu(e, v) {
            // Shift + botão direito preserva o menu nativo do navegador (Copiar/Colar/Ortografia)
            if (e.shiftKey) return false;
            e.preventDefault();
            const isKeyboard = (e.clientX === 0 && e.clientY === 0) || e.button === -1;
            const caretCoords = v.coordsAtPos(v.state.selection.main.head);
            const pos = isKeyboard
              ? { x: caretCoords?.left ?? 40, y: (caretCoords?.bottom ?? 80) + 6 }
              : { x: e.clientX, y: e.clientY };
            openContextBlockMenu(v, pos, isKeyboard);
            return true;
          },
          keydown(e, v) {
            if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
              e.preventDefault();
              const caretCoords = v.coordsAtPos(v.state.selection.main.head);
              openContextBlockMenu(
                v,
                { x: caretCoords?.left ?? 40, y: (caretCoords?.bottom ?? 80) + 6 },
                true,
              );
              return true;
            }
            return false;
          },
        }),
        keymap.of([
          {
            key: 'ArrowDown',
            run: () => {
              if (!menuEl || !menuFiltered.length) return false;
              menuIndex = (menuIndex + 1) % menuFiltered.length;
              updateActiveItemVisual();
              return true;
            },
          },
          {
            key: 'ArrowUp',
            run: () => {
              if (!menuEl || !menuFiltered.length) return false;
              menuIndex = (menuIndex - 1 + menuFiltered.length) % menuFiltered.length;
              updateActiveItemVisual();
              return true;
            },
          },
          {
            key: 'Enter',
            run: (v) => {
              if (menuEl && menuFiltered[menuIndex]) {
                applyMenuItem(v, menuFiltered[menuIndex]);
                return true;
              }
              return smartListEnter(v);
            },
          },
          {
            key: 'Escape',
            run: () => {
              if (!menuEl) return false;
              closeMenu();
              return true;
            },
          },
          { key: 'Mod-b', run: wrapSelection('**') },
          { key: 'Mod-i', run: wrapSelection('*') },
          { key: 'Mod-Shift-x', run: wrapSelection('~~') },
          { key: 'Mod-e', run: wrapSelection('`') },
          { key: 'Mod-Shift-c', run: insertCodeFence('text') },
          { key: 'Mod-Shift-l', run: toggleChecklist },
          { key: 'Mod-Shift-m', run: wrapSelection('$') },
          { key: 'Mod-k', run: insertLink },
          { key: 'Mod-1', run: setHeadingLevel(1) },
          { key: 'Mod-2', run: setHeadingLevel(2) },
          { key: 'Mod-3', run: setHeadingLevel(3) },
          { key: 'Mod-4', run: setHeadingLevel(4) },
          {
            key: 'Mod-s',
            run: (v) => {
              void flush(v.state.doc.toString());
              return true;
            },
          },
          indentWithTab,
          ...historyKeymap,
          ...defaultKeymap,
        ]),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) {
            if (menuEl && menuMode === 'context') closeMenu();
            updateSlashMenu(u.view);
            if (statusEl) statusEl.textContent = 'Editando…';
            clearTimeout(timer);
            const next = u.state.doc.toString();
            timer = window.setTimeout(() => {
              void flush(next);
            }, 650);
          } else if (u.selectionSet) {
            if (menuEl && menuMode === 'context') closeMenu();
            else updateSlashMenu(u.view);
          }
        }),
      ],
    }),
  });

  const onDocMouseDown = (e: MouseEvent) => {
    if (menuEl && !menuEl.contains(e.target as Node)) closeMenu();
  };
  document.addEventListener('mousedown', onDocMouseDown);

  return {
    getMarkdown: () => view.state.doc.toString(),
    destroy: () => {
      document.removeEventListener('mousedown', onDocMouseDown);
      closeMenu();
      clearTimeout(timer);
      const md = view.state.doc.toString();
      if (md !== lastSaved) void onSave(md);
      view.destroy();
    },
  };
}
