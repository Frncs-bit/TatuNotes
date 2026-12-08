// Breadcrumb "Semestre › Matéria › Item".
import { type Item, type Semester, type Subject, get } from '../db';
import { setCurrentSemester, notifyChanged } from '../state';
import { esc } from './dom';
import { icon } from './icons';

export interface Trail {
  semester?: Semester;
  subject?: Subject;
  item?: Item;
}

export async function trailFor(item?: Item, subject?: Subject): Promise<Trail> {
  const sub = subject ?? (item ? await get<Subject>('subjects', item.subjectId) : undefined);
  const sem = sub ? await get<Semester>('semesters', sub.semesterId) : undefined;
  return { semester: sem, subject: sub, item };
}

export function breadcrumbHTML(t: Trail, linkLast = false): string {
  const parts: string[] = [];
  if (t.semester) parts.push(`<li><button type="button" class="crumb" data-semester="${t.semester.id}">${esc(t.semester.name)}</button></li>`);
  if (t.subject) {
    const last = !t.item;
    parts.push(last && !linkLast
      ? `<li><span class="crumb" aria-current="page">${esc(t.subject.name)}</span></li>`
      : `<li><a class="crumb" href="#/m/${t.subject.id}" style="--subject:${t.subject.color}">${esc(t.subject.name)}</a></li>`);
  }
  if (t.item) {
    parts.push(linkLast
      ? `<li><a class="crumb crumb-item" href="#/i/${t.item.id}">${esc(t.item.name)}</a></li>`
      : `<li><span class="crumb crumb-item" aria-current="page">${esc(t.item.name)}</span></li>`);
  }
  const sep = `<span class="crumb-sep" aria-hidden="true">${icon.chevron}</span>`;
  return `<nav class="breadcrumb" aria-label="Endereço"><ol>${parts.join(sep)}</ol></nav>`;
}

/** Clicar no semestre do breadcrumb o seleciona na barra lateral. */
export function wireBreadcrumb(root: HTMLElement) {
  root.querySelectorAll<HTMLButtonElement>('[data-semester]').forEach((b) =>
    b.addEventListener('click', async () => {
      await setCurrentSemester(b.dataset.semester!);
      notifyChanged();
      document.getElementById('drawer-open')?.click();
    }));
}
