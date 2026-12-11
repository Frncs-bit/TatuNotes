import '@fontsource-variable/fraunces/soft.css';
import '@fontsource-variable/nunito-sans';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/600.css';
import './styles.css';

import { registerSW } from 'virtual:pwa-register';
import { get, type Item, type Subject } from './db';
import { listUntrackedRootFolders } from './repo';
import { loadState, notifyChanged, setCurrentSemester, state } from './state';
import { isTauri } from './tauri';
import { $, esc, toast } from './ui/dom';
import { adoptRootFoldersDialog } from './ui/forms';
import { mountThemeOrnaments } from './ui/ornaments';
import { initSidebar, renderSidebar } from './ui/sidebar';
import { playEntranceSplash } from './ui/splash';
import { initTheme } from './ui/theme';
import { disposeViewer } from './ui/viewer';
import { ensureLibraryReady } from './ui/wizard';
import { graphView } from './views/graph';
import { homeView } from './views/home';
import { itemView } from './views/item';
import { settingsView } from './views/settings';
import { subjectView } from './views/subject';

type Route =
  | { name: 'home' }
  | { name: 'graph' }
  | { name: 'settings' }
  | { name: 'subject'; id: string }
  | { name: 'item'; id: string };

function parseRoute(): Route {
  const hash = location.hash.replace(/^#\/?/, '');
  const [seg, id] = hash.split('/');
  if (seg === 'grafo') return { name: 'graph' };
  if (seg === 'configuracoes') return { name: 'settings' };
  if (seg === 'm' && id) return { name: 'subject', id: decodeURIComponent(id) };
  if (seg === 'i' && id) return { name: 'item', id: decodeURIComponent(id) };
  return { name: 'home' };
}

let disposeView: (() => void) | null = null;
let renderSeq = 0;

async function render(withTransition: boolean) {
  const seq = ++renderSeq;
  const route = parseRoute();

  // Garante que o semestre da matéria/item aberto esteja selecionado na sidebar.
  let activeSubjectId: string | null = null;
  if (route.name === 'subject') {
    activeSubjectId = route.id;
    const sub = await get<Subject>('subjects', route.id);
    if (sub) await setCurrentSemester(sub.semesterId);
  } else if (route.name === 'item') {
    const it = await get<Item>('items', route.id);
    if (it) {
      activeSubjectId = it.subjectId;
      const sub = await get<Subject>('subjects', it.subjectId);
      if (sub) await setCurrentSemester(sub.semesterId);
    }
  }

  await loadState();
  if (seq !== renderSeq) return;

  renderSidebar(activeSubjectId, route.name);

  const view = $('#view');
  const update = async () => {
    disposeView?.();
    disposeView = null;
    disposeViewer();

    if (route.name === 'graph') {
      const cleanup = await graphView(view);
      if (cleanup) disposeView = cleanup;
    } else if (route.name === 'settings') {
      await settingsView(view);
    } else if (route.name === 'subject') {
      const cleanup = await subjectView(view, route.id);
      if (cleanup) disposeView = cleanup;
    } else if (route.name === 'item') {
      const cleanup = await itemView(view, route.id);
      if (cleanup) disposeView = cleanup;
    } else {
      await homeView(view);
    }
    view.scrollTop = 0;
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const focusHeading = () => {
    if (!withTransition) return;
    const heading = view.querySelector<HTMLElement>('h1.page-title') ?? view;
    heading.focus({ preventScroll: true });
  };

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (withTransition && !reduced && 'startViewTransition' in document) {
    const transition = document.startViewTransition(update);
    transition.finished.finally(focusHeading);
  } else {
    await update();
    focusHeading();
  }
}

async function boot() {
  initTheme();
  try {
    playEntranceSplash();
  } catch {
    document.getElementById('tatu-splash')?.remove();
  }
  const ornHost = document.getElementById('theme-ornaments');
  if (ornHost) mountThemeOrnaments(ornHost);
  await ensureLibraryReady();
  initSidebar();

  if (!isTauri()) {
    // No navegador, pede armazenamento persistente e registra o PWA.
    navigator.storage?.persist?.().catch(() => {});
    registerSW({ immediate: true });
  }

  window.addEventListener('hashchange', () => { void render(true); });
  window.addEventListener('wf:changed', () => { void render(false); });

  await render(false);

  if (isTauri()) {
    try {
      const untracked = await listUntrackedRootFolders();
      if (untracked.length) {
        const res = await adoptRootFoldersDialog(untracked, state.currentSemesterId);
        if (res && res.adopted > 0) {
          toast(
            `${res.adopted} ${res.adopted === 1 ? 'pasta alocada' : 'pastas alocadas'}${res.filesIndexed ? ` (${res.filesIndexed} ${res.filesIndexed === 1 ? 'arquivo indexado' : 'arquivos indexados'})` : ''}`,
          );
          notifyChanged();
        }
      }
    } catch {
      /* ignora falha silenciosamente no boot */
    }
  }
}

boot().catch((err) => {
  document.getElementById('tatu-splash')?.remove();
  const appEl = document.querySelector<HTMLElement>('.app');
  if (appEl) appEl.hidden = false;
  const view = document.getElementById('view');
  const msg = err instanceof Error ? err.message : String(err);
  if (view) {
    view.innerHTML = `
      <section class="empty-card">
        <h2>Erro ao inicializar o TatuNotes</h2>
        <p>${esc(msg)}</p>
        <button type="button" class="btn primary" onclick="location.reload()">Tentar novamente</button>
      </section>`;
  }
});
