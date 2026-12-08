// Camada de metadados em IndexedDB (semestres, matérias, itens, preferências).

export type ItemKind = 'pdf' | 'image' | 'youtube';

export interface Semester {
  id: string;
  name: string;
  createdAt: number;
}

export interface Subject {
  id: string;
  semesterId: string;
  name: string;
  color: string;
  icon: string;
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
  youtubeId?: string;
  hasThumb: boolean;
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
export const getMeta = <T>(key: string) => get<T>('meta', key);
export const setMeta = (key: string, value: unknown) => put('meta', value, key);

// ---------- Consultas de domínio ----------
export async function listSemesters(): Promise<Semester[]> {
  const all = await getAll<Semester>('semesters');
  return all.sort((a, b) => a.createdAt - b.createdAt);
}

export async function listSubjects(semesterId: string): Promise<Subject[]> {
  const all = await byIndex<Subject>('subjects', 'semesterId', semesterId);
  return all.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

export async function listItems(subjectId: string): Promise<Item[]> {
  const all = await byIndex<Item>('items', 'subjectId', subjectId);
  return all.sort((a, b) => b.createdAt - a.createdAt);
}

export async function countItemsInSemester(semesterId: string): Promise<number> {
  const subs = await listSubjects(semesterId);
  const counts = await Promise.all(subs.map((s) => listItems(s.id).then((i) => i.length)));
  return counts.reduce((a, b) => a + b, 0);
}

// ---------- Recentes ----------
const RECENT_KEY = 'recent';
const RECENT_MAX = 7;

export async function pushRecent(itemId: string): Promise<void> {
  const list = ((await getMeta<string[]>(RECENT_KEY)) ?? []).filter((id) => id !== itemId);
  list.unshift(itemId);
  await setMeta(RECENT_KEY, list.slice(0, RECENT_MAX));
}

export async function getRecent(): Promise<Item[]> {
  const ids = (await getMeta<string[]>(RECENT_KEY)) ?? [];
  const items = await Promise.all(ids.map((id) => get<Item>('items', id)));
  return items.filter((i): i is Item => !!i);
}

export async function removeRecent(itemIds: string[]): Promise<void> {
  const list = ((await getMeta<string[]>(RECENT_KEY)) ?? []).filter((id) => !itemIds.includes(id));
  await setMeta(RECENT_KEY, list);
}
