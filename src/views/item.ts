import { type Item, get, pushRecent } from '../db';
import { fileKey, loadBlob } from '../files';
import { deleteItem, saveItemNotes } from '../repo';
import { notifyChanged } from '../state';
import { breadcrumbHTML, trailFor, wireBreadcrumb } from '../ui/breadcrumb';
import { confirmDialog, openDialog } from '../ui/dialogs';
import { downloadBlob, esc, extFor, fmtBytes, fmtDate, toast } from '../ui/dom';
import { EDITOR_SHORTCUTS, mountMarkdownEditor } from '../ui/editor';
import { editItemDialog } from '../ui/forms';
import { foliage, icon } from '../ui/icons';
import { codeLanguageLabel } from '../ui/markdown';
import { renderViewer } from '../ui/viewer';

export async function itemView(root: HTMLElement, itemId: string): Promise<(() => void) | void> {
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
              <button type="button" class="btn ghost sm" id="act-shortcuts" title="Atalhos do editor">Atalhos</button>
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
      </article>
      <section class="item-notes-seamless" aria-labelledby="notes-h">
        <div class="item-notes-head">
          <h2 id="notes-h" class="eyebrow">${icon.note} Notas</h2>
          <span class="md-status" id="notes-status" aria-live="polite">Salvo</span>
        </div>
        <div class="md-seamless" id="notes-editor"></div>
      </section>`;
  }

  wireBreadcrumb(root);

  root.querySelector('#act-shortcuts')?.addEventListener('click', () => {
    void openDialog({
      title: 'Atalhos do editor Markdown',
      submitLabel: 'Entendi',
      cancelLabel: 'Fechar',
      body: `<ul class="shortcut-list" role="list">
        ${EDITOR_SHORTCUTS.map((s) => `<li><span>${esc(s.label)}</span><kbd>${esc(s.keys)}</kbd></li>`).join('')}
      </ul>`,
      submit: () => true,
    });
  });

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

  let destroyNotes: (() => void) | undefined;
  if (!isMarkdown) {
    const notesHost = root.querySelector<HTMLElement>('#notes-editor')!;
    const notesStatus = root.querySelector<HTMLElement>('#notes-status')!;
    const mounted = mountMarkdownEditor(
      notesHost,
      item.notes ?? '',
      (nextMd) => saveItemNotes(item.id, nextMd),
      notesStatus,
      'Escreva anotações, resumos ou marcações de tempo… (# Título, - [ ] Tarefa, **negrito**, $E=mc^2$)',
    );
    destroyNotes = () => mounted.destroy();
  }

  await renderViewer(root.querySelector<HTMLElement>('.viewer-host')!, item, {
    statusEl: root.querySelector<HTMLElement>('#md-status'),
  });

  return destroyNotes;
}
