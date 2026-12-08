import { getRecent } from '../db';
import { notifyChanged, setCurrentSemester, state } from '../state';
import { isTauri, pickDocumentFiles } from '../tauri';
import { trailFor } from '../ui/breadcrumb';
import { esc, fmtDate, greeting, toast } from '../ui/dom';
import { newMarkdownNoteDialog, newSubjectDialog, suggestAddDialog } from '../ui/forms';
import { foliage, icon } from '../ui/icons';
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
    root.querySelector('#home-add-doc')?.addEventListener('click', async () => {
      if (!(await ensureSubjectInCurrentSemester()) || !state.currentSemesterId) return;
      const paths = await pickDocumentFiles('Adicionar documentos ao semestre');
      if (!paths.length) return;
      const n = await suggestAddDialog(state.currentSemesterId, paths);
      if (n) {
        toast(n === 1 ? 'Documento adicionado' : `${n} documentos adicionados`);
        notifyChanged();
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

  const recent = await getRecent();
  if (!recent.length) {
    root.innerHTML = `${head}
      <section class="empty-card">
        ${foliage}
        <h2>Nenhum documento aberto ainda</h2>
        <p>Escolha uma matéria no menu ou adicione um documento/nota acima — os últimos acessados aparecerão aqui como cartões rápidos.</p>
        ${state.subjects.length ? '' : `<button type="button" class="btn primary" id="start">${icon.plus} Nova matéria</button>`}
      </section>`;
    root.querySelector('#start')?.addEventListener('click', () => document.getElementById('subject-add')!.click());
    wireHomeActions();
    return;
  }

  const cards = (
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
  ).join('');

  root.innerHTML = `${head}
    <section class="recent" aria-labelledby="recent-h">
      <h2 id="recent-h" class="section-title">Últimos documentos acessados</h2>
      <ul class="grid" role="list">${cards}</ul>
    </section>`;

  wireHomeActions();
}
