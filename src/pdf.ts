// PDF.js carregado sob demanda (miniaturas e visualizador de fallback).
import type { PDFDocumentProxy } from 'pdfjs-dist';

let pdfjsPromise: Promise<typeof import('pdfjs-dist')> | null = null;

export function loadPdfjs() {
  pdfjsPromise ??= (async () => {
    const pdfjs = await import('pdfjs-dist');
    const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
    return pdfjs;
  })();
  return pdfjsPromise;
}

export async function openPdf(blob: Blob): Promise<{ doc: PDFDocumentProxy; destroy: () => Promise<void> }> {
  const pdfjs = await loadPdfjs();
  const data = new Uint8Array(await blob.arrayBuffer());
  const task = pdfjs.getDocument({ data });
  const doc = await task.promise;
  return { doc, destroy: () => task.destroy() };
}

/** Renderiza uma página num canvas, na largura CSS desejada. */
export async function renderPage(doc: PDFDocumentProxy, pageNum: number, cssWidth: number): Promise<HTMLCanvasElement> {
  const page = await doc.getPage(pageNum);
  const base = page.getViewport({ scale: 1 });
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const scale = (cssWidth / base.width) * dpr;
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  canvas.style.width = '100%';
  canvas.style.aspectRatio = `${viewport.width} / ${viewport.height}`;
  await page.render({ canvas, viewport }).promise;
  return canvas;
}

const toBlob = (c: HTMLCanvasElement) =>
  new Promise<Blob | null>((r) => c.toBlob(r, 'image/webp', 0.82));

/** Miniatura da 1ª página do PDF. */
export async function pdfThumbnail(blob: Blob, width = 480): Promise<Blob | null> {
  try {
    const { doc, destroy } = await openPdf(blob);
    const canvas = await renderPage(doc, 1, width / Math.min(window.devicePixelRatio || 1, 2));
    await destroy();
    return toBlob(canvas);
  } catch (e) {
    console.warn('Falha ao gerar miniatura do PDF', e);
    return null;
  }
}

/** Miniatura reduzida de uma imagem. */
export async function imageThumbnail(blob: Blob, width = 480): Promise<Blob | null> {
  try {
    const bmp = await createImageBitmap(blob);
    const ratio = Math.min(1, width / bmp.width);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * ratio);
    canvas.height = Math.round(bmp.height * ratio);
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close();
    return toBlob(canvas);
  } catch (e) {
    console.warn('Falha ao gerar miniatura da imagem', e);
    return null;
  }
}
