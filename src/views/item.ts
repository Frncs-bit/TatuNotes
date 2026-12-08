import { type Item, get, pushRecent } from '../db';
import { fileKey, loadBlob } from '../files';
import { deleteItem, saveItemNotes } from '../repo';
import { notifyChanged } from '../state';
import { breadcrumbHTML, trailFor, wireBreadcrumb } from '../ui/breadcrumb';
import { confirmDialog } from '../ui/dialogs';
import { downloadBlob, esc, extFor, fmtBytes, fmtDate, toast } from '../ui/dom';
import { editItemDialog } from '../ui/forms';
import { foliage, icon } from '../ui/icons';
import { codeLanguageLabel } from '../ui/markdown';
import { renderViewer } from '../ui/viewer';

export async function itemView(root: HTMLElement, itemId: string) {
  const item = await get<Item>('items', itemId);
  if (!item) {
    root.innerHTML = `<div class="empty-card">${foliage}<h1 class="page-title" tabindex="-1">Item não encontrado</h1><a class="btn primary" href="#/">Voltar ao início</a></div>`;
    return;
  }
  await pushRecent(item.id);
  const trail = await trailFor(item);
  const isFile = item.kind !== 'youtube';
  const isMarkdown = item.kind === 'markdown';
  const lang = item.kind === 'code' ? codeLanguageLabel(item.relPath ?? item.name, item.mime) : '';

  if (isMarkdown) {
    // Visualização seamless e minimalista (sem caixas/bordas — referência Obsidian/Craft)
    root.innerHTML = `
      <article class="note-page" style="--subject:${trail.subject?.color ?? 'var(--c-moss)'}">
        <header class="note-page-head">
          <div class="note-page-top">
            ${breadcrumbHTML(trail)}
            <div class="note-page-actions" role="toolbar" aria-label="Ações da nota">
              <span class="md-status" id="md-status" aria-live="polite">Salvo</span>
              <button type="button" class="icon-btn sm" id="act-edit" aria-label="Editar título, tags ou mover" title="Editar / mover">${icon.edit}</button>
              <button type="button" class="icon-btn sm" id="act-download" aria-label="Baixar .md" title="Baixar .md">${icon.download}</button>
              <button type="button" class="icon-btn sm danger-icon" id="act-delete" aria-label="Excluir nota" title="Excluir">${icon.trash}</button>
            </div>
          </div>
          <h1 class="page-title note-title" tabindex="-1">${esc(item.name)}</h1>
          <div class="item-meta">
            <span>${fmtDate(item.createdAt)}</span>
            ${item.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}
          </div>
        </header>
        <section class="viewer-host viewer-seamless" aria-label="Conteúdo da nota"></section>
      </article>`;
  } else {
    root.innerHTML = `
      <header class="page-head item-head" style="--subject:${trail.subject?.color ?? 'var(--c-moss)'}">
        ${breadcrumbHTML(trail)}
        <div class="title-row">
          <h1 class="page-title" tabindex="-1">${esc(item.name)}</h1>
        </div>
        <div class="item-meta">
          <span>${fmtDate(item.createdAt)}</span>
          ${item.size ? `<span>${fmtBytes(item.size)}</span>` : ''}
          ${lang ? `<span class="tag tag-lang">${esc(lang)}</span>` : ''}
          ${item.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}
        </div>
        <div class="actions" role="toolbar" aria-label="Ações do item">
          <button type="button" class="btn ghost sm" id="act-edit">${icon.edit} Editar / mover</button>
          ${isFile ? `<button type="button" class="btn ghost sm" id="act-download">${icon.download} Baixar</button>` : ''}
          <button type="button" class="btn danger-ghost sm" id="act-delete">${icon.trash} Excluir</button>
        </div>
      </header>
      <article class="viewer-card">
        <section class="viewer-host" aria-label="Visualização"></section>
        <section class="item-notes" aria-labelledby="notes-h">
          <div class="item-notes-head">
            <h2 id="notes-h" class="eyebrow">${icon.note} Notas</h2>
            <span class="md-status" id="notes-status" aria-live="polite">Salvo</span>
          </div>
          <textarea class="item-notes-input" id="notes-input" rows="3" placeholder="Escreva anotações, resumos ou marcações de tempo sobre este material…">${esc(item.notes ?? '')}</textarea>
        </section>
      </article>`;
  }

  wireBreadcrumb(root);

  root.querySelector('#act-edit')!.addEventListener('click', async () => {
    if (await editItemDialog(item)) {
      toast('Item atualizado');
      notifyChanged();
    }
  });
  root.querySelector('#act-download')?.addEventListener('click', async () => {
    const blob = await loadBlob(fileKey(item.id));
    if (!blob) return toast('Arquivo não encontrado.');
    const ext = item.relPath?.split('.').pop() || extFor(item.mime);
    const name = item.name.toLowerCase().endsWith(`.${ext}`) ? item.name : `${item.name}.${ext}`;
    downloadBlob(blob, name);
  });
  root.querySelector('#act-delete')!.addEventListener('click', async () => {
    const ok = await confirmDialog(`Excluir “${item.name}”?`, 'Este item será apagado permanentemente deste dispositivo.');
    if (!ok) return;
    await deleteItem(item.id);
    toast('Item excluído');
    location.hash = trail.subject ? `#/m/${trail.subject.id}` : '#/';
    notifyChanged();
  });

  if (!isMarkdown) {
    const notesInput = root.querySelector<HTMLTextAreaElement>('#notes-input')!;
    const notesStatus = root.querySelector<HTMLElement>('#notes-status')!;
    const autoGrow = () => {
      notesInput.style.height = 'auto';
      notesInput.style.height = `${Math.max(76, notesInput.scrollHeight)}px`;
    };
    autoGrow();

    let timer = 0;
    const persist = async () => {
      clearTimeout(timer);
      notesStatus.textContent = 'Salvando…';
      try {
        await saveItemNotes(item.id, notesInput.value);
        notesStatus.textContent = 'Salvo';
      } catch {
        notesStatus.textContent = 'Erro ao salvar';
      }
    };
    notesInput.addEventListener('input', () => {
      autoGrow();
      notesStatus.textContent = 'Editando…';
      clearTimeout(timer);
      timer = window.setTimeout(() => { void persist(); }, 600);
    });
    notesInput.addEventListener('blur', () => {
      if (notesStatus.textContent === 'Editando…') void persist();
    });
  }

  await renderViewer(root.querySelector<HTMLElement>('.viewer-host')!, item, {
    statusEl: root.querySelector<HTMLElement>('#md-status'),
  });
}
