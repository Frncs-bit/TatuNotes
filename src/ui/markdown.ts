// Renderização segura de Markdown (estilo Obsidian) e syntax highlight offline
// para as 6 linguagens do MVP: Python, C, C++, Java, JavaScript e SQL.
import DOMPurify from 'dompurify';
import hljs from 'highlight.js/lib/core';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import python from 'highlight.js/lib/languages/python';
import sql from 'highlight.js/lib/languages/sql';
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

const EXT_TO_LANG: Record<string, { id: string; label: string }> = {
  py: { id: 'python', label: 'Python' },
  c: { id: 'c', label: 'C' },
  h: { id: 'c', label: 'C Header' },
  cpp: { id: 'cpp', label: 'C++' },
  cc: { id: 'cpp', label: 'C++' },
  cxx: { id: 'cpp', label: 'C++' },
  hpp: { id: 'cpp', label: 'C++ Header' },
  hh: { id: 'cpp', label: 'C++ Header' },
  java: { id: 'java', label: 'Java' },
  js: { id: 'javascript', label: 'JavaScript' },
  mjs: { id: 'javascript', label: 'JavaScript' },
  cjs: { id: 'javascript', label: 'JavaScript' },
  ts: { id: 'javascript', label: 'TypeScript' },
  sql: { id: 'sql', label: 'SQL' },
  txt: { id: '', label: 'Texto' },
};

const marked = new Marked({
  gfm: true,
  breaks: true,
  renderer: {
    code({ text, lang }) {
      const cleanLang = (lang ?? '').trim().toLowerCase();
      if (cleanLang && hljs.getLanguage(cleanLang)) {
        const html = hljs.highlight(text, { language: cleanLang }).value;
        return `<pre class="code-block"><code class="hljs language-${esc(cleanLang)}">${html}</code></pre>`;
      }
      return `<pre class="code-block"><code>${esc(text)}</code></pre>`;
    },
  },
});

/** Insere HTML sanitizado de forma segura (Sanitizer API com fallback DOMPurify). */
export function setSanitizedHTML(el: HTMLElement, rawHtml: string): void {
  const clean = DOMPurify.sanitize(rawHtml, {
    USE_PROFILES: { html: true },
    ADD_ATTR: ['class'],
  });
  el.innerHTML = clean;
}

export function renderMarkdownInto(el: HTMLElement, md: string): void {
  const html = marked.parse(md || '*Nota vazia — clique em Editar para escrever.*') as string;
  setSanitizedHTML(el, html);
}

export function highlightCodeFile(code: string, relPathOrName = ''): { html: string; label: string } {
  const ext = relPathOrName.split('.').pop()?.toLowerCase() ?? '';
  const info = EXT_TO_LANG[ext];
  if (info?.id && hljs.getLanguage(info.id)) {
    return {
      html: hljs.highlight(code, { language: info.id }).value,
      label: info.label,
    };
  }
  return {
    html: esc(code),
    label: info?.label ?? 'Texto',
  };
}
