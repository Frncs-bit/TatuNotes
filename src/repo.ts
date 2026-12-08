// Operações de domínio que combinam metadados (IndexedDB) e binários (OPFS/IDB).
import {
  type Item, type Semester, type Subject,
  del, get, listItems, listSubjects, put, removeRecent, uid, getMeta, setMeta,
} from './db';
import { deleteBlob, fileKey, revokeURL, saveBlob, thumbKey } from './files';
import { imageThumbnail, pdfThumbnail } from './pdf';
import { ytTitle } from './youtube';

export const ACCEPT = 'application/pdf,image/*';

export function kindOf(file: File): 'pdf' | 'image' | null {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) return 'pdf';
  if (file.type.startsWith('image/')) return 'image';
  return null;
}

const stripExt = (name: string) => name.replace(/\.[^.]+$/, '');

// ---------- Semestres ----------
export async function createSemester(name: string): Promise<Semester> {
  const s: Semester = { id: uid(), name: name.trim(), createdAt: Date.now() };
  await put('semesters', s);
  return s;
}

export async function renameSemester(id: string, name: string) {
  const s = await get<Semester>('semesters', id);
  if (s) await put('semesters', { ...s, name: name.trim() });
}

export async function deleteSemester(id: string) {
  for (const sub of await listSubjects(id)) await deleteSubject(sub.id);
  await del('semesters', id);
  if ((await getMeta<string>('currentSemester')) === id) await setMeta('currentSemester', null);
}

// ---------- Matérias ----------
export async function createSubject(semesterId: string, name: string, color: string, icon: string): Promise<Subject> {
  const s: Subject = { id: uid(), semesterId, name: name.trim(), color, icon, createdAt: Date.now() };
  await put('subjects', s);
  return s;
}

export async function updateSubject(s: Subject) {
  await put('subjects', s);
}

export async function deleteSubject(id: string) {
  const items = await listItems(id);
  for (const it of items) await deleteItem(it.id, false);
  await removeRecent(items.map((i) => i.id));
  await del('subjects', id);
}

// ---------- Itens ----------
export async function addFile(subjectId: string, file: File): Promise<Item | null> {
  const kind = kindOf(file);
  if (!kind) return null;
  const item: Item = {
    id: uid(), subjectId, kind,
    name: stripExt(file.name) || 'Sem nome',
    tags: [], createdAt: Date.now(),
    mime: file.type || (kind === 'pdf' ? 'application/pdf' : 'application/octet-stream'),
    size: file.size, hasThumb: false,
  };
  await saveBlob(fileKey(item.id), file);
  const thumb = kind === 'pdf' ? await pdfThumbnail(file) : await imageThumbnail(file);
  if (thumb) {
    await saveBlob(thumbKey(item.id), thumb);
    item.hasThumb = true;
  }
  await put('items', item);
  return item;
}

export async function addYouTube(subjectId: string, youtubeId: string, name?: string): Promise<Item> {
  const item: Item = {
    id: uid(), subjectId, kind: 'youtube',
    name: name?.trim() || (await ytTitle(youtubeId)) || 'Vídeo do YouTube',
    tags: [], createdAt: Date.now(), youtubeId, hasThumb: false,
  };
  await put('items', item);
  return item;
}

export async function updateItem(item: Item) {
  await put('items', item);
}

export async function deleteItem(id: string, cleanRecent = true) {
  await deleteBlob(fileKey(id));
  await deleteBlob(thumbKey(id));
  revokeURL(fileKey(id));
  revokeURL(thumbKey(id));
  await del('items', id);
  if (cleanRecent) await removeRecent([id]);
}

export function normalizeTags(raw: string): string[] {
  const seen = new Set<string>();
  return raw
    .split(',')
    .map((t) => t.trim())
    .filter((t) => t && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase()));
}
