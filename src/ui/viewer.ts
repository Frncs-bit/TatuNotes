// Visualização de itens (PDF / imagem / YouTube / Markdown / Código) + <wf-thumb>.
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { Item } from '../db';
import { blobURL, fileKey, loadBlob, thumbKey } from '../files';
import { openPdf, renderPage } from '../pdf';
import { readItemText, saveItemText } from '../repo';
import { ytEmbed, ytThumb, ytWatch } from '../youtube';
import { esc, toast } from './dom';
import { icon, kindIcon } from './icons';
import { highlightCodeFile, renderMarkdownInto } from './markdown';

// ---------- <wf-thumb> ----------
class WfThumb extends HTMLElement {
  async connectedCallback() {
    if (this.dataset.ready) return;
    this.dataset.ready = '1';
    const { id, kind, yt, has } = this.dataset;
    const fallback = () => (this.innerHTML = `<span class="thumb-fallback">${kindIcon(kind ?? 'pdf')}</span>`);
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
  `<wf-thumb class="thumb" data-id="${it.id}" data-kind="${it.kind}" data-yt="${esc(it.youtubeId ?? '')}" data-has="${it.hasThumb ? 1 : 0}"></wf-thumb>`;

// ---------- Visualizador ----------
let cleanup: (() => void) | null = null;
export function disposeViewer() {
  cleanup?.();
  cleanup = null;
}

const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const nativePdf = () => navigator.pdfViewerEnabled === true && !isIOS();

export async function renderViewer(host: HTMLElement, item: Item, opts: { compact?: boolean } = {}) {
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
    await renderMarkdownViewer(host, item);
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

async function renderMarkdownViewer(host: HTMLElement, item: Item) {
  let content = '';
  try {
    content = await readItemText(item.id);
  } catch {
    host.innerHTML = `<div class="offline-note">${icon.close}<p>Não foi possível ler esta nota.</p></div>`;
    return;
  }

  const startEditing = content.trim().length === 0;
  host.innerHTML = `
    <div class="md-shell">
      <div class="md-bar">
        <div class="md-modes" role="tablist" aria-label="Modo da nota">
          <button type="button" role="tab" class="md-tab" data-mode="preview" aria-selected="${!startEditing}">Visualizar</button>
          <button type="button" role="tab" class="md-tab" data-mode="edit" aria-selected="${startEditing}">Editar</button>
        </div>
        <span class="md-status" aria-live="polite">Salvo</span>
      </div>
      <article class="md-prose" ${startEditing ? 'hidden' : ''}></article>
      <textarea class="md-editor field" aria-label="Conteúdo em Markdown" placeholder="Escreva em Markdown (# Título, **negrito**, listas, blocos \`\`\`python …)" ${startEditing ? '' : 'hidden'}>${esc(content)}</textarea>
    </div>`;

  const prose = host.querySelector<HTMLElement>('.md-prose')!;
  const editor = host.querySelector<HTMLTextAreaElement>('.md-editor')!;
  const statusEl = host.querySelector<HTMLElement>('.md-status')!;
  const tabs = [...host.querySelectorAll<HTMLButtonElement>('.md-tab')];

  renderMarkdownInto(prose, content);

  let saveTimer = 0;
  const persist = async () => {
    clearTimeout(saveTimer);
    statusEl.textContent = 'Salvando…';
    try {
      await saveItemText(item.id, editor.value);
      content = editor.value;
      statusEl.textContent = 'Salvo';
    } catch {
      statusEl.textContent = 'Erro ao salvar';
    }
  };

  editor.addEventListener('input', () => {
    statusEl.textContent = 'Editando…';
    clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => { void persist(); }, 650);
  });

  const setMode = (mode: 'preview' | 'edit') => {
    const isEdit = mode === 'edit';
    tabs.forEach((t) => t.setAttribute('aria-selected', String(t.dataset.mode === mode)));
    prose.hidden = isEdit;
    editor.hidden = !isEdit;
    if (!isEdit) {
      if (editor.value !== content) void persist();
      renderMarkdownInto(prose, editor.value);
    } else {
      editor.focus();
    }
  };

  tabs.forEach((t) => t.addEventListener('click', () => setMode(t.dataset.mode as 'preview' | 'edit')));
  if (startEditing) editor.focus();

  cleanup = () => {
    clearTimeout(saveTimer);
    if (editor.value !== content) void saveItemText(item.id, editor.value);
  };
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
