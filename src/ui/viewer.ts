// Visualização de itens (PDF / imagem / YouTube / Markdown WYSIWYG / Código) + <wf-thumb>.
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { Item } from '../db';
import { blobURL, fileKey, loadBlob, thumbKey } from '../files';
import { openPdf, renderPage } from '../pdf';
import { readItemSnippet, readItemText, saveItemText } from '../repo';
import { ytEmbed, ytThumb, ytWatch } from '../youtube';
import { esc, toast } from './dom';
import { mountMarkdownEditor } from './editor';
import { icon, kindIcon } from './icons';
import { highlightCodeFile, renderMarkdownInto } from './markdown';

// ---------- <wf-thumb> (inclui pré-visualização de .md e código) ----------
class WfThumb extends HTMLElement {
  async connectedCallback() {
    if (this.dataset.ready) return;
    this.dataset.ready = '1';
    const { id, kind, yt, has, path } = this.dataset;
    const fallback = () => (this.innerHTML = `<span class="thumb-fallback">${kindIcon(kind ?? 'pdf')}</span>`);

    if (kind === 'markdown' && id) {
      try {
        const snippet = (await readItemSnippet(id, 550)).trim();
        if (!snippet) return fallback();
        const box = document.createElement('div');
        box.className = 'thumb-md';
        renderMarkdownInto(box, snippet);
        this.replaceChildren(box);
        return;
      } catch {
        return fallback();
      }
    }

    if (kind === 'code' && id) {
      try {
        const snippet = await readItemSnippet(id, 520);
        if (!snippet.trim()) return fallback();
        const { html } = highlightCodeFile(snippet, path ?? '', 8);
        this.innerHTML = `<pre class="thumb-code"><code class="hljs">${html}</code></pre>`;
        return;
      } catch {
        return fallback();
      }
    }

    let src: string | undefined;
    if (kind === 'youtube' && yt) src = ytThumb(yt);
    else if (has === '1' && id) src = await blobURL(thumbKey(id));
    if (!src) return fallback();
    const img = document.createElement('img');
    img.alt = '';
    img.decoding = 'async';
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    img.onerror = fallback;
    img.src = src;
    this.replaceChildren(img);
    if (kind === 'youtube') this.insertAdjacentHTML('beforeend', `<span class="thumb-play">${icon.play}</span>`);
  }
}
customElements.define('wf-thumb', WfThumb);

export const thumbHTML = (it: Item) =>
  `<wf-thumb class="thumb" data-id="${it.id}" data-kind="${it.kind}" data-yt="${esc(it.youtubeId ?? '')}" data-has="${it.hasThumb ? 1 : 0}" data-path="${esc(it.relPath ?? it.name)}"></wf-thumb>`;

// ---------- Visualizador ----------
let cleanup: (() => void) | null = null;
export function disposeViewer() {
  cleanup?.();
  cleanup = null;
}

const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const nativePdf = () => navigator.pdfViewerEnabled === true && !isIOS();

export async function renderViewer(
  host: HTMLElement,
  item: Item,
  opts: { compact?: boolean; statusEl?: HTMLElement | null } = {},
) {
  disposeViewer();
  host.classList.add('viewer', `viewer-${item.kind}`);
  host.classList.toggle('viewer-compact', !!opts.compact);

  if (item.kind === 'youtube' && item.youtubeId) {
    host.innerHTML = `
      <div class="yt-frame">
        ${navigator.onLine
          ? `<iframe src="${ytEmbed(item.youtubeId)}" title="${esc(item.name)}" loading="lazy"
              allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen
              referrerpolicy="strict-origin-when-cross-origin"></iframe>`
          : `<div class="offline-note">${icon.play}<p>Sem conexão — o vídeo precisa de internet.</p></div>`}
      </div>
      <a class="btn ghost sm" href="${ytWatch(item.youtubeId)}" target="_blank" rel="noopener">${icon.external} Abrir no YouTube</a>`;
    return;
  }

  if (item.kind === 'markdown') {
    await renderMarkdownViewer(host, item, opts.statusEl);
    return;
  }

  if (item.kind === 'code') {
    await renderCodeViewer(host, item);
    return;
  }

  const url = await blobURL(fileKey(item.id));
  if (!url) {
    host.innerHTML = `<div class="offline-note">${icon.close}<p>Arquivo não encontrado no armazenamento.</p></div>`;
    return;
  }

  if (item.kind === 'image') {
    host.innerHTML = `<img class="viewer-img" src="${url}" alt="${esc(item.name)}" decoding="async">`;
    return;
  }

  // PDF
  if (nativePdf()) {
    host.innerHTML = `<iframe class="pdf-frame" src="${url}#view=FitH" title="${esc(item.name)}"></iframe>`;
    return;
  }
  await renderPdfFallback(host, item);
}

async function renderMarkdownViewer(host: HTMLElement, item: Item, statusEl?: HTMLElement | null) {
  let content = '';
  try {
    content = await readItemText(item.id);
  } catch {
    host.innerHTML = `<div class="offline-note">${icon.close}<p>Não foi possível ler esta nota.</p></div>`;
    return;
  }

  host.innerHTML = '';
  const editorWrap = document.createElement('div');
  editorWrap.className = 'md-seamless';
  host.append(editorWrap);

  const mounted = mountMarkdownEditor(
    editorWrap,
    content,
    (nextMd) => saveItemText(item.id, nextMd),
    statusEl,
  );
  cleanup = () => mounted.destroy();
}

async function renderCodeViewer(host: HTMLElement, item: Item) {
  let content = '';
  try {
    content = await readItemText(item.id);
  } catch {
    host.innerHTML = `<div class="offline-note">${icon.close}<p>Não foi possível ler este arquivo.</p></div>`;
    return;
  }
  const { html, label } = highlightCodeFile(content, item.relPath ?? item.name);
  host.innerHTML = `
    <div class="code-shell">
      <div class="code-bar">
        <span class="kind-badge">${icon.code} ${esc(label)}</span>
        <button type="button" class="btn ghost sm" id="copy-code">Copiar</button>
      </div>
      <pre class="code-block"><code class="hljs">${html}</code></pre>
    </div>`;
  host.querySelector('#copy-code')!.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(content);
      toast('Código copiado');
    } catch {
      toast('Não foi possível copiar');
    }
  });
}

async function renderPdfFallback(host: HTMLElement, item: Item) {
  host.innerHTML = `
    <div class="pdf-toolbar" role="toolbar" aria-label="Zoom do PDF">
      <button type="button" class="icon-btn sm" data-zoom="-1" aria-label="Diminuir zoom">−</button>
      <output class="zoom-level">100%</output>
      <button type="button" class="icon-btn sm" data-zoom="1" aria-label="Aumentar zoom">+</button>
      <span class="page-count"></span>
    </div>
    <div class="pdf-pages" aria-busy="true"><p class="loading">Carregando PDF…</p></div>`;
  const pagesEl = host.querySelector<HTMLElement>('.pdf-pages')!;
  const blob = await loadBlob(fileKey(item.id));
  if (!blob) return;

  let doc: PDFDocumentProxy;
  let destroyPdf: () => Promise<void>;
  try {
    const opened = await openPdf(blob);
    doc = opened.doc;
    destroyPdf = opened.destroy;
  } catch {
    pagesEl.innerHTML = `<p class="loading">Não foi possível abrir este PDF.</p>`;
    return;
  }
  let disposed = false;
  const first = await doc.getPage(1);
  const vp = first.getViewport({ scale: 1 });
  host.querySelector('.page-count')!.textContent = `${doc.numPages} pág.`;
  pagesEl.removeAttribute('aria-busy');
  pagesEl.innerHTML = Array.from({ length: doc.numPages }, (_, i) =>
    `<div class="pdf-page" data-page="${i + 1}" style="aspect-ratio:${vp.width}/${vp.height}" aria-label="Página ${i + 1}" role="img"></div>`).join('');

  const io = new IntersectionObserver(async (entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const el = e.target as HTMLElement;
      io.unobserve(el);
      const width = Math.min(el.clientWidth * 1.5, 1400);
      try {
        const canvas = await renderPage(doc, Number(el.dataset.page), width);
        if (!disposed) el.replaceChildren(canvas);
      } catch { /* página falhou */ }
    }
  }, { root: null, rootMargin: '600px 0px' });
  pagesEl.querySelectorAll('.pdf-page').forEach((p) => io.observe(p));

  let zoom = 1;
  host.querySelectorAll<HTMLButtonElement>('[data-zoom]').forEach((b) =>
    b.addEventListener('click', () => {
      zoom = Math.min(3, Math.max(0.5, zoom + Number(b.dataset.zoom) * 0.25));
      pagesEl.style.setProperty('--zoom', String(zoom));
      host.querySelector('.zoom-level')!.textContent = `${Math.round(zoom * 100)}%`;
    }));

  cleanup = () => {
    disposed = true;
    io.disconnect();
    void destroyPdf();
  };
}
