// Formulários de entidades: semestre, matéria, adicionar item, editar item.
import { type Item, type Subject, countItemsInSemester, get, listItems, listSemesters, listSubjects, type Semester } from '../db';
import {
  ACCEPT, addFile, addFileFromPath, addYouTube, adoptRootFolder, analyzeFile, analyzeFileBatch, createMarkdownNote, createSemester, createSubject,
  deleteSemester, deleteSubject, kindOf, normalizeTags, renameSemester, updateItem, updateSubject,
} from '../repo';
import type { BatchUndoRequest, FolderScanListing, NewSubjectSuggestion, ParseSuggestion, UndoItemOp, UntrackedFolder } from '../tauri';
import { parseYouTubeId, ytThumb } from '../youtube';
import { confirmDialog, fail, openDialog, promptText } from './dialogs';
import { esc, fmtBytes } from './dom';
import { NATURE_ICONS, SUBJECT_COLORS, icon, natureIcon } from './icons';

const plural = (n: number, s: string, p: string) => `${n} ${n === 1 ? s : p}`;

// ---------- Semestre ----------
export async function newSemesterDialog(): Promise<Semester | null> {
  const name = await promptText('Novo semestre', 'Nome do semestre', '', 'Criar', 'Ex.: 2026.1 ou 3º Semestre');
  return name ? createSemester(name) : null;
}

/** Retorna 'deleted' | 'saved' | null */
export async function editSemesterDialog(sem: Semester): Promise<'deleted' | 'saved' | null> {
  return openDialog({
    title: 'Editar semestre',
    extra: `<button type="submit" class="btn danger-ghost" value="delete" formnovalidate>${icon.trash} Excluir</button>`,
    body: `<label class="field-label">Nome do semestre
      <input class="field" name="v" value="${esc(sem.name)}" required autofocus autocomplete="off" maxlength="80"></label>`,
    submit: async (f, btn) => {
      if (btn?.value === 'delete') {
        const subs = await listSubjects(sem.id);
        const n = await countItemsInSemester(sem.id);
        const ok = await confirmDialog(
          `Excluir “${sem.name}”?`,
          `Isso apagará <strong>${plural(subs.length, 'matéria', 'matérias')}</strong> e <strong>${plural(n, 'item', 'itens')}</strong> permanentemente.`,
        );
        if (!ok) return false;
        await deleteSemester(sem.id);
        return 'deleted' as const;
      }
      const v = (f.elements.namedItem('v') as HTMLInputElement).value.trim();
      if (!v) return fail(f, 'Informe um nome.', 'input');
      await renameSemester(sem.id, v);
      return 'saved' as const;
    },
  });
}

// ---------- Matéria ----------
function subjectFields(s?: Subject) {
  const color = s?.color ?? SUBJECT_COLORS[0].value;
  const ic = s?.icon ?? 'folha';
  const kw = (s?.keywords ?? []).join(', ');
  return `
    <label class="field-label">Nome da matéria
      <input class="field" name="name" value="${esc(s?.name ?? '')}" required autofocus autocomplete="off" maxlength="80" placeholder="Ex.: Cálculo I"></label>
    <label class="field-label">Palavras-chave do parser <small>opcional, separadas por vírgula</small>
      <input class="field" name="keywords" value="${esc(kw)}" autocomplete="off" placeholder="Ex.: integral, derivada, limite"></label>
    <fieldset class="picker">
      <legend class="field-label">Cor</legend>
      <div class="swatches">
        ${SUBJECT_COLORS.map((c) => `
          <label class="swatch" style="--sw:${c.value}" title="${c.label}">
            <input type="radio" name="color" value="${c.value}" ${c.value === color ? 'checked' : ''} aria-label="${c.label}">
          </label>`).join('')}
      </div>
    </fieldset>
    <fieldset class="picker">
      <legend class="field-label">Ícone</legend>
      <div class="icon-grid">
        ${Object.entries(NATURE_ICONS).map(([k, v]) => `
          <label class="icon-opt" title="${v.label}">
            <input type="radio" name="icon" value="${k}" ${k === ic ? 'checked' : ''} aria-label="${v.label}">
            ${natureIcon(k)}
          </label>`).join('')}
      </div>
    </fieldset>`;
}

const readSubject = (f: HTMLFormElement) => {
  const fd = new FormData(f);
  return {
    name: String(fd.get('name') ?? '').trim(),
    color: String(fd.get('color') ?? SUBJECT_COLORS[0].value),
    icon: String(fd.get('icon') ?? 'folha'),
    keywords: normalizeTags(String(fd.get('keywords') ?? '')),
  };
};

export function newSubjectDialog(semesterId: string): Promise<Subject | null> {
  return openDialog({
    title: 'Nova matéria',
    submitLabel: 'Criar',
    body: subjectFields(),
    submit: async (f) => {
      const v = readSubject(f);
      if (!v.name) return fail(f, 'Informe o nome da matéria.', '[name=name]');
      return createSubject(semesterId, v.name, v.color, v.icon, v.keywords);
    },
  });
}

export function editSubjectDialog(s: Subject): Promise<'deleted' | 'saved' | null> {
  return openDialog({
    title: 'Editar matéria',
    body: subjectFields(s),
    extra: `<button type="submit" class="btn danger-ghost" value="delete" formnovalidate>${icon.trash} Excluir</button>`,
    submit: async (f, btn) => {
      if (btn?.value === 'delete') {
        const n = (await listItems(s.id)).length;
        const ok = await confirmDialog(
          `Excluir “${s.name}”?`,
          `Isso apagará <strong>${plural(n, 'item', 'itens')}</strong> desta matéria permanentemente.`,
        );
        if (!ok) return false;
        await deleteSubject(s.id);
        return 'deleted' as const;
      }
      const v = readSubject(f);
      if (!v.name) return fail(f, 'Informe o nome da matéria.', '[name=name]');
      await updateSubject({ ...s, ...v });
      return 'saved' as const;
    },
  });
}

// ---------- Adicionar item ----------
export function addItemDialog(subjectId: string, initialFiles?: File[]): Promise<number | null> {
  let picked: File[] = initialFiles ?? [];
  return openDialog({
    title: 'Adicionar à matéria',
    submitLabel: 'Adicionar',
    wide: true,
    body: `
      <div class="tabs" role="tablist" aria-label="Tipo de item">
        <button type="button" role="tab" id="tab-file" aria-controls="panel-file" aria-selected="true" class="tab">${icon.upload} Arquivo</button>
        <button type="button" role="tab" id="tab-yt" aria-controls="panel-yt" aria-selected="false" tabindex="-1" class="tab">${icon.play} Link do YouTube</button>
      </div>
      <div role="tabpanel" id="panel-file" aria-labelledby="tab-file" class="tab-panel">
        <label class="dropzone">
          <input type="file" name="files" accept="${ACCEPT}" multiple class="visually-hidden">
          ${icon.upload}
          <span class="dropzone-title">Escolher arquivos</span>
          <span class="dropzone-hint">PDF, imagens, notas (.md), texto, LaTeX (.tex), JSON ou código (Python, C/C++, Java, JS, SQL). Arraste para cá ou clique.</span>
        </label>
        <ul class="picked-list" role="list"></ul>
      </div>
      <div role="tabpanel" id="panel-yt" aria-labelledby="tab-yt" class="tab-panel" hidden>
        <label class="field-label">URL do vídeo
          <input class="field" name="yt" type="url" inputmode="url" placeholder="https://youtu.be/…" autocomplete="off"></label>
        <label class="field-label">Nome (opcional)
          <input class="field" name="ytname" autocomplete="off" maxlength="120" placeholder="Usa o título do vídeo se ficar vazio"></label>
        <div class="yt-preview" hidden><img alt="" referrerpolicy="no-referrer"></div>
      </div>`,
    setup: (d) => {
      const tabs = [...d.querySelectorAll<HTMLButtonElement>('[role=tab]')];
      const select = (t: HTMLButtonElement) => {
        tabs.forEach((x) => {
          const on = x === t;
          x.setAttribute('aria-selected', String(on));
          x.tabIndex = on ? 0 : -1;
          d.querySelector<HTMLElement>(`#${x.getAttribute('aria-controls')}`)!.hidden = !on;
        });
      };
      tabs.forEach((t, i) => {
        t.addEventListener('click', () => select(t));
        t.addEventListener('keydown', (e) => {
          if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
          const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
          select(next);
          next.focus();
        });
      });

      const input = d.querySelector<HTMLInputElement>('input[type=file]')!;
      const list = d.querySelector<HTMLUListElement>('.picked-list')!;
      const zone = d.querySelector<HTMLElement>('.dropzone')!;
      const renderPicked = () => {
        list.innerHTML = picked.map((f) => {
          const k = kindOf(f);
          const ic = k === 'pdf' ? icon.pdf : k === 'image' ? icon.image : k === 'markdown' ? icon.markdown : k === 'code' ? icon.code : icon.close;
          return `<li class="${k ? '' : 'is-invalid'}">${ic}
            <span class="truncate">${esc(f.name)}</span>${k ? '' : '<small>formato não suportado</small>'}</li>`;
        }).join('');
      };
      input.addEventListener('change', () => { picked = [...(input.files ?? [])]; renderPicked(); });
      zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('is-over'); });
      zone.addEventListener('dragleave', () => zone.classList.remove('is-over'));
      zone.addEventListener('drop', (e) => {
        e.preventDefault();
        zone.classList.remove('is-over');
        picked = [...(e.dataTransfer?.files ?? [])];
        renderPicked();
      });
      renderPicked();

      const yt = d.querySelector<HTMLInputElement>('[name=yt]')!;
      const prev = d.querySelector<HTMLElement>('.yt-preview')!;
      yt.addEventListener('input', () => {
        const id = parseYouTubeId(yt.value);
        prev.hidden = !id;
        if (id) prev.querySelector('img')!.src = ytThumb(id);
      });
    },
    submit: async (f) => {
      const ytTab = !f.querySelector<HTMLElement>('#panel-yt')!.hidden;
      if (ytTab) {
        const url = (f.elements.namedItem('yt') as HTMLInputElement).value;
        const id = parseYouTubeId(url);
        if (!id) return fail(f, 'Link do YouTube inválido.', '[name=yt]');
        await addYouTube(subjectId, id, (f.elements.namedItem('ytname') as HTMLInputElement).value);
        return 1;
      }
      const valid = picked.filter((x) => kindOf(x));
      if (!valid.length) return fail(f, 'Escolha ao menos um arquivo suportado (PDF, imagem, .md, .txt ou código).');
      const submit = f.querySelector<HTMLButtonElement>('[type=submit]')!;
      let n = 0;
      for (const file of valid) {
        submit.textContent = `Salvando ${n + 1}/${valid.length}…`;
        if (await addFile(subjectId, file)) n++;
      }
      return n;
    },
  });
}

// ---------- Editar item (renomear, tags, mover) ----------
export async function editItemDialog(item: Item): Promise<boolean> {
  const sems = await listSemesters();
  const groups = await Promise.all(sems.map(async (s) => ({ s, subs: await listSubjects(s.id) })));
  const existing = new Set<string>();
  for (const g of groups) for (const sub of g.subs) for (const it of await listItems(sub.id)) it.tags.forEach((t) => existing.add(t));

  const r = await openDialog({
    title: 'Editar item',
    body: `
      <label class="field-label">Nome
        <input class="field" name="name" value="${esc(item.name)}" required autofocus autocomplete="off" maxlength="160"></label>
      <label class="field-label">Tags <small>separadas por vírgula</small>
        <input class="field" name="tags" value="${esc(item.tags.join(', '))}" list="tag-suggestions" autocomplete="off" placeholder="Prova 1, Slides, Lista"></label>
      <datalist id="tag-suggestions">${[...existing].map((t) => `<option value="${esc(t)}">`).join('')}</datalist>
      <label class="field-label">Matéria
        <select class="field select" name="subject">
          ${groups.map((g) => `<optgroup label="${esc(g.s.name)}">${g.subs.map((sub) =>
            `<option value="${sub.id}" ${sub.id === item.subjectId ? 'selected' : ''}>${esc(sub.name)}</option>`).join('')}</optgroup>`).join('')}
        </select></label>`,
    submit: async (f) => {
      const fd = new FormData(f);
      const name = String(fd.get('name') ?? '').trim();
      if (!name) return fail(f, 'Informe um nome.', '[name=name]');
      const subjectId = String(fd.get('subject') ?? item.subjectId);
      if (!(await get<Subject>('subjects', subjectId))) return fail(f, 'Matéria inválida.');
      await updateItem({ ...item, name, tags: normalizeTags(String(fd.get('tags') ?? '')), subjectId });
      return true;
    },
  });
  return r === true;
}

// ---------- Adicionar pela Home com sugestão do parser (F7 + Banco Padrão) ----------
export async function suggestAddDialog(semesterId: string, filePaths: string[]): Promise<number | null> {
  const subjects = await listSubjects(semesterId);

  const suggestions: ParseSuggestion[] = [];
  for (const fp of filePaths) {
    try {
      suggestions.push(await analyzeFile(semesterId, fp));
    } catch {
      /* ignora formato não suportado */
    }
  }
  if (!suggestions.length) return null;

  const catalogOptsOf = (s: ParseSuggestion) =>
    s.suggestedNewSubjects?.length ? s.suggestedNewSubjects : s.suggestedNewSubject ? [s.suggestedNewSubject] : [];

  const hasAnyTarget = subjects.length > 0 || suggestions.some((s) => catalogOptsOf(s).length > 0);
  if (!hasAnyTarget) return null;

  const rowsHTML = suggestions
    .map((s, idx) => {
      const catOpts = s.confident ? [] : catalogOptsOf(s);
      const topCat = catOpts[0] ?? null;
      // Prioridade: diretório existente se convergente; caso contrário, se o catálogo tem match
      // confiante ou é mais forte que o match fraco local (ou não há match local), pré-seleciona criar a matéria.
      const selectNewFirst =
        !s.confident &&
        !!topCat &&
        (topCat.confident || !s.suggestedSubjectId || topCat.score > s.score + 0.05);

      const badge = s.confident
        ? `<span class="suggest-badge is-ok">Sugestão confiável</span>`
        : selectNewFirst && topCat?.confident
          ? `<span class="suggest-badge is-new">Criar matéria automaticamente</span>`
          : selectNewFirst
            ? `<span class="suggest-badge is-new">Opções próximas (Banco padrão)</span>`
            : s.suggestedSubjectId
              ? `<span class="suggest-badge is-maybe">Sugestão fraca</span>`
              : `<span class="suggest-badge is-manual">${s.hasText ? 'Escolher destino' : 'Sem texto — manual'}</span>`;

      const reasonTerms = s.confident
        ? s.reasons
        : selectNewFirst && topCat?.reasons.length
          ? topCat.reasons
          : s.reasons.length
            ? s.reasons
            : topCat?.reasons ?? [];
      const reasons = reasonTerms.length
        ? `<p class="suggest-reasons">Termos: ${reasonTerms.map((r) => `<span>${esc(r)}</span>`).join(', ')}</p>`
        : '';
      const dup = s.duplicate
        ? `<p class="dup-warn">Já existe em <strong>${esc(s.duplicate.subjectName)}</strong> (${esc(s.duplicate.itemName)})</p>`
        : '';

      const existingOptionsHTML = subjects
        .map(
          (sub) =>
            `<option value="${sub.id}" ${!selectNewFirst && sub.id === s.suggestedSubjectId ? 'selected' : ''}>${esc(sub.name)}</option>`,
        )
        .join('');
      const newOptionsHTML = catOpts
        .map(
          (ns, optIdx) =>
            `<option value="__new__:${idx}:${optIdx}" ${selectNewFirst && optIdx === 0 ? 'selected' : ''}>+ Criar “${esc(ns.name)}”${ns.code ? ` (${esc(ns.code)})` : ''}</option>`,
        )
        .join('');

      const selectBody =
        catOpts.length && subjects.length
          ? `${selectNewFirst
              ? `<optgroup label="Criar nova matéria (Banco padrão)">${newOptionsHTML}</optgroup>
                 <optgroup label="Matérias do semestre">${existingOptionsHTML}</optgroup>`
              : `<optgroup label="Matérias do semestre">${existingOptionsHTML}</optgroup>
                 <optgroup label="Criar nova matéria (Banco padrão)">${newOptionsHTML}</optgroup>`}`
          : `${newOptionsHTML}${existingOptionsHTML}`;

      return `
        <li class="suggest-row">
          <div class="suggest-head">
            <label class="check-inline">
              <input type="checkbox" name="inc_${idx}" ${s.duplicate ? '' : 'checked'}>
              <span class="truncate"><strong>${esc(s.fileName)}</strong></span>
            </label>
            ${badge}
          </div>
          ${reasons}
          ${dup}
          <div class="suggest-fields">
            <label class="field-label">Matéria de destino
              <select class="field select" name="sub_${idx}">
                <option value="">— Escolha uma matéria —</option>
                ${selectBody}
              </select>
            </label>
            <label class="field-label">Tags <small>opcional</small>
              <input class="field" name="tags_${idx}" autocomplete="off" placeholder="Prova 1, Slides">
            </label>
          </div>
        </li>`;
    })
    .join('');

  return openDialog({
    title: suggestions.length === 1 ? 'Adicionar documento' : `Adicionar ${suggestions.length} documentos`,
    submitLabel: 'Confirmar',
    wide: true,
    body: `
      <ul class="suggest-list" role="list">${rowsHTML}</ul>
      <label class="check-row">
        <input type="checkbox" name="move">
        <span>Mover arquivo original em vez de copiar</span>
      </label>`,
    submit: async (f) => {
      const fd = new FormData(f);
      const moveFile = fd.get('move') === 'on';
      const chosen: { s: ParseSuggestion; rawTarget: string; tags: string[] }[] = [];

      for (let i = 0; i < suggestions.length; i++) {
        if (fd.get(`inc_${i}`) !== 'on') continue;
        const rawTarget = String(fd.get(`sub_${i}`) ?? '').trim();
        if (!rawTarget) {
          return fail(f, `Escolha a matéria de destino para “${suggestions[i].fileName}”.`, `[name=sub_${i}]`);
        }
        chosen.push({
          s: suggestions[i],
          rawTarget,
          tags: normalizeTags(String(fd.get(`tags_${i}`) ?? '')),
        });
      }

      if (!chosen.length) return fail(f, 'Selecione ao menos um arquivo para adicionar.');

      const submitBtn = f.querySelector<HTMLButtonElement>('[type=submit]')!;
      const createdByName = new Map<string, string>();
      let added = 0;
      for (const entry of chosen) {
        submitBtn.textContent = `Adicionando ${added + 1}/${chosen.length}…`;
        let subjectId = entry.rawTarget;
        if (entry.rawTarget.startsWith('__new__:')) {
          const parts = entry.rawTarget.split(':');
          const optIdx = Number(parts[2] ?? 0);
          const ns = catalogOptsOf(entry.s)[optIdx] ?? entry.s.suggestedNewSubject;
          if (!ns) return fail(f, `Sugestão de nova matéria indisponível para “${entry.s.fileName}”.`);
          const dedupKey = ns.name.trim().toLowerCase();
          const existingId = createdByName.get(dedupKey);
          if (existingId) {
            subjectId = existingId;
          } else {
            const seedKeywords = Array.from(new Set([...ns.aliases, ...ns.keywords]));
            const created = await createSubject(semesterId, ns.name, ns.color, ns.icon, seedKeywords);
            createdByName.set(dedupKey, created.id);
            subjectId = created.id;
          }
        }
        await addFileFromPath(subjectId, entry.s.filePath, {
          moveFile,
          tags: entry.tags,
        });
        added++;
      }
      return added;
    },
  });
}

// ---------- Criar nova nota Markdown (.md) ----------
export async function newMarkdownNoteDialog(opts: { subjectId?: string; semesterId?: string }): Promise<Item | null> {
  const subjects = opts.subjectId
    ? []
    : opts.semesterId
      ? await listSubjects(opts.semesterId)
      : [];
  if (!opts.subjectId && !subjects.length) return null;

  return openDialog({
    title: 'Nova nota',
    submitLabel: 'Criar nota',
    body: `
      <label class="field-label">Título da nota
        <input class="field" name="name" required autofocus autocomplete="off" maxlength="120" placeholder="Ex.: Resumo — Aula 04"></label>
      ${opts.subjectId ? '' : `
      <label class="field-label">Matéria
        <select class="field select" name="subject">
          ${subjects.map((sub) => `<option value="${sub.id}">${esc(sub.name)}</option>`).join('')}
        </select>
      </label>`}
      <label class="field-label">Tags <small>opcional, separadas por vírgula</small>
        <input class="field" name="tags" autocomplete="off" placeholder="Resumo, Prova 1"></label>`,
    submit: async (f) => {
      const fd = new FormData(f);
      const name = String(fd.get('name') ?? '').trim();
      if (!name) return fail(f, 'Informe o título da nota.', '[name=name]');
      const subjectId = opts.subjectId ?? String(fd.get('subject') ?? '');
      if (!subjectId) return fail(f, 'Escolha uma matéria.');
      const tags = normalizeTags(String(fd.get('tags') ?? ''));
      return createMarkdownNote(subjectId, name, `# ${name}\n\n`, tags);
    },
  });
}

// ---------- Organização de pasta em lote — Popups em Stack (Sprint 2) ----------
export interface BatchSortSummary {
  added: number;
  createdSubjects: number;
  skipped: number;
  undo: BatchUndoRequest;
}

function defaultTargetForSuggestion(s: ParseSuggestion): {
  target: string;
  catOpts: NewSubjectSuggestion[];
  selectNewFirst: boolean;
} {
  const catOpts = s.confident
    ? []
    : s.suggestedNewSubjects?.length
      ? s.suggestedNewSubjects
      : s.suggestedNewSubject
        ? [s.suggestedNewSubject]
        : [];
  const topCat = catOpts[0] ?? null;
  const selectNewFirst =
    !s.confident &&
    !!topCat &&
    (topCat.confident || !s.suggestedSubjectId || topCat.score > s.score + 0.05);

  const target = selectNewFirst
    ? '__new__:0'
    : s.suggestedSubjectId ?? '';
  return { target, catOpts, selectNewFirst };
}

const BATCH_QUEUE_LIMIT = 8;

export async function batchStackDialog(
  semesterId: string,
  listing: FolderScanListing,
): Promise<BatchSortSummary | null> {
  if (!listing.filePaths.length) return null;

  const subjects: Subject[] = await listSubjects(semesterId);
  const createdByName = new Map<string, string>();
  for (const sub of subjects) {
    createdByName.set(sub.name.trim().toLowerCase(), sub.id);
  }

  const pendingPaths: string[] = [...listing.filePaths];
  let readyQueue: ParseSuggestion[] = [];
  const deferredNoText: ParseSuggestion[] = [];
  const undoItems: UndoItemOp[] = [];
  const createdSubjectIds: string[] = [];
  let added = 0;
  let createdSubjects = 0;
  let skipped = 0;
  let failedRead = 0;
  let pumping = false;
  let busyAll = false;
  let closed = false;
  let renderedFrontPath: string | null = null;

  const makeSummary = (): BatchSortSummary => ({
    added,
    createdSubjects,
    skipped,
    undo: {
      items: [...undoItems],
      createdSubjectIds: [...createdSubjectIds],
    },
  });

  const ensureSubject = async (ns: NewSubjectSuggestion): Promise<string> => {
    const key = ns.name.trim().toLowerCase();
    const existing = createdByName.get(key);
    if (existing) return existing;
    const seedKeywords = Array.from(new Set([...ns.aliases, ...ns.keywords]));
    const created = await createSubject(semesterId, ns.name, ns.color, ns.icon, seedKeywords);
    createdByName.set(key, created.id);
    createdSubjectIds.push(created.id);
    subjects.push(created);
    createdSubjects++;
    return created.id;
  };

  const countReadyAuto = () =>
    readyQueue.filter((s) => !s.duplicate && !!defaultTargetForSuggestion(s).target).length;

  const renderCardHTML = (s: ParseSuggestion): string => {
    const { catOpts, selectNewFirst } = defaultTargetForSuggestion(s);
    const topCat = catOpts[0] ?? null;
    const badge = s.confident
      ? `<span class="suggest-badge is-ok">Sugestão confiável</span>`
      : selectNewFirst && topCat?.confident
        ? `<span class="suggest-badge is-new">Criar matéria automaticamente</span>`
        : selectNewFirst
          ? `<span class="suggest-badge is-new">Opções próximas (Banco padrão)</span>`
          : s.suggestedSubjectId
            ? `<span class="suggest-badge is-maybe">Sugestão fraca</span>`
            : `<span class="suggest-badge is-manual">${s.hasText ? 'Escolher destino' : 'Sem texto — manual'}</span>`;

    const reasonTerms = s.confident
      ? s.reasons
      : selectNewFirst && topCat?.reasons.length
        ? topCat.reasons
        : s.reasons.length
          ? s.reasons
          : topCat?.reasons ?? [];
    const reasons = reasonTerms.length
      ? `<p class="suggest-reasons">Termos: ${reasonTerms.map((r) => `<span>${esc(r)}</span>`).join(', ')}</p>`
      : '';
    const dup = s.duplicate
      ? `<p class="dup-warn">Já existe em <strong>${esc(s.duplicate.subjectName)}</strong> (${esc(s.duplicate.itemName)})</p>`
      : '';

    const existingOptionsHTML = subjects
      .map(
        (sub) =>
          `<option value="${sub.id}" ${!selectNewFirst && sub.id === s.suggestedSubjectId ? 'selected' : ''}>${esc(sub.name)}</option>`,
      )
      .join('');
    const newOptionsHTML = catOpts
      .map((ns, optIdx) => {
        const alreadyCreatedId = createdByName.get(ns.name.trim().toLowerCase());
        if (alreadyCreatedId) return '';
        return `<option value="__new__:${optIdx}" ${selectNewFirst && optIdx === 0 ? 'selected' : ''}>+ Criar “${esc(ns.name)}”${ns.code ? ` (${esc(ns.code)})` : ''}</option>`;
      })
      .filter(Boolean)
      .join('');

    const selectBody =
      newOptionsHTML && existingOptionsHTML
        ? selectNewFirst
          ? `<optgroup label="Criar nova matéria (Banco padrão)">${newOptionsHTML}</optgroup>
             <optgroup label="Matérias do semestre">${existingOptionsHTML}</optgroup>`
          : `<optgroup label="Matérias do semestre">${existingOptionsHTML}</optgroup>
             <optgroup label="Criar nova matéria (Banco padrão)">${newOptionsHTML}</optgroup>`
        : `${newOptionsHTML}${existingOptionsHTML}`;

    return `
      <div class="batch-card-head">
        <div class="batch-card-title">
          <strong class="truncate" title="${esc(s.fileName)}">${esc(s.fileName)}</strong>
          <span class="card-meta">${esc(s.kind.toUpperCase())} · ${fmtBytes(s.size)}</span>
        </div>
        ${badge}
      </div>
      ${reasons}
      ${dup}
      <div class="suggest-fields">
        <label class="field-label">Matéria de destino
          <select class="field select" name="target">
            <option value="">— Escolha uma matéria —</option>
            ${selectBody}
          </select>
        </label>
        <label class="field-label">Tags <small>opcional</small>
          <input class="field" name="tags" autocomplete="off" placeholder="Prova 1, Slides">
        </label>
      </div>
      <div class="batch-card-actions">
        <button type="submit" class="btn ghost" value="skip" formnovalidate>Pular</button>
        <button type="submit" class="btn primary" value="accept">Aceitar e próximo</button>
      </div>`;
  };

  let dialogRef: HTMLDialogElement | null = null;

  const paintMetaAndBackCards = () => {
    if (!dialogRef || closed) return;
    const metaEl = dialogRef.querySelector<HTMLElement>('#batch-meta');
    const acceptAllBtn = dialogRef.querySelector<HTMLButtonElement>('#batch-accept-all');
    const waitingTotal = pendingPaths.length + deferredNoText.length;
    const totalRemaining = readyQueue.length + waitingTotal;
    const ignored = listing.skippedCount + failedRead;
    if (metaEl) {
      metaEl.innerHTML = `
        <span class="batch-progress">Fila: <strong>${readyQueue.length}/${BATCH_QUEUE_LIMIT}</strong> prontos${waitingTotal ? ` · Na espera: ${waitingTotal}` : ''}</span>
        <span class="batch-stats">Alocados: ${added} · Pulados: ${skipped}${ignored ? ` · Ignorados: ${ignored}` : ''}</span>`;
    }
    if (acceptAllBtn && !busyAll) {
      const readyAuto = countReadyAuto();
      const labelCount = waitingTotal ? `${readyAuto}+` : `${readyAuto}`;
      acceptAllBtn.textContent = `Aceitar todos (${labelCount})`;
      acceptAllBtn.disabled = totalRemaining === 0 || (readyAuto === 0 && waitingTotal === 0);
    }

    // Atualiza camadas de trás da pilha sem recriar o card frontal ativo
    const stackEl = dialogRef.querySelector<HTMLElement>('#batch-stack');
    if (stackEl && renderedFrontPath && readyQueue[0]?.filePath === renderedFrontPath) {
      stackEl.querySelector('.is-back-1')?.remove();
      stackEl.querySelector('.is-back-2')?.remove();
      if (readyQueue.length >= 2) {
        const b1 = document.createElement('div');
        b1.className = 'batch-card is-back-1';
        b1.setAttribute('aria-hidden', 'true');
        b1.innerHTML = `<span class="truncate">${esc(readyQueue[1].fileName)}</span>`;
        stackEl.prepend(b1);
      }
      if (readyQueue.length >= 3) {
        const b2 = document.createElement('div');
        b2.className = 'batch-card is-back-2';
        b2.setAttribute('aria-hidden', 'true');
        stackEl.prepend(b2);
      }
    }
  };

  const paintStack = () => {
    if (!dialogRef || closed) return;
    const stackEl = dialogRef.querySelector<HTMLElement>('#batch-stack')!;

    if (!readyQueue.length) {
      renderedFrontPath = null;
      if (pendingPaths.length) {
        stackEl.innerHTML = `
          <div class="batch-card is-front batch-loading">
            <strong>Analisando documentos…</strong>
            <span class="card-meta">Preparando até ${BATCH_QUEUE_LIMIT} arquivos por vez (${pendingPaths.length} na fila)</span>
          </div>`;
      } else {
        stackEl.innerHTML = '';
      }
      paintMetaAndBackCards();
      return;
    }

    renderedFrontPath = readyQueue[0].filePath;
    const back2 = readyQueue.length >= 3 ? `<div class="batch-card is-back-2" aria-hidden="true"></div>` : '';
    const back1 = readyQueue.length >= 2
      ? `<div class="batch-card is-back-1" aria-hidden="true"><span class="truncate">${esc(readyQueue[1].fileName)}</span></div>`
      : '';
    const front = `<div class="batch-card is-front">${renderCardHTML(readyQueue[0])}</div>`;

    stackEl.innerHTML = `${back2}${back1}${front}`;
    paintMetaAndBackCards();
  };

  // Preenche a janela deslizante até 8 arquivos prontos, um de cada vez em background.
  // PDFs sem texto e imagens são deslocados para o final da fila (organizados apenas pelo título).
  const pumpQueue = async () => {
    if (pumping || closed || busyAll) return;
    pumping = true;
    try {
      while (!closed && !busyAll && readyQueue.length < BATCH_QUEUE_LIMIT) {
        if (pendingPaths.length > 0) {
          const nextPath = pendingPaths.shift()!;
          try {
            const sug = await analyzeFileBatch(semesterId, nextPath);
            if (closed) break;
            if ((!sug.hasText || sug.kind === 'image') && pendingPaths.length > 0) {
              deferredNoText.push(sug);
              paintMetaAndBackCards();
              continue;
            }
            readyQueue.push(sug);
            if (!renderedFrontPath) {
              paintStack();
            } else {
              paintMetaAndBackCards();
            }
          } catch {
            failedRead++;
            paintMetaAndBackCards();
          }
        } else if (deferredNoText.length > 0) {
          readyQueue.push(deferredNoText.shift()!);
          if (!renderedFrontPath) {
            paintStack();
          } else {
            paintMetaAndBackCards();
          }
        } else {
          break;
        }
      }
      if (!closed && !readyQueue.length && !pendingPaths.length && !deferredNoText.length) {
        dialogRef?.close();
      }
    } finally {
      pumping = false;
    }
  };

  const res = await openDialog<BatchSortSummary>({
    title: 'Organizar pasta em lote',
    submitLabel: 'Concluir',
    cancelLabel: 'Fechar',
    wide: true,
    extra: `<button type="submit" class="btn primary" id="batch-accept-all" value="accept_all" formnovalidate>Aceitar todos</button>`,
    body: `
      <div class="batch-meta" id="batch-meta"></div>
      <div class="batch-stack" id="batch-stack"></div>
      <label class="check-row">
        <input type="checkbox" name="move">
        <span>Mover arquivos originais em vez de copiar</span>
      </label>`,
    setup: (d) => {
      dialogRef = d;
      const defaultSubmit = d.querySelector<HTMLButtonElement>('footer.dialog-foot button[value="ok"]');
      if (defaultSubmit) defaultSubmit.hidden = true;
      d.addEventListener('close', () => {
        closed = true;
      });
      paintStack();
      void pumpQueue();
    },
    submit: async (f, submitter) => {
      const action = submitter?.value ?? 'accept';
      const moveFile = new FormData(f).get('move') === 'on';

      if (action === 'skip') {
        if (readyQueue.length) {
          readyQueue.shift();
          skipped++;
        }
        if (!readyQueue.length && !pendingPaths.length && !deferredNoText.length) return makeSummary();
        paintStack();
        void pumpQueue();
        return false;
      }

      if (action === 'accept_all') {
        busyAll = true;
        const acceptAllBtn = f.querySelector<HTMLButtonElement>('#batch-accept-all');
        const manualRemainder: ParseSuggestion[] = [];
        let processed = 0;
        let allocatedNow = 0;
        const totalToScan = readyQueue.length + pendingPaths.length + deferredNoText.length;

        const handleOne = async (s: ParseSuggestion) => {
          processed++;
          if (acceptAllBtn) acceptAllBtn.textContent = `Processando ${processed}/${totalToScan}…`;
          if (s.duplicate) {
            manualRemainder.push(s);
            return;
          }
          const { target, catOpts } = defaultTargetForSuggestion(s);
          if (!target) {
            manualRemainder.push(s);
            return;
          }
          let subjectId = target;
          if (target.startsWith('__new__:')) {
            const optIdx = Number(target.split(':')[1] ?? 0);
            const ns = catOpts[optIdx];
            if (!ns) {
              manualRemainder.push(s);
              return;
            }
            subjectId = await ensureSubject(ns);
          }
          const createdItem = await addFileFromPath(subjectId, s.filePath, { moveFile, tags: [] });
          undoItems.push({ itemId: createdItem.id, sourcePath: s.filePath, movedFile: moveFile });
          added++;
          allocatedNow++;
        };

        try {
          while (!closed && readyQueue.length > 0) {
            await handleOne(readyQueue.shift()!);
          }
          while (!closed && pendingPaths.length > 0) {
            const nextPath = pendingPaths.shift()!;
            try {
              const sug = await analyzeFileBatch(semesterId, nextPath);
              if (!sug.hasText || sug.kind === 'image') {
                deferredNoText.push(sug);
              } else {
                await handleOne(sug);
              }
            } catch {
              failedRead++;
            }
          }
          while (!closed && deferredNoText.length > 0) {
            await handleOne(deferredNoText.shift()!);
          }
        } finally {
          busyAll = false;
        }

        readyQueue = manualRemainder;
        if (!readyQueue.length) return makeSummary();
        paintStack();
        return fail(
          f,
          `${allocatedNow} arquivo(s) alocado(s). Restam ${readyQueue.length} para revisão manual (duplicatas ou sem destino automático).`,
        );
      }

      // action === 'accept' (card atual da pilha)
      const current = readyQueue[0];
      if (!current) {
        if (!pendingPaths.length && !deferredNoText.length) return makeSummary();
        return false;
      }

      const fd = new FormData(f);
      const rawTarget = String(fd.get('target') ?? '').trim();
      if (!rawTarget) {
        return fail(f, `Escolha a matéria de destino para “${current.fileName}” ou clique em Pular.`, '[name=target]');
      }

      let subjectId = rawTarget;
      if (rawTarget.startsWith('__new__:')) {
        const optIdx = Number(rawTarget.split(':')[1] ?? 0);
        const { catOpts } = defaultTargetForSuggestion(current);
        const ns = catOpts[optIdx] ?? current.suggestedNewSubject;
        if (!ns) return fail(f, 'Sugestão de nova matéria indisponível.');
        subjectId = await ensureSubject(ns);
      }

      const tags = normalizeTags(String(fd.get('tags') ?? ''));
      const createdItem = await addFileFromPath(subjectId, current.filePath, { moveFile, tags });
      undoItems.push({ itemId: createdItem.id, sourcePath: current.filePath, movedFile: moveFile });
      added++;
      readyQueue.shift();

      if (!readyQueue.length && !pendingPaths.length && !deferredNoText.length) return makeSummary();
      paintStack();
      void pumpQueue();
      return false;
    },
  });
  closed = true;
  return res ?? (added > 0 || createdSubjects > 0 ? makeSummary() : null);
}

// ---------- Alocar pastas novas encontradas na raiz da biblioteca ----------
export async function adoptRootFoldersDialog(
  folders: UntrackedFolder[],
  defaultSemesterId: string | null,
): Promise<{ adopted: number; filesIndexed: number } | null> {
  if (!folders.length) return null;
  const semesters = await listSemesters();
  const hasSemesters = semesters.length > 0;
  const preferredSem =
    (defaultSemesterId && semesters.some((s) => s.id === defaultSemesterId) ? defaultSemesterId : semesters[0]?.id) ?? null;

  const rowsHTML = folders
    .map((folder, idx) => {
      const semOptions = semesters
        .map(
          (sem) =>
            `<option value="${sem.id}" ${sem.id === preferredSem ? 'selected' : ''}>Alocar em: ${esc(sem.name)}</option>`,
        )
        .join('');
      return `
        <li class="suggest-row">
          <div class="suggest-head">
            <span class="truncate"><strong>${esc(folder.folderName)}</strong></span>
            <span class="suggest-badge is-new">${plural(folder.fileCount, 'arquivo', 'arquivos')}</span>
          </div>
          <label class="field-label">Em qual semestre alocar?
            <select class="field select" name="dest_${idx}">
              ${semOptions}
              <option value="__new_sem__" ${!hasSemesters ? 'selected' : ''}>+ Importar como novo semestre</option>
              <option value="">Ignorar por enquanto</option>
            </select>
          </label>
        </li>`;
    })
    .join('');

  return openDialog({
    title: folders.length === 1 ? 'Nova pasta encontrada na biblioteca' : `${folders.length} novas pastas encontradas na biblioteca`,
    submitLabel: 'Alocar selecionadas',
    cancelLabel: 'Depois',
    wide: true,
    body: `
      <p class="dialog-text">Encontramos ${plural(folders.length, 'pasta nova', 'pastas novas')} diretamente no diretório da biblioteca. Escolha em qual semestre cada pasta deve ser alocada:</p>
      <ul class="suggest-list" role="list">${rowsHTML}</ul>`,
    submit: async (f) => {
      const fd = new FormData(f);
      let adopted = 0;
      let filesIndexed = 0;
      for (let i = 0; i < folders.length; i++) {
        const dest = String(fd.get(`dest_${i}`) ?? '').trim();
        if (!dest) continue;
        const rep = await adoptRootFolder(folders[i].folderName, dest === '__new_sem__' ? null : dest);
        adopted++;
        filesIndexed += rep.filesIndexed;
      }
      return { adopted, filesIndexed };
    },
  });
}
