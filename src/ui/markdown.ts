// Renderização segura de Markdown + KaTeX e syntax highlight offline:
// Python, C, C++, Java, JavaScript, SQL, JSON e LaTeX.
import DOMPurify from 'dompurify';
import hljs from 'highlight.js/lib/core';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import latex from 'highlight.js/lib/languages/latex';
import python from 'highlight.js/lib/languages/python';
import sql from 'highlight.js/lib/languages/sql';
import katex from 'katex';
import { Marked } from 'marked';
import { esc } from './dom';

hljs.registerLanguage('python', python);
hljs.registerLanguage('py', python);
hljs.registerLanguage('c', c);
hljs.registerLanguage('h', c);
hljs.registerLanguage('cpp', cpp);
hljs.registerLanguage('cc', cpp);
hljs.registerLanguage('cxx', cpp);
hljs.registerLanguage('hpp', cpp);
hljs.registerLanguage('java', java);
hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('js', javascript);
hljs.registerLanguage('mjs', javascript);
hljs.registerLanguage('cjs', javascript);
hljs.registerLanguage('ts', javascript);
hljs.registerLanguage('sql', sql);
hljs.registerLanguage('json', json);
hljs.registerLanguage('latex', latex);
hljs.registerLanguage('tex', latex);
hljs.registerLanguage('bib', latex);

const EXT_TO_LANG: Record<string, { id: string; label: string }> = {
  py: { id: 'python', label: 'Python' },
  c: { id: 'c', label: 'C' },
  h: { id: 'c', label: 'C' },
  cpp: { id: 'cpp', label: 'C++' },
  cc: { id: 'cpp', label: 'C++' },
  cxx: { id: 'cpp', label: 'C++' },
  hpp: { id: 'cpp', label: 'C++' },
  hh: { id: 'cpp', label: 'C++' },
  java: { id: 'java', label: 'Java' },
  js: { id: 'javascript', label: 'JavaScript' },
  mjs: { id: 'javascript', label: 'JavaScript' },
  cjs: { id: 'javascript', label: 'JavaScript' },
  ts: { id: 'javascript', label: 'TypeScript' },
  sql: { id: 'sql', label: 'SQL' },
  json: { id: 'json', label: 'JSON' },
  tex: { id: 'latex', label: 'LaTeX' },
  latex: { id: 'latex', label: 'LaTeX' },
  bib: { id: 'latex', label: 'LaTeX' },
  txt: { id: '', label: 'Texto' },
};

export function codeLanguageLabel(relPathOrName = '', mime = ''): string {
  const ext = relPathOrName.split('.').pop()?.toLowerCase() ?? '';
  if (EXT_TO_LANG[ext]) return EXT_TO_LANG[ext].label;
  if (mime === 'application/json') return 'JSON';
  if (mime === 'application/x-tex') return 'LaTeX';
  if (mime === 'text/x-python') return 'Python';
  if (mime === 'text/x-c') return 'C';
  if (mime === 'text/x-c++') return 'C++';
  if (mime === 'text/x-java') return 'Java';
  if (mime === 'text/javascript') return 'JavaScript';
  if (mime === 'application/sql') return 'SQL';
  return 'Texto';
}

export function highlightCodeBlock(code: string, langHint = ''): { html: string; label: string; lang: string } {
  const clean = langHint.trim().toLowerCase();
  const mapped = EXT_TO_LANG[clean];
  const langId = mapped?.id || (clean && hljs.getLanguage(clean) ? clean : '');
  const label = mapped?.label || (langId ? langId.toUpperCase() : 'Código');
  const highlighted =
    langId && hljs.getLanguage(langId)
      ? hljs.highlight(code, { language: langId }).value
      : esc(code);
  const lines = highlighted.split(/\r?\n/);
  const html = lines
    .map((ln) => `<span class="md-code-line">${ln || '&nbsp;'}</span>`)
    .join('');
  return { html, label, lang: langId || 'text' };
}

const marked = new Marked({
  gfm: true,
  breaks: true,
  renderer: {
    code({ text, lang }) {
      const { html, label, lang: langId } = highlightCodeBlock(text, lang ?? '');
      return `<div class="md-code-card"><div class="md-code-head"><span class="md-code-lang">${esc(label)}</span></div><pre class="md-code-pre"><code class="hljs language-${esc(langId)}">${html}</code></pre></div>`;
    },
  },
});

function renderKatexInHtml(html: string): string {
  // Substitui $$...$$ (bloco) e $...$ (inline) fora de tags HTML simples.
  const withBlock = html.replace(/\$\$([\s\S]+?)\$\$/g, (_, expr: string) => {
    try {
      return katex.renderToString(expr.trim(), { displayMode: true, throwOnError: false });
    } catch {
      return `$$${expr}$$`;
    }
  });
  return withBlock.replace(/(^|[^\\$])\$([^\n$]+?)\$/g, (m, pre: string, expr: string) => {
    if (!expr.trim()) return m;
    try {
      return `${pre}${katex.renderToString(expr.trim(), { displayMode: false, throwOnError: false })}`;
    } catch {
      return m;
    }
  });
}

export function setSanitizedHTML(el: HTMLElement, rawHtml: string): void {
  const clean = DOMPurify.sanitize(rawHtml, {
    USE_PROFILES: { html: true, mathMl: true, svg: true },
    ADD_ATTR: ['class', 'style', 'aria-hidden'],
  });
  el.innerHTML = clean;
}

export function renderMarkdownInto(el: HTMLElement, md: string): void {
  const html = renderKatexInHtml(marked.parse(md || '') as string);
  setSanitizedHTML(el, html);
}

export function highlightCodeFile(
  code: string,
  relPathOrName = '',
  maxLines?: number,
): { html: string; label: string } {
  const sliced = maxLines ? code.split(/\r?\n/).slice(0, maxLines).join('\n') : code;
  const ext = relPathOrName.split('.').pop()?.toLowerCase() ?? '';
  const info = EXT_TO_LANG[ext];
  if (info?.id && hljs.getLanguage(info.id)) {
    return {
      html: hljs.highlight(sliced, { language: info.id }).value,
      label: info.label,
    };
  }
  return {
    html: esc(sliced),
    label: info?.label ?? 'Texto',
  };
}
