import { type Item, get, pushRecent } from '../db';
import { fileKey, loadBlob } from '../files';
import { deleteItem } from '../repo';
import { notifyChanged } from '../state';
import { breadcrumbHTML, trailFor, wireBreadcrumb } from '../ui/breadcrumb';
import { confirmDialog } from '../ui/dialogs';
import { downloadBlob, esc, extFor, fmtBytes, fmtDate, toast } from '../ui/dom';
import { editItemDialog } from '../ui/forms';
import { foliage, icon } from '../ui/icons';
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

  root.innerHTML = `
    <header class="page-head item-head" style="--subject:${trail.subject?.color ?? 'var(--c-moss)'}">
      ${breadcrumbHTML(trail)}
      <div class="title-row">
        <h1 class="page-title" tabindex="-1">${esc(item.name)}</h1>
      </div>
      <div class="item-meta">
        <span>${fmtDate(item.createdAt)}</span>
        ${item.size ? `<span>${fmtBytes(item.size)}</span>` : ''}
        ${item.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}
      </div>
      <div class="actions" role="toolbar" aria-label="Ações do item">
        <button type="button" class="btn ghost sm" id="act-edit">${icon.edit} Editar / mover</button>
        ${isFile ? `<button type="button" class="btn ghost sm" id="act-download">${icon.download} Baixar</button>` : ''}
        <button type="button" class="btn danger-ghost sm" id="act-delete">${icon.trash} Excluir</button>
      </div>
    </header>
    <section class="viewer-host" aria-label="Visualização"></section>`;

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
    const ext = extFor(item.mime);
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

  await renderViewer(root.querySelector<HTMLElement>('.viewer-host')!, item);
}
