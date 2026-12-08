// Camada de metadados: Tauri SQLite no desktop, IndexedDB como fallback web.
import { invoke, isTauri } from './tauri';

export type ItemKind = 'pdf' | 'image' | 'youtube' | 'markdown' | 'code';

export interface Semester {
  id: string;
  name: string;
  folderName?: string;
  createdAt: number;
}

export interface Subject {
  id: string;
  semesterId: string;
  name: string;
  folderName?: string;
  color: string;
  icon: string;
  keywords?: string[];
  createdAt: number;
}

export interface Item {
  id: string;
  subjectId: string;
  kind: ItemKind;
  name: string;
  tags: string[];
  createdAt: number;
  mime?: string;
  size?: number;
  sha256?: string;
  relPath?: string;
  youtubeId?: string;
  hasThumb: boolean;
  notes?: string;
}

type StoreName = 'semesters' | 'subjects' | 'items' | 'meta' | 'blobs';

const DB_NAME = 'webfacul';
const DB_VERSION = 1;
let dbPromise: Promise<IDBDatabase> | null = null;

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Transação abortada'));
  });
}

export function openDB(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const open = indexedDB.open(DB_NAME, DB_VERSION);
    open.onupgradeneeded = () => {
      const db = open.result;
      db.createObjectStore('semesters', { keyPath: 'id' });
      db.createObjectStore('subjects', { keyPath: 'id' }).createIndex('semesterId', 'semesterId');
      db.createObjectStore('items', { keyPath: 'id' }).createIndex('subjectId', 'subjectId');
      db.createObjectStore('meta');
      db.createObjectStore('blobs');
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  return dbPromise;
}

async function store(name: StoreName, mode: IDBTransactionMode = 'readonly') {
  const db = await openDB();
  return db.transaction(name, mode).objectStore(name);
}

export async function getAll<T>(name: StoreName): Promise<T[]> {
  return req((await store(name)).getAll()) as Promise<T[]>;
}

export async function get<T>(name: StoreName, key: string): Promise<T | undefined> {
  if (isTauri()) {
    if (name === 'semesters') return (await invoke<Semester | null>('get_semester', { id: key })) as T | undefined ?? undefined;
    if (name === 'subjects') return (await invoke<Subject | null>('get_subject', { id: key })) as T | undefined ?? undefined;
    if (name === 'items') return (await invoke<Item | null>('get_item', { id: key })) as T | undefined ?? undefined;
  }
  return req((await store(name)).get(key)) as Promise<T | undefined>;
}

export async function put(name: StoreName, value: unknown, key?: string): Promise<void> {
  const s = await store(name, 'readwrite');
  await req(key === undefined ? s.put(value) : s.put(value, key));
}

export async function del(name: StoreName, key: string): Promise<void> {
  await req((await store(name, 'readwrite')).delete(key));
}

export async function byIndex<T>(name: 'subjects' | 'items', index: string, value: string): Promise<T[]> {
  return req((await store(name)).index(index).getAll(value)) as Promise<T[]>;
}

export async function clearAll(): Promise<void> {
  const db = await openDB();
  const names: StoreName[] = ['semesters', 'subjects', 'items', 'meta', 'blobs'];
  const tx = db.transaction(names, 'readwrite');
  names.forEach((n) => tx.objectStore(n).clear());
  await txDone(tx);
}

export const uid = () => crypto.randomUUID();

// ---------- Preferências ----------
export async function getMeta<T>(key: string): Promise<T | undefined> {
  if (isTauri()) {
    const v = await invoke<string | null>('get_meta', { key });
    return (v ?? undefined) as T | undefined;
  }
  return get<T>('meta', key);
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  if (isTauri()) {
    await invoke('set_meta', { key, value: value == null ? null : String(value) });
    return;
  }
  await put('meta', value, key);
}

// ---------- Consultas de domínio ----------
export async function listSemesters(): Promise<Semester[]> {
  if (isTauri()) return invoke<Semester[]>('list_semesters');
  const all = await getAll<Semester>('semesters');
  return all.sort((a, b) => a.createdAt - b.createdAt);
}

export async function listSubjects(semesterId: string): Promise<Subject[]> {
  if (isTauri()) return invoke<Subject[]>('list_subjects', { semesterId });
  const all = await byIndex<Subject>('subjects', 'semesterId', semesterId);
  return all.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

export async function listItems(subjectId: string): Promise<Item[]> {
  if (isTauri()) return invoke<Item[]>('list_items', { subjectId });
  const all = await byIndex<Item>('items', 'subjectId', subjectId);
  return all.sort((a, b) => b.createdAt - a.createdAt);
}

export async function countItemsInSemester(semesterId: string): Promise<number> {
  if (isTauri()) return invoke<number>('count_items_in_semester', { semesterId });
  const subs = await listSubjects(semesterId);
  const counts = await Promise.all(subs.map((s) => listItems(s.id).then((i) => i.length)));
  return counts.reduce((a, b) => a + b, 0);
}

// ---------- Recentes ----------
const RECENT_KEY = 'recent';
const RECENT_MAX = 7;

export async function pushRecent(itemId: string): Promise<void> {
  if (isTauri()) {
    await invoke('push_recent', { itemId });
    return;
  }
  const list = ((await getMeta<string[]>(RECENT_KEY)) ?? []).filter((id) => id !== itemId);
  list.unshift(itemId);
  await setMeta(RECENT_KEY, list.slice(0, RECENT_MAX));
}

export async function getRecent(): Promise<Item[]> {
  if (isTauri()) return invoke<Item[]>('get_recent');
  const ids = (await getMeta<string[]>(RECENT_KEY)) ?? [];
  const items = await Promise.all(ids.map((id) => get<Item>('items', id)));
  return items.filter((i): i is Item => !!i);
}

export async function removeRecent(itemIds: string[]): Promise<void> {
  if (isTauri()) return;
  const list = ((await getMeta<string[]>(RECENT_KEY)) ?? []).filter((id) => !itemIds.includes(id));
  await setMeta(RECENT_KEY, list);
}
