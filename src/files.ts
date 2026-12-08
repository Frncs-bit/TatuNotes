// Armazenamento de binários: Tauri filesystem/asset protocol no desktop; OPFS/IDB na web.
import { del, get, getMeta, put, setMeta } from './db';
import { convertFileSrc, invoke, isTauri } from './tauri';

type Backend = 'opfs' | 'idb';
let backendPromise: Promise<Backend> | null = null;

async function detectBackend(): Promise<Backend> {
  const saved = await getMeta<Backend>('blobBackend');
  if (saved) return saved;
  let chosen: Backend = 'idb';
  try {
    const root = await navigator.storage.getDirectory();
    const h = await root.getFileHandle('__probe', { create: true });
    const w = await (h as FileSystemFileHandle).createWritable();
    await w.write(new Blob(['ok']));
    await w.close();
    await root.removeEntry('__probe');
    chosen = 'opfs';
  } catch {
    chosen = 'idb';
  }
  await setMeta('blobBackend', chosen);
  return chosen;
}

const backend = () => (backendPromise ??= detectBackend());

export async function saveBlob(key: string, blob: Blob): Promise<void> {
  if (isTauri()) {
    if (key.startsWith('thumb-')) {
      const itemId = key.slice(6);
      const bytes = Array.from(new Uint8Array(await blob.arrayBuffer()));
      await invoke('save_thumb', { itemId, bytes });
    }
    return;
  }
  if ((await backend()) === 'opfs') {
    const root = await navigator.storage.getDirectory();
    const h = await root.getFileHandle(key, { create: true });
    const w = await h.createWritable();
    await w.write(blob);
    await w.close();
  } else {
    await put('blobs', blob, key);
  }
}

export async function loadBlob(key: string): Promise<Blob | undefined> {
  if (isTauri()) {
    if (!key.startsWith('file-')) return undefined;
    const itemId = key.slice(5);
    try {
      const bytes = await invoke<number[]>('read_item_bytes', { itemId });
      return new Blob([new Uint8Array(bytes)]);
    } catch {
      return undefined;
    }
  }
  if ((await backend()) === 'opfs') {
    try {
      const root = await navigator.storage.getDirectory();
      const h = await root.getFileHandle(key);
      return await h.getFile();
    } catch {
      return undefined;
    }
  }
  return get<Blob>('blobs', key);
}

export async function deleteBlob(key: string): Promise<void> {
  if (isTauri()) return;
  if ((await backend()) === 'opfs') {
    try {
      const root = await navigator.storage.getDirectory();
      await root.removeEntry(key);
    } catch {
      /* já não existe */
    }
  } else {
    await del('blobs', key);
  }
}

export async function wipeOPFS(): Promise<void> {
  if (isTauri()) return;
  try {
    const root = await navigator.storage.getDirectory();
    for await (const name of root.keys()) {
      await root.removeEntry(name, { recursive: true });
    }
  } catch {
    /* sem OPFS */
  }
  backendPromise = null;
}

export const fileKey = (itemId: string) => `file-${itemId}`;
export const thumbKey = (itemId: string) => `thumb-${itemId}`;

const urlCache = new Map<string, string>();

export async function blobURL(key: string): Promise<string | undefined> {
  if (isTauri()) {
    if (key.startsWith('file-')) {
      const p = await invoke<string | null>('resolve_item_path', { itemId: key.slice(5) });
      return p ? convertFileSrc(p) : undefined;
    }
    if (key.startsWith('thumb-')) {
      const p = await invoke<string | null>('resolve_thumb_path', { itemId: key.slice(6) });
      return p ? convertFileSrc(p) : undefined;
    }
    return undefined;
  }
  const cached = urlCache.get(key);
  if (cached) return cached;
  const blob = await loadBlob(key);
  if (!blob) return undefined;
  const url = URL.createObjectURL(blob);
  urlCache.set(key, url);
  return url;
}

export function revokeURL(key: string): void {
  const url = urlCache.get(key);
  if (url) URL.revokeObjectURL(url);
  urlCache.delete(key);
}

export function revokeAllURLs(): void {
  urlCache.forEach((u) => URL.revokeObjectURL(u));
  urlCache.clear();
}
