// Sidebar (PC) que vira drawer deslizante (celular).
// Padrão "drawer que também é sidebar": popover="manual" + role="dialog" só no modo drawer,
// gesto de arrastar via scroll-snap nativo, estado via IntersectionObserver.
import { state, setCurrentSemester, notifyChanged, currentSemester } from '../state';
import { $, esc } from './dom';
import { icon, natureIcon } from './icons';
import { editSemesterDialog, newSemesterDialog, newSubjectDialog } from './forms';
import { toast } from './dom';

const mq = window.matchMedia('(max-width: 899.98px)');
const drawer = () => $('#sidebar');
const scroller = () => $('#sidebar .Drawer-scroller');
const sheet = () => $('#sidebar .Drawer-sheet');
const openBtn = () => $<HTMLButtonElement>('#drawer-open');
const mainCol = () => $('.main-col');

const isDrawerMode = () => mq.matches;
const isOpen = () => drawer().hasAttribute('aria-modal');

function applyMode() {
  const d = drawer();
  if (isDrawerMode()) {
    d.setAttribute('popover', 'manual');
    d.setAttribute('role', 'dialog');
  } else {
    if (isOpen()) finishClose(false);
    if (d.matches(':popover-open')) d.hidePopover();
    d.removeAttribute('popover');
    d.removeAttribute('role');
  }
}

export async function openDrawer() {
  if (!isDrawerMode()) return;
  const d = drawer();
  d.showPopover();
  mainCol().inert = true;
  d.setAttribute('aria-modal', 'true');
  openBtn().setAttribute('aria-expanded', 'true');
  if (!CSS.supports('scroll-initial-target', 'nearest')) {
    scroller().scrollTo({ left: scroller().offsetWidth, behavior: 'instant' });
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  }
  scroller().scrollTo({ left: 0, behavior: 'auto' });
  $<HTMLButtonElement>('#drawer-close').focus({ preventScroll: true });
}

export function closeDrawer() {
  if (!isDrawerMode() || !isOpen()) return;
  scroller().scrollTo({ left: scroller().offsetWidth, behavior: 'auto' });
}

function finishClose(restoreFocus = true) {
  const d = drawer();
  if (!d.hasAttribute('aria-modal')) return;
  if (d.matches(':popover-open')) d.hidePopover();
  mainCol().inert = false;
  d.removeAttribute('aria-modal');
  openBtn().setAttribute('aria-expanded', 'false');
  if (restoreFocus && isDrawerMode()) openBtn().focus();
}

function setupDrawer() {
  applyMode();
  mq.addEventListener('change', applyMode);

  openBtn().innerHTML = icon.menu;
  $('#drawer-close').innerHTML = icon.close;
  openBtn().addEventListener('click', openDrawer);
  $('#drawer-close').addEventListener('click', closeDrawer);

  // Toque na área escurecida fora da folha fecha.
  drawer().addEventListener('click', (e) => {
    if (isDrawerMode() && !sheet().contains(e.target as Node)) closeDrawer();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen() && !document.querySelector('dialog[open]')) closeDrawer();
  });

  const threshold = Math.min(0.5, Math.max(0.001, 1 / Math.max(1, window.innerWidth)));
  new IntersectionObserver(
    (entries) => {
      const entry = entries.at(-1)!;
      if (entry.intersectionRatio < threshold) finishClose();
    },
    { root: drawer(), threshold: [threshold, 1] },
  ).observe(sheet());

  if (!CSS.supports('animation-timeline: scroll()')) {
    scroller().addEventListener('scroll', () => {
      const ratio = 1 - scroller().scrollLeft / sheet().offsetWidth;
      drawer().style.setProperty('--drawer-backdrop', String(Math.max(0, Math.min(1, ratio))));
    });
  }

  // Navegar fecha o drawer.
  sheet().addEventListener('click', (e) => {
    if ((e.target as Element).closest('a[href]')) closeDrawer();
  });
}

function setupControls() {
  document.querySelectorAll<HTMLElement>('[data-icon]').forEach((el) => {
    const key = el.dataset.icon as keyof typeof icon;
    if (key === 'tatu') {
      el.innerHTML = icon.tatu;
      el.removeAttribute('data-icon');
    } else {
      el.outerHTML = icon[key] ?? '';
    }
  });
  $('#semester-add').innerHTML = icon.plus;
  $('#semester-edit').innerHTML = icon.edit;
  $('#subject-add').innerHTML = icon.plus;

  // Botão de recolher/expandir sidebar no desktop (rail compacto)
  const appEl = $('.app');
  const toggleBtn = $<HTMLButtonElement>('#sidebar-toggle');
  const syncCollapse = (collapsed: boolean) => {
    appEl.classList.toggle('is-collapsed', collapsed);
    toggleBtn.innerHTML = collapsed ? icon.sidebarExpand : icon.sidebarCollapse;
    toggleBtn.setAttribute('aria-expanded', String(!collapsed));
    const label = collapsed ? 'Expandir barra lateral' : 'Recolher barra lateral';
    toggleBtn.setAttribute('aria-label', label);
    toggleBtn.title = label;
  };
  syncCollapse(localStorage.getItem('tatunotes-sidebar-collapsed') === '1');
  toggleBtn.addEventListener('click', () => {
    const next = !appEl.classList.contains('is-collapsed');
    localStorage.setItem('tatunotes-sidebar-collapsed', next ? '1' : '0');
    syncCollapse(next);
  });

  $<HTMLSelectElement>('#semester-select').addEventListener('change', async (e) => {
    await setCurrentSemester((e.target as HTMLSelectElement).value);
    notifyChanged();
  });

  $('#semester-add').addEventListener('click', async () => {
    const s = await newSemesterDialog();
    if (!s) return;
    await setCurrentSemester(s.id);
    toast(`Semestre “${s.name}” criado`);
    notifyChanged();
  });

  $('#semester-edit').addEventListener('click', async () => {
    const sem = currentSemester();
    if (!sem) return;
    const r = await editSemesterDialog(sem);
    if (r === 'deleted') {
      toast('Semestre excluído');
      if (location.hash.startsWith('#/m/') || location.hash.startsWith('#/i/')) location.hash = '#/';
    }
    if (r) notifyChanged();
  });

  $('#subject-add').addEventListener('click', async () => {
    let semId = state.currentSemesterId;
    if (!semId) {
      const s = await newSemesterDialog();
      if (!s) return;
      await setCurrentSemester(s.id);
      semId = s.id;
    }
    const sub = await newSubjectDialog(semId);
    if (!sub) return notifyChanged();
    toast(`Matéria “${sub.name}” criada`);
    closeDrawer();
    location.hash = `#/m/${sub.id}`;
    notifyChanged();
  });
}

export function initSidebar() {
  setupControls();
  setupDrawer();
}

export function renderSidebar(activeSubjectId: string | null, route: string) {
  const sel = $<HTMLSelectElement>('#semester-select');
  sel.innerHTML = state.semesters.length
    ? state.semesters.map((s) => `<option value="${s.id}" ${s.id === state.currentSemesterId ? 'selected' : ''}>${esc(s.name)}</option>`).join('')
    : '<option value="">Nenhum semestre</option>';
  sel.disabled = !state.semesters.length;
  $<HTMLButtonElement>('#semester-edit').disabled = !state.currentSemesterId;

  const list = $('#subject-list');
  if (!state.currentSemesterId) {
    list.innerHTML = `<li class="subject-empty">Crie um semestre para começar.</li>`;
  } else if (!state.subjects.length) {
    list.innerHTML = `<li class="subject-empty">Nenhuma matéria ainda.<br><button type="button" class="link-btn" id="subject-add-inline">Adicionar matéria</button></li>`;
    $('#subject-add-inline').addEventListener('click', () => $('#subject-add').click());
  } else {
    list.innerHTML = state.subjects.map((s) => `
      <li>
        <a href="#/m/${s.id}" class="subject-link" title="${esc(s.name)}" style="--subject:${s.color}" ${s.id === activeSubjectId ? 'aria-current="page"' : ''}>
          <span class="subject-chip">${natureIcon(s.icon)}</span>
          <span class="truncate subject-name">${esc(s.name)}</span>
          <span class="count" aria-label="${state.counts.get(s.id) ?? 0} itens">${state.counts.get(s.id) ?? 0}</span>
        </a>
      </li>`).join('');
  }

  document.querySelectorAll<HTMLAnchorElement>('.nav-link').forEach((a) => {
    if (a.dataset.route === route) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
}
