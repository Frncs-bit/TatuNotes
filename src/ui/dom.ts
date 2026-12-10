// Utilidades de DOM: escape, formatação, toast.

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

export const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) =>
  root.querySelector(sel) as T;
export const $$ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) =>
  [...root.querySelectorAll(sel)] as T[];

const dateFmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
export const fmtDate = (ts: number) => dateFmt.format(ts);

export function fmtBytes(n = 0): string {
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return `${n.toLocaleString('pt-BR', { maximumFractionDigits: i ? 1 : 0 })} ${units[i]}`;
}

export function greeting(): string {
  const h = new Date().getHours();
  return h < 5 ? 'Boa noite' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}

let toastTimer = 0;
export function toast(message: string, ms = 3200) {
  const el = $('#toast');
  el.classList.remove('has-action');
  el.textContent = message;
  el.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.remove('is-visible'), ms);
}

export function toastWithAction(
  message: string,
  actionLabel: string,
  onAction: () => void | Promise<void>,
  ms = 10_000,
) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(message)}</span><button type="button" class="toast-action">${esc(actionLabel)}</button>`;
  el.classList.add('is-visible', 'has-action');
  clearTimeout(toastTimer);

  const btn = el.querySelector<HTMLButtonElement>('.toast-action')!;
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    clearTimeout(toastTimer);
    try {
      await onAction();
    } finally {
      el.classList.remove('is-visible', 'has-action');
    }
  });

  toastTimer = window.setTimeout(() => {
    el.classList.remove('is-visible', 'has-action');
  }, ms);
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const extFor = (mime = '') =>
  mime === 'application/pdf' ? 'pdf' : mime.startsWith('image/') ? mime.split('/')[1].replace('jpeg', 'jpg').replace('svg+xml', 'svg') : 'bin';
