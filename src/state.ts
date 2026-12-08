// Estado compartilhado da navegação + notificação de mudanças.
import { type Semester, type Subject, getMeta, listItems, listSemesters, listSubjects, setMeta } from './db';

export const state = {
  semesters: [] as Semester[],
  currentSemesterId: null as string | null,
  subjects: [] as Subject[],
  counts: new Map<string, number>(),
};

export async function loadState(): Promise<void> {
  state.semesters = await listSemesters();
  let cur = await getMeta<string | null>('currentSemester');
  if (!cur || !state.semesters.some((s) => s.id === cur)) cur = state.semesters.at(-1)?.id ?? null;
  state.currentSemesterId = cur;
  state.subjects = cur ? await listSubjects(cur) : [];
  const counts = await Promise.all(state.subjects.map((s) => listItems(s.id).then((i) => [s.id, i.length] as const)));
  state.counts = new Map(counts);
}

export async function setCurrentSemester(id: string | null): Promise<void> {
  await setMeta('currentSemester', id);
}

export const currentSemester = () => state.semesters.find((s) => s.id === state.currentSemesterId) ?? null;

/** Dispara uma nova renderização de sidebar + tela atual. */
export const notifyChanged = () => window.dispatchEvent(new Event('wf:changed'));
