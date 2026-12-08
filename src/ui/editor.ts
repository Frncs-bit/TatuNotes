// Editor Live WYSIWYG Markdown (TipTap + tiptap-markdown + KaTeX).
// Sem modo "md seco": digitar #, -, - [ ], **, ` ou $formula$ já renderiza ao vivo.
import { Editor, InputRule, mergeAttributes, Node } from '@tiptap/core';
import Placeholder from '@tiptap/extension-placeholder';
import TaskItem from '@tiptap/extension-task-item';
import TaskList from '@tiptap/extension-task-list';
import StarterKit from '@tiptap/starter-kit';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { Markdown } from 'tiptap-markdown';
import { promptText } from './dialogs';

const MathInline = Node.create({
  name: 'mathInline',
  group: 'inline',
  inline: true,
  atom: true,

  addAttributes() {
    return {
      latex: { default: '' },
      display: { default: false },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'span[data-math]',
        getAttrs: (el) => {
          const h = el as HTMLElement;
          return {
            latex: h.getAttribute('data-math') ?? '',
            display: h.getAttribute('data-display') === '1',
          };
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        class: 'math-node',
        'data-math': HTMLAttributes.latex,
        'data-display': HTMLAttributes.display ? '1' : '0',
      }),
      HTMLAttributes.latex,
    ];
  },

  addNodeView() {
    return ({ node, editor, getPos }) => {
      const dom = document.createElement('span');
      const isDisplay = !!node.attrs.display;
      dom.className = `math-node${isDisplay ? ' is-display' : ''}`;
      dom.contentEditable = 'false';
      dom.title = 'Clique para editar a fórmula LaTeX';

      const render = (latex: string) => {
        try {
          dom.innerHTML = katex.renderToString(latex || '?', {
            displayMode: isDisplay,
            throwOnError: false,
          });
        } catch {
          dom.textContent = latex;
        }
      };
      render(String(node.attrs.latex ?? ''));

      dom.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const current = String(node.attrs.latex ?? '');
        const edited = await promptText('Editar fórmula LaTeX', 'Expressão LaTeX', current, 'Aplicar', 'E = mc^2');
        if (edited === null) return;
        const pos = typeof getPos === 'function' ? getPos() : undefined;
        if (typeof pos === 'number') {
          editor
            .chain()
            .focus()
            .command(({ tr }) => {
              tr.setNodeMarkup(pos, undefined, { ...node.attrs, latex: edited });
              return true;
            })
            .run();
        }
      });

      return { dom };
    };
  },

  addInputRules() {
    return [
      // $$...$$ -> fórmula em bloco
      new InputRule({
        find: /\$\$([^$]+)\$\$$/,
        handler: ({ state, range, match }) => {
          const latex = match[1].trim();
          if (!latex) return;
          state.tr.replaceWith(range.from, range.to, this.type.create({ latex, display: true }));
        },
      }),
      // $...$ -> fórmula inline
      new InputRule({
        find: /(?:^|[^$])\$([^$\n]+)\$$/,
        handler: ({ state, range, match }) => {
          const latex = match[1].trim();
          if (!latex) return;
          const leading = match[0].startsWith('$') ? 0 : 1;
          state.tr.replaceWith(range.from + leading, range.to, this.type.create({ latex, display: false }));
        },
      }),
    ];
  },

  addStorage() {
    return {
      markdown: {
        serialize(state: { write: (s: string) => void }, node: { attrs: { latex: string; display: boolean } }) {
          if (node.attrs.display) {
            state.write(`$$${node.attrs.latex}$$`);
          } else {
            state.write(`$${node.attrs.latex}$`);
          }
        },
        parse: {
          updateDOM(el: HTMLElement) {
            // Converte $$...$$ e $...$ vindos do arquivo .md em <span data-math="...">
            const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
            const nodes: Text[] = [];
            while (walker.nextNode()) {
              const t = walker.currentNode as Text;
              if (t.parentElement?.closest('code, pre')) continue;
              if (t.nodeValue?.includes('$')) nodes.push(t);
            }
            for (const textNode of nodes) {
              const raw = textNode.nodeValue ?? '';
              const parts = raw.split(/(\$\$[\s\S]+?\$\$|\$[^\n$]+?\$)/g);
              if (parts.length <= 1) continue;
              const frag = document.createDocumentFragment();
              for (const part of parts) {
                if (!part) continue;
                if (part.startsWith('$$') && part.endsWith('$$') && part.length > 4) {
                  const span = document.createElement('span');
                  span.setAttribute('data-math', part.slice(2, -2).trim());
                  span.setAttribute('data-display', '1');
                  frag.append(span);
                } else if (part.startsWith('$') && part.endsWith('$') && part.length > 2) {
                  const span = document.createElement('span');
                  span.setAttribute('data-math', part.slice(1, -1).trim());
                  span.setAttribute('data-display', '0');
                  frag.append(span);
                } else {
                  frag.append(document.createTextNode(part));
                }
              }
              textNode.replaceWith(frag);
            }
          },
        },
      },
    };
  },
});

export interface MountedMarkdownEditor {
  destroy: () => void;
  getMarkdown: () => string;
}

export function mountMarkdownEditor(
  host: HTMLElement,
  initialMarkdown: string,
  onSave: (markdown: string) => Promise<void>,
  statusEl?: HTMLElement | null,
): MountedMarkdownEditor {
  let lastSaved = initialMarkdown;
  let timer = 0;

  const editor = new Editor({
    element: host,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4] },
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({
        placeholder: 'Comece a escrever… (use #, -, [ ] para tarefas, **negrito** ou $fórmula$)',
      }),
      MathInline,
      Markdown.configure({
        html: false,
        tightLists: true,
        bulletListMarker: '-',
        breaks: true,
        transformPastedText: true,
        transformCopiedText: true,
      }),
    ],
    content: initialMarkdown,
    editorProps: {
      attributes: {
        class: 'md-live',
        spellcheck: 'true',
      },
    },
    onUpdate: () => {
      if (statusEl) statusEl.textContent = 'Editando…';
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        void flush();
      }, 650);
    },
  });

  const getMarkdown = (): string => {
    const storage = editor.storage as unknown as { markdown?: { getMarkdown: () => string } };
    return storage.markdown?.getMarkdown() ?? editor.getText();
  };

  const flush = async () => {
    clearTimeout(timer);
    const md = getMarkdown();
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

  return {
    getMarkdown,
    destroy: () => {
      clearTimeout(timer);
      const md = getMarkdown();
      if (md !== lastSaved) void onSave(md);
      editor.destroy();
    },
  };
}
