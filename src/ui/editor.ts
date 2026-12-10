// Editor Markdown Live Preview Pro (CodeMirror 6 — estilo Obsidian).
// - Linhas sem cursor: renderizadas limpas (títulos, negrito, checklist, LaTeX, blocos de código interativos).
// - Blocos de código ```lang: widget especial via StateField com syntax highlight, numeração de linhas,
//   badge da linguagem e botão Copiar (clique para editar o bloco cru).
// - Atalhos completos (Ctrl+B/I/E/K, Ctrl+Shift+C/X/L/M, Ctrl+1..4, Ctrl+S) + menu de comandos `/`.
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
import { highlightCodeBlock, setSanitizedHTML } from './markdown';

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

/** StateField para blocos de código multi-linha (CM6 exige StateField para block decorations). */
function buildCodeBlockDecorations(state: EditorState): DecorationSet {
  const doc = state.doc;
  const activeLines = activeLineNumbers(state);
  const decos: Range<Decoration>[] = [];

  syntaxTree(state).iterate({
    enter(node) {
      if (node.name !== 'FencedCode') return;
      const startLine = doc.lineAt(node.from);
      const endLine = doc.lineAt(node.to);
      // Só renderiza widget se o bloco estiver fechado com ```/~~~ e o cursor não estiver dentro dele
      const closeText = endLine.text.trim();
      const isClosed = endLine.number > startLine.number && (closeText.startsWith('```') || closeText.startsWith('~~~'));
      if (!isClosed) return false;

      for (let ln = startLine.number; ln <= endLine.number; ln++) {
        if (activeLines.has(ln)) return false;
      }

      const openLine = startLine.text.trim();
      const lang = openLine.replace(/^(`{3,}|~{3,})/, '').trim();
      const innerStart = startLine.number + 1;
      const innerEnd = endLine.number - 1;
      const codeLines: string[] = [];
      for (let ln = innerStart; ln <= innerEnd; ln++) {
        codeLines.push(doc.line(ln).text);
      }
      decos.push(
        Decoration.replace({
          widget: new CodeBlockWidget(codeLines.join('\n'), lang, node.from),
          block: true,
        }).range(startLine.from, endLine.to),
      );
      return false;
    },
  });

  return Decoration.set(decos, true);
}

const codeBlockField = StateField.define<DecorationSet>({
  create(state) {
    return buildCodeBlockDecorations(state);
  },
  update(decos, tr) {
    if (tr.docChanged || tr.selection) {
      return buildCodeBlockDecorations(tr.state);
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

function insertCodeFence(lang = 'python') {
  return (view: EditorView) => {
    const sel = view.state.selection.main;
    const selected = view.state.sliceDoc(sel.from, sel.to);
    const header = `\`\`\`${lang}\n`;
    const insert = `${header}${selected}\n\`\`\``;
    const cursorPos = sel.from + header.length + selected.length;
    view.dispatch({
      changes: { from: sel.from, to: sel.to, insert },
      selection: { anchor: cursorPos },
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

// ---------- Menu de Comandos "/" (Slash Commands) ----------
interface SlashItem {
  label: string;
  hint: string;
  insert: string;
  cursorOffset?: number;
}

const SLASH_ITEMS: SlashItem[] = [
  { label: 'Título 1', hint: '# Título', insert: '# ' },
  { label: 'Título 2', hint: '## Seção', insert: '## ' },
  { label: 'Título 3', hint: '### Subseção', insert: '### ' },
  { label: 'Lista de tarefas', hint: '- [ ] Tarefa', insert: '- [ ] ' },
  { label: 'Bloco Python', hint: '```python', insert: '```python\n\n```', cursorOffset: 10 },
  { label: 'Bloco C / C++', hint: '```cpp', insert: '```cpp\n\n```', cursorOffset: 7 },
  { label: 'Bloco SQL', hint: '```sql', insert: '```sql\n\n```', cursorOffset: 7 },
  { label: 'Bloco JavaScript', hint: '```js', insert: '```js\n\n```', cursorOffset: 6 },
  { label: 'Fórmula LaTeX', hint: '$$ ... $$', insert: '$$\n\n$$', cursorOffset: 3 },
  { label: 'Citação', hint: '> Destaque', insert: '> ' },
  { label: 'Tabela', hint: '| Col 1 | Col 2 |', insert: '| Coluna 1 | Coluna 2 |\n| --- | --- |\n|  |  |', cursorOffset: 42 },
  { label: 'Divisor', hint: '---', insert: '---\n' },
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
  placeholderText = 'Comece a escrever… (digite "/" para blocos, Ctrl+Shift+C código, $E=mc^2$)',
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

  // Menu flutuante "/"
  let slashMenu: HTMLDivElement | null = null;
  let slashStart = -1;
  let slashFiltered: SlashItem[] = [];
  let slashIndex = 0;

  const closeSlashMenu = () => {
    slashMenu?.remove();
    slashMenu = null;
    slashStart = -1;
    slashFiltered = [];
  };

  const applySlashItem = (view: EditorView, item: SlashItem) => {
    if (slashStart < 0) return;
    const head = view.state.selection.main.head;
    const from = slashStart;
    const cursorPos = from + (item.cursorOffset ?? item.insert.length);
    view.dispatch({
      changes: { from, to: head, insert: item.insert },
      selection: { anchor: cursorPos },
    });
    closeSlashMenu();
    view.focus();
  };

  const updateSlashMenu = (view: EditorView) => {
    const sel = view.state.selection.main;
    if (!sel.empty) return closeSlashMenu();
    const line = view.state.doc.lineAt(sel.head);
    const before = line.text.slice(0, sel.head - line.from);
    const m = before.match(/(?:^|\s)\/([a-zA-Z0-9áéíóúãõç]*)$/);
    if (!m) return closeSlashMenu();

    const query = m[1].toLowerCase();
    slashFiltered = SLASH_ITEMS.filter(
      (it) => it.label.toLowerCase().includes(query) || it.hint.toLowerCase().includes(query),
    );
    if (!slashFiltered.length) return closeSlashMenu();

    slashStart = sel.head - m[1].length - 1;
    slashIndex = Math.min(slashIndex, slashFiltered.length - 1);

    const coords = view.coordsAtPos(sel.head);
    if (!coords) return closeSlashMenu();

    if (!slashMenu) {
      slashMenu = document.createElement('div');
      slashMenu.className = 'cm-slash-menu';
      slashMenu.setAttribute('role', 'listbox');
      document.body.append(slashMenu);
    }

    slashMenu.innerHTML = slashFiltered
      .map(
        (it, i) => `
        <button type="button" class="cm-slash-item${i === slashIndex ? ' is-active' : ''}" data-sidx="${i}" role="option" aria-selected="${i === slashIndex}">
          <span>${esc(it.label)}</span>
          <code>${esc(it.hint)}</code>
        </button>`,
      )
      .join('');

    const top = Math.min(window.innerHeight - 240, coords.bottom + 6);
    const left = Math.min(window.innerWidth - 260, Math.max(12, coords.left));
    slashMenu.style.top = `${Math.max(12, top)}px`;
    slashMenu.style.left = `${left}px`;

    slashMenu.querySelectorAll<HTMLButtonElement>('[data-sidx]').forEach((btn) =>
      btn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const item = slashFiltered[Number(btn.dataset.sidx)];
        if (item) applySlashItem(view, item);
      }),
    );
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
        codeBlockField,
        livePreviewPlugin,
        keymap.of([
          {
            key: 'ArrowDown',
            run: (v) => {
              if (!slashMenu || !slashFiltered.length) return false;
              slashIndex = (slashIndex + 1) % slashFiltered.length;
              updateSlashMenu(v);
              return true;
            },
          },
          {
            key: 'ArrowUp',
            run: (v) => {
              if (!slashMenu || !slashFiltered.length) return false;
              slashIndex = (slashIndex - 1 + slashFiltered.length) % slashFiltered.length;
              updateSlashMenu(v);
              return true;
            },
          },
          {
            key: 'Enter',
            run: (v) => {
              if (slashMenu && slashFiltered[slashIndex]) {
                applySlashItem(v, slashFiltered[slashIndex]);
                return true;
              }
              return smartListEnter(v);
            },
          },
          {
            key: 'Escape',
            run: () => {
              if (!slashMenu) return false;
              closeSlashMenu();
              return true;
            },
          },
          { key: 'Mod-b', run: wrapSelection('**') },
          { key: 'Mod-i', run: wrapSelection('*') },
          { key: 'Mod-Shift-x', run: wrapSelection('~~') },
          { key: 'Mod-e', run: wrapSelection('`') },
          { key: 'Mod-Shift-c', run: insertCodeFence('python') },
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
          if (u.docChanged || u.selectionSet) {
            updateSlashMenu(u.view);
          }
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

  const onDocMouseDown = (e: MouseEvent) => {
    if (slashMenu && !slashMenu.contains(e.target as Node)) closeSlashMenu();
  };
  document.addEventListener('mousedown', onDocMouseDown);

  return {
    getMarkdown: () => view.state.doc.toString(),
    destroy: () => {
      document.removeEventListener('mousedown', onDocMouseDown);
      closeSlashMenu();
      clearTimeout(timer);
      const md = view.state.doc.toString();
      if (md !== lastSaved) void onSave(md);
      view.destroy();
    },
  };
}
