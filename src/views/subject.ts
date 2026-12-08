import { type Item, type Subject, get, listItems } from '../db';
import { kindOf } from '../repo';
import { notifyChanged, setCurrentSemester } from '../state';
import { breadcrumbHTML, trailFor, wireBreadcrumb } from '../ui/breadcrumb';
import { $, esc, fmtDate, toast } from '../ui/dom';
import { addItemDialog, editSubjectDialog } from '../ui/forms';
import { foliage, icon, natureIcon } from '../ui/icons';
import { thumbHTML } from '../ui/viewer';

const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export async function subjectView(root: HTMLElement, subjectId: string): Promise<(() => void) | void> {
  const subject = await get<Subject>('subjects', subjectId);
  if (!subject) {
    root.innerHTML = `<div class="empty-card">${foliage}<h1 class="page-title" tabindex="-1">Matéria não encontrada</h1><a class="btn primary" href="#/">Voltar ao início</a></div>`;
    return;
  }
  await setCurrentSemester(subject.semesterId);

  const items = await listItems(subject.id);
  const tags = [...new Set(items.flatMap((i) => i.tags))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const trail = await trailFor(undefined, subject);

  root.innerHTML = `
    <header class="page-head subject-head" style="--subject:${subject.color}">
      ${breadcrumbHTML(trail)}
      <div class="title-row">
        <span class="subject-chip lg">${natureIcon(subject.icon)}</span>
        <h1 class="page-title" tabindex="-1">${esc(subject.name)}</h1>
        <button type="button" class="icon-btn" id="edit-subject" aria-label="Editar matéria">${icon.edit}</button>
      </div>
      <p class="page-sub">${items.length} ${items.length === 1 ? 'item' : 'itens'}</p>
    </header>

    ${items.length ? `
    <div class="toolbar">
      <label class="search">
        ${icon.search}
        <input type="search" class="field" id="q" placeholder="Buscar por nome…" aria-label="Buscar por nome" autocomplete="off">
      </label>
      ${tags.length ? `<div class="chips" role="group" aria-label="Filtrar por tag">
        ${tags.map((t) => `<button type="button" class="chip" aria-pressed="false" data-tag="${esc(t)}">${icon.tag}${esc(t)}</button>`).join('')}
      </div>` : ''}
    </div>
    <ul class="grid" id="grid" role="list"></ul>
    <p class="no-results" id="no-results" hidden>Nenhum item corresponde ao filtro.</p>` : `
    <section class="empty-card">
      ${foliage}
      <h2>Matéria vazia</h2>
      <p>Adicione PDFs, imagens ou links do YouTube. No computador, você pode arrastar arquivos para qualquer lugar da página.</p>
      <button type="button" class="btn primary" id="add-empty">${icon.plus} Adicionar</button>
    </section>`}

    <button type="button" class="fab" id="fab" aria-label="Adicionar item" style="--subject:${subject.color}">${icon.plus}</button>`;

  wireBreadcrumb(root);

  const add = async (files?: File[]) => {
    const n = await addItemDialog(subject.id, files);
    if (n) {
      toast(n === 1 ? 'Item adicionado' : `${n} itens adicionados`);
      notifyChanged();
    }
  };
  $('#fab', root).addEventListener('click', () => add());
  root.querySelector('#add-empty')?.addEventListener('click', () => add());
  $('#edit-subject', root).addEventListener('click', async () => {
    const r = await editSubjectDialog(subject);
    if (r === 'deleted') {
      toast('Matéria excluída');
      location.hash = '#/';
    }
    if (r) notifyChanged();
  });

  // ----- grade + filtros -----
  if (items.length) {
    const grid = $('#grid', root);
    const q = $<HTMLInputElement>('#q', root);
    const active = new Set<string>();
    const card = (it: Item) => `
      <li>
        <a class="card" href="#/i/${it.id}">
          ${thumbHTML(it)}
          <span class="card-body">
            <span class="card-title" title="${esc(it.name)}">${esc(it.name)}</span>
            ${it.tags.length ? `<span class="card-tags">${it.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</span>` : ''}
            <span class="card-meta">${fmtDate(it.createdAt)}</span>
          </span>
        </a>
      </li>`;
    const apply = () => {
      const term = norm(q.value.trim());
      const shown = items.filter((it) =>
        (!term || norm(it.name).includes(term)) &&
        (!active.size || it.tags.some((t) => active.has(t))));
      grid.innerHTML = shown.map(card).join('');
      $('#no-results', root).hidden = shown.length > 0;
    };
    q.addEventListener('input', apply);
    root.querySelectorAll<HTMLButtonElement>('.chip').forEach((c) =>
      c.addEventListener('click', () => {
        const t = c.dataset.tag!;
        const on = !active.has(t);
        on ? active.add(t) : active.delete(t);
        c.setAttribute('aria-pressed', String(on));
        apply();
      }));
    apply();
  }

  // ----- arrastar e soltar na página toda (PC) -----
  const overlay = $('#drop-overlay');
  let depth = 0;
  const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
  const onEnter = (e: DragEvent) => {
    if (!hasFiles(e) || document.querySelector('dialog[open]')) return;
    e.preventDefault();
    depth++;
    overlay.hidden = false;
  };
  const onOver = (e: DragEvent) => {
    if (hasFiles(e) && !document.querySelector('dialog[open]')) e.preventDefault();
  };
  const onLeave = () => {
    if (--depth <= 0) { depth = 0; overlay.hidden = true; }
  };
  const onDrop = async (e: DragEvent) => {
    if (!hasFiles(e) || document.querySelector('dialog[open]')) return;
    e.preventDefault();
    depth = 0;
    overlay.hidden = true;
    const files = [...(e.dataTransfer?.files ?? [])];
    if (!files.some((f) => kindOf(f))) return toast('Apenas PDF e imagens são suportados.');
    await add(files);
  };
  document.addEventListener('dragenter', onEnter);
  document.addEventListener('dragover', onOver);
  document.addEventListener('dragleave', onLeave);
  document.addEventListener('drop', onDrop);
  return () => {
    document.removeEventListener('dragenter', onEnter);
    document.removeEventListener('dragover', onOver);
    document.removeEventListener('dragleave', onLeave);
    document.removeEventListener('drop', onDrop);
    overlay.hidden = true;
  };
}
