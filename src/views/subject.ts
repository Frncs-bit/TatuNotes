import { type Item, type Subject, get, listItems } from '../db';
import { kindOf, syncSubjectFolder } from '../repo';
import { loadState, notifyChanged, setCurrentSemester } from '../state';
import { breadcrumbHTML, trailFor, wireBreadcrumb } from '../ui/breadcrumb';
import { $, esc, fmtDate, toast } from '../ui/dom';
import { addItemDialog, editSubjectDialog, newMarkdownNoteDialog } from '../ui/forms';
import { fuzzyMatch } from '../ui/fuzzy';
import { foliage, icon, natureIcon } from '../ui/icons';
import { codeLanguageLabel } from '../ui/markdown';
import { renderSidebar } from '../ui/sidebar';
import { thumbHTML } from '../ui/viewer';

// Sincroniza a pasta real de cada matéria apenas 1x na instância ativa do app.
const syncedSubjects = new Set<string>();

export async function subjectView(root: HTMLElement, subjectId: string): Promise<(() => void) | void> {
  const subject = await get<Subject>('subjects', subjectId);
  if (!subject) {
    root.innerHTML = `<div class="empty-card">${foliage}<h1 class="page-title" tabindex="-1">Matéria não encontrada</h1><a class="btn primary" href="#/">Voltar ao início</a></div>`;
    return;
  }
  await setCurrentSemester(subject.semesterId);

  if (!syncedSubjects.has(subject.id)) {
    syncedSubjects.add(subject.id);
    try {
      const report = await syncSubjectFolder(subject.id);
      if (report.added > 0 || report.removed > 0) {
        await loadState();
        renderSidebar(subject.id, 'subject');
        const parts: string[] = [];
        if (report.added) parts.push(`+${report.added} ${report.added === 1 ? 'novo arquivo' : 'novos arquivos'}`);
        if (report.removed) parts.push(`${report.removed} ${report.removed === 1 ? 'removido' : 'removidos'}`);
        toast(`Pasta sincronizada: ${parts.join(', ')}`);
      }
    } catch {
      /* ignora erro pontual de leitura */
    }
  }

  const items = await listItems(subject.id);
  const tags = [...new Set(items.flatMap((i) => i.tags))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const trail = await trailFor(undefined, subject);

  const actionButtons = `
    <div class="toolbar-actions">
      <button type="button" class="btn primary" id="add-item">${icon.plus} Adicionar arquivo / vídeo</button>
      <button type="button" class="btn ghost" id="add-note">Nova nota</button>
    </div>`;

  root.innerHTML = `
    <header class="page-head subject-head" style="--subject:${subject.color}">
      ${breadcrumbHTML(trail)}
      <div class="title-row">
        <span class="subject-chip lg">${natureIcon(subject.icon)}</span>
        <h1 class="page-title" tabindex="-1">${esc(subject.name)}</h1>
        <button type="button" class="icon-btn" id="edit-subject" aria-label="Editar matéria" title="Editar matéria">${icon.edit}</button>
      </div>
      <p class="page-sub">${items.length} ${items.length === 1 ? 'item' : 'itens'}</p>
    </header>

    ${items.length ? `
    <div class="toolbar">
      ${actionButtons}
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
    <div class="toolbar">${actionButtons}</div>
    <section class="empty-card">
      ${foliage}
      <h2>Matéria vazia</h2>
      <p>Adicione PDFs, imagens, notas, LaTeX, JSON, códigos ou links do YouTube. Você também pode arrastar arquivos para esta janela ou colocá-los direto na pasta.</p>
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
  $('#edit-subject', root).addEventListener('click', async () => {
    const r = await editSubjectDialog(subject);
    if (r === 'deleted') {
      toast('Matéria excluída');
      location.hash = '#/';
    }
    if (r) notifyChanged();
  });

  // ----- grade (renderizada 1x para evitar flicker) + filtro fuzzy -----
  if (items.length) {
    const grid = $('#grid', root);
    const q = $<HTMLInputElement>('#q', root);
    const noResults = $('#no-results', root);
    const active = new Set<string>();

    const card = (it: Item) => {
      const lang = it.kind === 'code' ? codeLanguageLabel(it.relPath ?? it.name, it.mime) : '';
      const pills = [
        lang ? `<span class="tag tag-lang">${esc(lang)}</span>` : '',
        ...it.tags.map((t) => `<span class="tag">${esc(t)}</span>`),
      ]
        .filter(Boolean)
        .join('');
      return `
      <li data-item-id="${it.id}">
        <a class="card" href="#/i/${it.id}">
          ${thumbHTML(it)}
          <span class="card-body">
            <span class="card-title" title="${esc(it.name)}">${esc(it.name)}</span>
            ${pills ? `<span class="card-tags">${pills}</span>` : ''}
            <span class="card-meta">${fmtDate(it.createdAt)}</span>
          </span>
        </a>
      </li>`;
    };

    // Monta os cards uma única vez e guarda referência para alternar visibilidade sem recriar DOM.
    grid.innerHTML = items.map(card).join('');
    const cardEls = new Map<string, HTMLLIElement>();
    grid.querySelectorAll<HTMLLIElement>('li[data-item-id]').forEach((li) => {
      cardEls.set(li.dataset.itemId!, li);
    });

    const searchableText = new Map<string, string>();
    for (const it of items) {
      const lang = it.kind === 'code' ? codeLanguageLabel(it.relPath ?? it.name, it.mime) : '';
      searchableText.set(it.id, [it.name, lang, ...it.tags].filter(Boolean).join(' '));
    }

    let lastVisibleKey = items.map((i) => i.id).join(',');

    const apply = () => {
      const term = q.value.trim();
      const visibleIds = items
        .filter((it) => {
          const tagOk = !active.size || it.tags.some((t) => active.has(t));
          if (!tagOk) return false;
          if (!term) return true;
          return fuzzyMatch(term, searchableText.get(it.id) ?? it.name);
        })
        .map((it) => it.id);

      const nextKey = visibleIds.join(',');
      if (nextKey === lastVisibleKey) return; // Nada mudou -> não toca no DOM (zero flicker!)
      lastVisibleKey = nextKey;

      const set = new Set(visibleIds);
      cardEls.forEach((li, id) => {
        li.hidden = !set.has(id);
      });
      noResults.hidden = visibleIds.length > 0;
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
