import { getRecent } from '../db';
import { scanFolder, undoBatchAction } from '../repo';
import { notifyChanged, setCurrentSemester, state } from '../state';
import { isTauri, pickDocumentFiles, pickFolder } from '../tauri';
import { trailFor } from '../ui/breadcrumb';
import { esc, fmtDate, greeting, toast, toastWithAction } from '../ui/dom';
import { batchStackDialog, newMarkdownNoteDialog, newSubjectDialog, suggestAddDialog } from '../ui/forms';
import { foliage, icon, natureIcon } from '../ui/icons';
import { codeLanguageLabel } from '../ui/markdown';
import { thumbHTML } from '../ui/viewer';

export async function homeView(root: HTMLElement) {
  const today = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  const hasSemester = !!state.currentSemesterId;
  const canSuggestAdd = isTauri() && hasSemester;

  const semesterBar = state.semesters.length
    ? `<div class="semester-pills" role="group" aria-label="Escolher semestre">
        ${state.semesters
          .map(
            (s) =>
              `<button type="button" class="chip" data-sem="${s.id}" aria-pressed="${s.id === state.currentSemesterId}">${esc(s.name)}</button>`,
          )
          .join('')}
        <button type="button" class="chip chip-add" id="home-new-sem" aria-label="Novo semestre">${icon.plus} Novo</button>
      </div>`
    : '';

  const head = `
    <header class="page-head">
      <div class="home-head">
        <div>
          <p class="eyebrow">${esc(today)}</p>
          <h1 class="page-title" tabindex="-1">${greeting()}</h1>
        </div>
        ${hasSemester ? `
        <div class="head-actions">
          ${canSuggestAdd ? `<button type="button" class="btn primary" id="home-add-doc">${icon.plus} Adicionar documento</button>` : ''}
          ${canSuggestAdd ? `<button type="button" class="btn ghost" id="home-sort-folder">${icon.upload} Organizar pasta</button>` : ''}
          <button type="button" class="btn ghost" id="home-new-note">Nova nota</button>
        </div>` : ''}
      </div>
      ${semesterBar}
    </header>`;

  const ensureSubjectInCurrentSemester = async (): Promise<boolean> => {
    if (!state.currentSemesterId) return false;
    if (state.subjects.length > 0) return true;
    toast('Crie uma matéria neste semestre primeiro.');
    const created = await newSubjectDialog(state.currentSemesterId);
    if (!created) return false;
    notifyChanged();
    return true;
  };

  const wireHomeActions = () => {
    root.querySelectorAll<HTMLButtonElement>('[data-sem]').forEach((b) =>
      b.addEventListener('click', async () => {
        if (b.dataset.sem === state.currentSemesterId) return;
        await setCurrentSemester(b.dataset.sem!);
        notifyChanged();
      }),
    );
    root.querySelector('#home-new-sem')?.addEventListener('click', () =>
      document.getElementById('semester-add')?.click(),
    );
    root.querySelector('#home-new-subject')?.addEventListener('click', () =>
      document.getElementById('subject-add')?.click(),
    );
    root.querySelector('#home-add-doc')?.addEventListener('click', async () => {
      if (!state.currentSemesterId) return;
      const paths = await pickDocumentFiles('Adicionar documentos ao semestre');
      if (!paths.length) return;
      const n = await suggestAddDialog(state.currentSemesterId, paths);
      if (n) {
        toast(n === 1 ? 'Documento adicionado' : `${n} documentos adicionados`);
        notifyChanged();
      } else if (state.subjects.length === 0) {
        toast('Nenhuma matéria reconhecida no banco padrão. Crie uma matéria neste semestre primeiro.');
      }
    });
    root.querySelector('#home-sort-folder')?.addEventListener('click', async () => {
      if (!state.currentSemesterId) return;
      const folder = await pickFolder('Escolher pasta para organizar em lote');
      if (!folder) return;
      try {
        const listing = await scanFolder(state.currentSemesterId, folder, false);
        if (!listing.filePaths.length) {
          toast('Nenhum arquivo suportado encontrado nessa pasta.');
          return;
        }
        const summary = await batchStackDialog(state.currentSemesterId, listing);
        if (summary && (summary.added > 0 || summary.createdSubjects > 0)) {
          const createdMsg = summary.createdSubjects
            ? ` (${summary.createdSubjects} ${summary.createdSubjects === 1 ? 'matéria criada' : 'matérias criadas'})`
            : '';
          const msg = `${summary.added} ${summary.added === 1 ? 'arquivo alocado' : 'arquivos alocados'}${createdMsg}`;
          notifyChanged();
          toastWithAction(
            msg,
            'Desfazer',
            async () => {
              await undoBatchAction(summary.undo);
              notifyChanged();
              toast('Alterações do lote desfeitas');
            },
            10_000,
          );
        }
      } catch (err) {
        toast(err instanceof Error ? err.message : 'Erro ao listar pasta');
      }
    });
    root.querySelector('#home-new-note')?.addEventListener('click', async () => {
      if (!(await ensureSubjectInCurrentSemester()) || !state.currentSemesterId) return;
      const note = await newMarkdownNoteDialog({ semesterId: state.currentSemesterId });
      if (note) {
        toast('Nota criada');
        location.hash = `#/i/${note.id}`;
        notifyChanged();
      }
    });
  };

  if (!state.semesters.length) {
    root.innerHTML = `${head}
      <section class="empty-card">
        ${foliage}
        <h2>Vamos plantar a primeira semente</h2>
        <p>Crie um semestre e adicione suas matérias para começar a guardar PDFs, notas, códigos e vídeos.</p>
        <button type="button" class="btn primary" id="start">${icon.plus} Criar semestre</button>
      </section>`;
    root.querySelector('#start')!.addEventListener('click', () => document.getElementById('semester-add')!.click());
    return;
  }

  // 1. Cadeiras do semestre selecionado em cards
  const subjectsSection = state.subjects.length
    ? `<section class="home-section" aria-labelledby="home-subs-h">
        <div class="home-section-head">
          <h2 id="home-subs-h" class="section-title">Matérias</h2>
          <button type="button" class="btn ghost sm" id="home-new-subject">${icon.plus} Nova matéria</button>
        </div>
        <ul class="subject-grid" role="list">
          ${state.subjects
            .map((s) => {
              const count = state.counts.get(s.id) ?? 0;
              return `<li>
                <a class="subject-card" href="#/m/${s.id}" style="--subject:${s.color}">
                  <span class="subject-chip lg">${natureIcon(s.icon)}</span>
                  <span class="subject-card-body">
                    <span class="subject-card-name truncate" title="${esc(s.name)}">${esc(s.name)}</span>
                    <span class="card-meta">${count} ${count === 1 ? 'item' : 'itens'}</span>
                  </span>
                </a>
              </li>`;
            })
            .join('')}
        </ul>
      </section>`
    : `<section class="home-section" aria-labelledby="home-subs-h">
        <h2 id="home-subs-h" class="section-title">Matérias</h2>
        <button type="button" class="subject-card subject-card-add" id="home-new-subject">
          <span class="subject-chip lg">${icon.plus}</span>
          <span class="subject-card-body">
            <span class="subject-card-name">Adicionar primeira matéria</span>
            <span class="card-meta">Este semestre ainda não tem cadeiras</span>
          </span>
        </button>
      </section>`;

  // 2. Últimos 4 documentos acessados recentemente
  const recent = (await getRecent()).slice(0, 4);
  const recentSection = recent.length
    ? `<section class="home-section" aria-labelledby="recent-h">
        <h2 id="recent-h" class="section-title">Abertos recentemente</h2>
        <ul class="grid" role="list">
          ${(
            await Promise.all(
              recent.map(async (it) => {
                const t = await trailFor(it);
                const pathLabel = [t.semester?.name, t.subject?.name].filter(Boolean).join(' › ');
                const lang = it.kind === 'code' ? codeLanguageLabel(it.relPath ?? it.name, it.mime) : '';
                const pills = [
                  lang ? `<span class="tag tag-lang">${esc(lang)}</span>` : '',
                  ...it.tags.map((tag) => `<span class="tag">${esc(tag)}</span>`),
                ]
                  .filter(Boolean)
                  .join('');
                return `<li>
                  <a class="card" href="#/i/${it.id}" style="--subject:${t.subject?.color ?? 'var(--c-moss)'}">
                    ${thumbHTML(it)}
                    <span class="card-body">
                      ${pathLabel ? `<span class="card-crumb truncate">${esc(pathLabel)}</span>` : ''}
                      <span class="card-title" title="${esc(it.name)}">${esc(it.name)}</span>
                      ${pills ? `<span class="card-tags">${pills}</span>` : ''}
                      <span class="card-meta">${fmtDate(it.createdAt)}</span>
                    </span>
                  </a>
                </li>`;
              }),
            )
          ).join('')}
        </ul>
      </section>`
    : '';

  root.innerHTML = `${head}${subjectsSection}${recentSection}`;
  wireHomeActions();
}
