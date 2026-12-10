// Operações de domínio: Tauri Rust (disco + SQLite) no desktop; IndexedDB/OPFS na web.
import {
  type Item, type Semester, type Subject,
  del, get, listItems, listSubjects, put, removeRecent, uid, getMeta, setMeta,
} from './db';
import { deleteBlob, fileKey, loadBlob, revokeURL, saveBlob, thumbKey } from './files';
import { imageThumbnail, pdfThumbnail } from './pdf';
import {
  adoptRootFolder as tauriAdoptRootFolder,
  type AdoptFolderReport,
  analyzeFileBatch as tauriAnalyzeFileBatch,
  analyzeFolder as tauriAnalyzeFolder,
  type BatchScanResult,
  type BatchUndoReport,
  type BatchUndoRequest,
  type CatalogSubjectPatch,
  type CatalogSummary,
  exportCatalogJson as tauriExportCatalogJson,
  type FolderScanListing,
  getKnowledgeGraph as tauriGetKnowledgeGraph,
  importCatalogJson as tauriImportCatalogJson,
  invoke,
  isTauri,
  type KnowledgeGraphData,
  listUntrackedRootFolders as tauriListUntrackedRootFolders,
  type ParseSuggestion,
  resetCatalog as tauriResetCatalog,
  scanFolder as tauriScanFolder,
  type SyncReport,
  undoBatchAction as tauriUndoBatchAction,
  type UntrackedFolder,
  upsertCatalogSubject as tauriUpsertCatalogSubject,
} from './tauri';
import { ytTitle } from './youtube';

export const ACCEPT = 'application/pdf,image/*,.md,.markdown,.txt,.py,.c,.h,.cpp,.cc,.cxx,.hpp,.java,.js,.mjs,.cjs,.ts,.sql,.json,.tex,.latex,.bib';

const CODE_EXTS = new Set(['txt', 'py', 'c', 'h', 'cpp', 'cc', 'cxx', 'hpp', 'hh', 'java', 'js', 'mjs', 'cjs', 'ts', 'sql', 'json', 'tex', 'latex', 'bib']);

export function kindOf(file: File): 'pdf' | 'image' | 'markdown' | 'code' | null {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (file.type === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (file.type.startsWith('image/')) return 'image';
  if (ext === 'md' || ext === 'markdown' || file.type === 'text/markdown') return 'markdown';
  if (CODE_EXTS.has(ext) || file.type.startsWith('text/') || file.type === 'application/json') return 'code';
  return null;
}

const stripExt = (name: string) => name.replace(/\.[^.]+$/, '');

// ---------- Semestres ----------
export async function createSemester(name: string): Promise<Semester> {
  if (isTauri()) return invoke<Semester>('create_semester', { name: name.trim() });
  const s: Semester = { id: uid(), name: name.trim(), createdAt: Date.now() };
  await put('semesters', s);
  return s;
}

export async function renameSemester(id: string, name: string) {
  if (isTauri()) {
    await invoke('rename_semester', { id, name: name.trim() });
    return;
  }
  const s = await get<Semester>('semesters', id);
  if (s) await put('semesters', { ...s, name: name.trim() });
}

export async function deleteSemester(id: string) {
  if (isTauri()) {
    await invoke('delete_semester', { id });
    return;
  }
  for (const sub of await listSubjects(id)) await deleteSubject(sub.id);
  await del('semesters', id);
  if ((await getMeta<string>('currentSemester')) === id) await setMeta('currentSemester', null);
}

// ---------- Matérias ----------
export async function createSubject(
  semesterId: string,
  name: string,
  color: string,
  icon: string,
  keywords: string[] = [],
): Promise<Subject> {
  if (isTauri()) {
    return invoke<Subject>('create_subject', { semesterId, name: name.trim(), color, icon, keywords });
  }
  const s: Subject = { id: uid(), semesterId, name: name.trim(), color, icon, keywords, createdAt: Date.now() };
  await put('subjects', s);
  return s;
}

export async function updateSubject(s: Subject) {
  if (isTauri()) {
    await invoke('update_subject', {
      id: s.id,
      name: s.name.trim(),
      color: s.color,
      icon: s.icon,
      keywords: s.keywords ?? [],
    });
    return;
  }
  await put('subjects', s);
}

export async function deleteSubject(id: string) {
  if (isTauri()) {
    await invoke('delete_subject', { id });
    return;
  }
  const items = await listItems(id);
  for (const it of items) await deleteItem(it.id, false);
  await removeRecent(items.map((i) => i.id));
  await del('subjects', id);
}

// ---------- Itens ----------
async function generateAndSaveThumb(item: Item, blob: Blob) {
  if (item.kind !== 'pdf' && item.kind !== 'image') return;
  const thumb = item.kind === 'pdf' ? await pdfThumbnail(blob) : await imageThumbnail(blob);
  if (thumb) {
    await saveBlob(thumbKey(item.id), thumb);
    item.hasThumb = true;
  }
}

export async function addFile(subjectId: string, file: File, tags: string[] = []): Promise<Item | null> {
  const kind = kindOf(file);
  if (!kind) return null;

  if (isTauri()) {
    const bytes = Array.from(new Uint8Array(await file.arrayBuffer()));
    const item = await invoke<Item>('add_file_from_bytes', {
      subjectId,
      fileName: file.name,
      mimeHint: file.type || null,
      bytes,
      tags,
    });
    await generateAndSaveThumb(item, file);
    return item;
  }

  const item: Item = {
    id: uid(), subjectId, kind,
    name: stripExt(file.name) || 'Sem nome',
    tags, createdAt: Date.now(),
    mime: file.type || (kind === 'pdf' ? 'application/pdf' : 'application/octet-stream'),
    size: file.size, hasThumb: false,
  };
  await saveBlob(fileKey(item.id), file);
  await generateAndSaveThumb(item, file);
  await put('items', item);
  return item;
}

export async function addFileFromPath(
  subjectId: string,
  sourcePath: string,
  opts: { moveFile?: boolean; customName?: string; tags?: string[] } = {},
): Promise<Item> {
  const item = await invoke<Item>('add_file_from_path', {
    subjectId,
    sourcePath,
    moveFile: !!opts.moveFile,
    customName: opts.customName?.trim() || null,
    tags: opts.tags ?? [],
  });
  const blob = await loadBlob(fileKey(item.id));
  if (blob) await generateAndSaveThumb(item, blob);
  return item;
}

export async function analyzeFile(semesterId: string, filePath: string): Promise<ParseSuggestion> {
  return invoke<ParseSuggestion>('analyze_file', { semesterId, filePath });
}

export async function analyzeFileBatch(semesterId: string, filePath: string): Promise<ParseSuggestion> {
  return tauriAnalyzeFileBatch(semesterId, filePath);
}

export async function scanFolder(semesterId: string, folderPath: string, recursive = false): Promise<FolderScanListing> {
  return tauriScanFolder(semesterId, folderPath, recursive);
}

export async function undoBatchAction(request: BatchUndoRequest): Promise<BatchUndoReport> {
  return tauriUndoBatchAction(request);
}

export async function listUntrackedRootFolders(): Promise<UntrackedFolder[]> {
  if (!isTauri()) return [];
  return tauriListUntrackedRootFolders();
}

export async function adoptRootFolder(folderName: string, semesterId: string | null): Promise<AdoptFolderReport> {
  return tauriAdoptRootFolder(folderName, semesterId);
}

export async function getKnowledgeGraph(): Promise<KnowledgeGraphData> {
  return tauriGetKnowledgeGraph();
}

export async function upsertCatalogSubject(patch: CatalogSubjectPatch): Promise<CatalogSummary> {
  return tauriUpsertCatalogSubject(patch);
}

export async function exportCatalogJson(): Promise<string> {
  return tauriExportCatalogJson();
}

export async function importCatalogJson(rawJson: string): Promise<CatalogSummary> {
  return tauriImportCatalogJson(rawJson);
}

export async function resetCatalog(): Promise<CatalogSummary> {
  return tauriResetCatalog();
}

export async function analyzeFolder(semesterId: string, folderPath: string, recursive = false): Promise<BatchScanResult> {
  return tauriAnalyzeFolder(semesterId, folderPath, recursive);
}

export async function addYouTube(subjectId: string, youtubeId: string, name?: string): Promise<Item> {
  const title = name?.trim() || (await ytTitle(youtubeId)) || 'Vídeo do YouTube';
  if (isTauri()) {
    return invoke<Item>('add_youtube', { subjectId, youtubeId, name: title });
  }
  const item: Item = {
    id: uid(), subjectId, kind: 'youtube',
    name: title,
    tags: [], createdAt: Date.now(), youtubeId, hasThumb: false,
  };
  await put('items', item);
  return item;
}

export async function createMarkdownNote(
  subjectId: string,
  name: string,
  content = '',
  tags: string[] = [],
): Promise<Item> {
  if (isTauri()) {
    return invoke<Item>('create_markdown_note', { subjectId, name: name.trim(), content, tags });
  }
  const clean = name.trim() || 'Nova nota';
  const item: Item = {
    id: uid(),
    subjectId,
    kind: 'markdown',
    name: clean.replace(/\.md$/i, ''),
    tags,
    createdAt: Date.now(),
    mime: 'text/markdown',
    size: new Blob([content]).size,
    hasThumb: false,
    notes: '',
  };
  await saveBlob(fileKey(item.id), new Blob([content], { type: 'text/markdown' }));
  await put('items', item);
  return item;
}

export async function readItemText(itemId: string): Promise<string> {
  if (isTauri()) return invoke<string>('read_item_text', { itemId });
  const blob = await loadBlob(fileKey(itemId));
  return blob ? blob.text() : '';
}

export async function readItemSnippet(itemId: string, maxBytes = 650): Promise<string> {
  if (isTauri()) return invoke<string>('read_item_snippet', { itemId, maxBytes });
  const txt = await readItemText(itemId);
  return txt.slice(0, maxBytes);
}

export async function syncSubjectFolder(subjectId: string): Promise<SyncReport> {
  if (!isTauri()) return { added: 0, removed: 0 };
  return invoke<SyncReport>('sync_subject_folder', { subjectId });
}

export async function saveItemText(itemId: string, content: string): Promise<void> {
  if (isTauri()) {
    await invoke('save_item_text', { itemId, content });
    return;
  }
  await saveBlob(fileKey(itemId), new Blob([content], { type: 'text/markdown' }));
}

export async function saveItemNotes(itemId: string, notes: string): Promise<void> {
  if (isTauri()) {
    await invoke('save_item_notes', { itemId, notes });
    return;
  }
  const it = await get<Item>('items', itemId);
  if (it) await put('items', { ...it, notes });
}

export async function updateItem(item: Item) {
  if (isTauri()) {
    await invoke('update_item', {
      id: item.id,
      name: item.name.trim(),
      tags: item.tags,
      subjectId: item.subjectId,
    });
    return;
  }
  await put('items', item);
}

export async function deleteItem(id: string, cleanRecent = true) {
  if (isTauri()) {
    await invoke('delete_item', { id });
    return;
  }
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
