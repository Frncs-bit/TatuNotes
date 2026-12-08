import { getRecent } from '../db';
import { notifyChanged, state } from '../state';
import { isTauri, pickDocumentFiles } from '../tauri';
import { breadcrumbHTML, trailFor, wireBreadcrumb } from '../ui/breadcrumb';
import { esc, fmtDate, greeting, toast } from '../ui/dom';
import { suggestAddDialog } from '../ui/forms';
import { foliage, icon, kindIcon } from '../ui/icons';
import { renderViewer, thumbHTML } from '../ui/viewer';

const KIND_LABEL = { pdf: 'PDF', image: 'Imagem', youtube: 'Vídeo' } as const;

export async function homeView(root: HTMLElement) {
  const today = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  const canSuggestAdd = isTauri() && !!state.currentSemesterId && state.subjects.length > 0;
  const head = `
    <header class="page-head home-head">
      <div>
        <p class="eyebrow">${esc(today)}</p>
        <h1 class="page-title" tabindex="-1">${greeting()}</h1>
      </div>
      ${canSuggestAdd ? `<button type="button" class="btn primary" id="home-add-doc">${icon.plus} Adicionar documento</button>` : ''}
    </header>`;

  const wireHomeAdd = () => {
    root.querySelector('#home-add-doc')?.addEventListener('click', async () => {
      if (!state.currentSemesterId) return;
      const paths = await pickDocumentFiles('Adicionar documentos ao semestre');
      if (!paths.length) return;
      const n = await suggestAddDialog(state.currentSemesterId, paths);
      if (n) {
        toast(n === 1 ? 'Documento adicionado' : `${n} documentos adicionados`);
        notifyChanged();
      }
    });
  };

  if (!state.semesters.length) {
    root.innerHTML = `${head}
      <section class="empty-card">
        ${foliage}
        <h2>Vamos plantar a primeira semente</h2>
        <p>Crie um semestre e adicione suas matérias para começar a guardar PDFs, imagens e vídeos.</p>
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
        <h2>Nada aberto ainda</h2>
        <p>Escolha uma matéria no menu ou clique em “Adicionar documento” para guardar e classificar seus arquivos.</p>
        ${state.subjects.length ? '' : `<button type="button" class="btn primary" id="start">${icon.plus} Nova matéria</button>`}
      </section>`;
    root.querySelector('#start')?.addEventListener('click', () => document.getElementById('subject-add')!.click());
    wireHomeAdd();
    return;
  }

  const [last, ...others] = recent;
  const trail = await trailFor(last);
  root.innerHTML = `${head}
    <section class="last-opened" aria-labelledby="last-h">
      <h2 id="last-h" class="eyebrow">Último documento aberto</h2>
      ${breadcrumbHTML(trail, true)}
      <article class="preview-card" style="--subject:${trail.subject?.color ?? 'var(--c-moss)'}">
        <div class="preview-host"></div>
        <footer class="preview-foot">
          <span class="kind-badge">${kindIcon(last.kind)} ${KIND_LABEL[last.kind]}</span>
          <span class="truncate preview-name">${esc(last.name)}</span>
          <a class="btn primary sm" href="#/i/${last.id}">Abrir ${icon.chevron}</a>
        </footer>
      </article>
    </section>
    ${others.length ? `
    <section class="recent" aria-labelledby="recent-h">
      <h2 id="recent-h" class="section-title">Recentes</h2>
      <ul class="recent-strip" role="list">
        ${(await Promise.all(others.map(async (it) => {
          const t = await trailFor(it);
          return `<li>
            <a class="card recent-card" href="#/i/${it.id}" style="--subject:${t.subject?.color ?? 'var(--c-moss)'}">
              ${thumbHTML(it)}
              <span class="card-body">
                <span class="card-title truncate">${esc(it.name)}</span>
                <span class="card-meta truncate">${esc(t.subject?.name ?? '')} · ${fmtDate(it.createdAt)}</span>
              </span>
            </a></li>`;
        }))).join('')}
      </ul>
    </section>` : ''}`;

  wireBreadcrumb(root);
  wireHomeAdd();
  await renderViewer(root.querySelector<HTMLElement>('.preview-host')!, last, { compact: true });
}
