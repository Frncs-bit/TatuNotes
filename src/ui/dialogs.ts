// Diálogos nativos (<dialog> + showModal). Light dismiss via closedby="any",
// com fallback para navegadores sem suporte (Safari).
import { esc } from './dom';
import { icon } from './icons';

const supportsClosedBy = 'closedBy' in HTMLDialogElement.prototype;
let seq = 0;

function lightDismissFallback(dialog: HTMLDialogElement) {
  if (supportsClosedBy) return;
  const outside = (e: PointerEvent) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  let pressedOutside = false;
  dialog.addEventListener('pointerdown', (e) => { pressedOutside = outside(e); });
  dialog.addEventListener('pointerup', (e) => { if (pressedOutside && outside(e)) dialog.close(); });
}

export interface DialogOptions<T> {
  title: string;
  body: string;
  submitLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  /** HTML extra à esquerda do rodapé (ex.: botão Excluir). */
  extra?: string;
  wide?: boolean;
  setup?: (dialog: HTMLDialogElement) => void;
  /** Retorne `false` para manter o diálogo aberto. */
  submit: (form: HTMLFormElement, submitter: HTMLButtonElement | null) => T | false | Promise<T | false>;
}

export function openDialog<T>(o: DialogOptions<T>): Promise<T | null> {
  const id = `dlg-${++seq}`;
  const dialog = document.createElement('dialog');
  dialog.className = `dialog${o.wide ? ' dialog-wide' : ''}`;
  dialog.setAttribute('aria-labelledby', `${id}-title`);
  dialog.setAttribute('closedby', 'any');
  dialog.innerHTML = `
    <form class="dialog-form" method="dialog" novalidate>
      <header class="dialog-head">
        <h1 id="${id}-title" class="dialog-title">${esc(o.title)}</h1>
        <button type="button" class="icon-btn" data-close aria-label="Fechar">${icon.close}</button>
      </header>
      <div class="dialog-body">${o.body}</div>
      <p class="form-error" role="alert" aria-live="assertive"></p>
      <footer class="dialog-foot">
        <div class="dialog-extra">${o.extra ?? ''}</div>
        <button type="button" class="btn ghost" data-close>${esc(o.cancelLabel ?? 'Cancelar')}</button>
        <button type="submit" class="btn ${o.danger ? 'danger' : 'primary'}" value="ok">${esc(o.submitLabel ?? 'Salvar')}</button>
      </footer>
    </form>`;
  document.body.append(dialog);
  lightDismissFallback(dialog);

  const form = dialog.querySelector('form')!;
  const errorEl = dialog.querySelector<HTMLElement>('.form-error')!;
  dialog.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => dialog.close()));

  return new Promise((resolve) => {
    let result: T | null = null;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      errorEl.textContent = '';
      const submitter = (e as SubmitEvent).submitter as HTMLButtonElement | null;
      const buttons = [...form.querySelectorAll<HTMLButtonElement>('button')];
      buttons.forEach((b) => (b.disabled = true));
      try {
        const r = await o.submit(form, submitter);
        if (r === false) return;
        result = r;
        dialog.close();
      } catch (err) {
        errorEl.textContent = err instanceof Error ? err.message : String(err);
      } finally {
        buttons.forEach((b) => (b.disabled = false));
      }
    });
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(result);
    });
    o.setup?.(dialog);
    dialog.showModal();
  });
}

/** Mostra uma mensagem de erro dentro do diálogo e o mantém aberto. */
export function fail(form: HTMLFormElement, msg: string, focusSel?: string): false {
  const el = form.querySelector<HTMLElement>('.form-error');
  if (el) el.textContent = msg;
  if (focusSel) form.querySelector<HTMLElement>(focusSel)?.focus();
  return false;
}

export function confirmDialog(title: string, message: string, confirmLabel = 'Excluir', danger = true): Promise<boolean> {
  return openDialog({
    title,
    body: `<p class="dialog-text">${message}</p>`,
    submitLabel: confirmLabel,
    danger,
    setup: (d) => d.querySelector<HTMLButtonElement>('[data-close].btn')?.setAttribute('autofocus', ''),
    submit: () => true,
  }).then((r) => r === true);
}

export function promptText(title: string, label: string, value = '', submitLabel = 'Salvar', placeholder = ''): Promise<string | null> {
  return openDialog({
    title,
    submitLabel,
    body: `<label class="field-label">${esc(label)}
      <input class="field" name="v" value="${esc(value)}" placeholder="${esc(placeholder)}" required autofocus autocomplete="off" maxlength="80"></label>`,
    submit: (f) => {
      const v = (f.elements.namedItem('v') as HTMLInputElement).value.trim();
      return v || fail(f, 'Informe um nome.', 'input');
    },
  });
}
