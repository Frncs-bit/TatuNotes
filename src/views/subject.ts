import { type Item, type Subject, get, listItems } from '../db';
import { kindOf } from '../repo';
import { notifyChanged, setCurrentSemester } from '../state';
import { breadcrumbHTML, trailFor, wireBreadcrumb } from '../ui/breadcrumb';
import { $, esc, fmtDate, toast } from '../ui/dom';
import { addItemDialog, editSubjectDialog, newMarkdownNoteDialog } from '../ui/forms';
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
      <div class="subject-head-row">
        <div>
          <div class="title-row">
            <span class="subject-chip lg">${natureIcon(subject.icon)}</span>
            <h1 class="page-title" tabindex="-1">${esc(subject.name)}</h1>
            <button type="button" class="icon-btn" id="edit-subject" aria-label="Editar matéria" title="Editar matéria">${icon.edit}</button>
          </div>
          <p class="page-sub">${items.length} ${items.length === 1 ? 'item' : 'itens'}</p>
        </div>
        <div class="head-actions">
          <button type="button" class="btn primary" id="add-item">${icon.plus} Adicionar arquivo / vídeo</button>
          <button type="button" class="btn ghost" id="add-note">${icon.markdown} Nova nota .md</button>
        </div>
      </div>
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
      <p>Adicione PDFs, imagens, notas .md, arquivos de código ou links do YouTube. Você também pode arrastar arquivos para esta janela.</p>
      <div class="actions">
        <button type="button" class="btn primary" id="add-empty">${icon.plus} Adicionar arquivo / vídeo</button>
        <button type="button" class="btn ghost" id="add-note-empty">${icon.markdown} Nova nota .md</button>
      </div>
    </section>`}`;

  wireBreadcrumb(root);

  const add = async (files?: File[]) => {
    const n = await addItemDialog(subject.id, files);
    if (n) {
      toast(n === 1 ? 'Item adicionado' : `${n} itens adicionados`);
      notifyChanged();
    }
  };
  const createNote = async () => {
    const note = await newMarkdownNoteDialog({ subjectId: subject.id });
    if (note) {
      toast('Nota criada');
      location.hash = `#/i/${note.id}`;
      notifyChanged();
    }
  };

  $('#add-item', root).addEventListener('click', () => add());
  $('#add-note', root).addEventListener('click', createNote);
  root.querySelector('#add-empty')?.addEventListener('click', () => add());
  root.querySelector('#add-note-empty')?.addEventListener('click', createNote);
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
    if (!files.some((f) => kindOf(f))) return toast('Formato não suportado.');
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
