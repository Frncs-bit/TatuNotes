// Ponte fina com o backend Tauri 2. Mantém fallback seguro quando aberto no navegador.
import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import type { ItemKind } from './db';

export const isTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export interface LibraryStatus {
  ready: boolean;
  path: string | null;
  missing: boolean;
}

export interface SyncReport {
  added: number;
  removed: number;
}

export interface DuplicateInfo {
  itemId: string;
  itemName: string;
  subjectId: string;
  subjectName: string;
}

export interface NewSubjectSuggestion {
  code: string | null;
  name: string;
  aliases: string[];
  keywords: string[];
  color: string;
  icon: string;
  score: number;
  confident: boolean;
  reasons: string[];
}

export interface CatalogSummary {
  id: string;
  name: string;
  institution: string;
  course: string;
  subjectCount: number;
  custom: boolean;
}

export interface ParseSuggestion {
  filePath: string;
  fileName: string;
  kind: ItemKind;
  sha256: string;
  size: number;
  hasText: boolean;
  suggestedSubjectId: string | null;
  suggestedSubjectName: string | null;
  score: number;
  margin: number;
  confident: boolean;
  reasons: string[];
  duplicate: DuplicateInfo | null;
  suggestedNewSubject: NewSubjectSuggestion | null;
  suggestedNewSubjects: NewSubjectSuggestion[];
}

export interface UndoItemOp {
  itemId: string;
  sourcePath: string;
  movedFile: boolean;
}

export interface BatchUndoRequest {
  items: UndoItemOp[];
  createdSubjectIds: string[];
}

export interface BatchUndoReport {
  restoredFiles: number;
  removedItems: number;
  removedSubjects: number;
}

export interface GraphSubjectNode {
  id: string;
  code: string | null;
  name: string;
  aliases: string[];
  keywords: string[];
  keywordWeights: Record<string, number>;
  prerequisites: string[];
  color: string;
  isLocal: boolean;
  localSubjectIds: string[];
  localKeywords: string[];
  termCount: number;
  clusterGroup: number;
}

export interface GraphTermNode {
  id: string;
  stem: string;
  label: string;
  origin: 'local' | 'local_override' | 'default' | string;
  maxWeight: number;
  degree: number;
}

export interface GraphTermEdge {
  source: string;
  target: string;
  weight: number;
  origin: 'local' | 'local_override' | 'default' | string;
  rawTerm: string;
}

export interface GraphPrereqEdge {
  source: string;
  target: string;
}

export interface KnowledgeGraphData {
  subjects: GraphSubjectNode[];
  terms: GraphTermNode[];
  termEdges: GraphTermEdge[];
  prereqEdges: GraphPrereqEdge[];
  customCatalog: boolean;
}

export interface CatalogSubjectPatch {
  code: string | null;
  name: string;
  aliases: string[];
  keywords: string[];
  keywordWeights: Record<string, number>;
  prerequisites: string[];
  localSubjectIds: string[];
  localKeywords?: string[] | null;
}

export interface UntrackedFolder {
  folderName: string;
  fileCount: number;
}

export interface AdoptFolderReport {
  semesterId: string;
  subjectsAdded: number;
  filesIndexed: number;
}

export interface FolderScanListing {
  folderPath: string;
  filePaths: string[];
  skippedCount: number;
}

export interface BatchScanResult {
  folderPath: string;
  totalFiles: number;
  skippedCount: number;
  suggestions: ParseSuggestion[];
}

export { invoke, convertFileSrc };

export const scanFolder = (semesterId: string, folderPath: string, recursive = false) =>
  invoke<FolderScanListing>('scan_folder', { semesterId, folderPath, recursive });
export const analyzeFileBatch = (semesterId: string, filePath: string) =>
  invoke<ParseSuggestion>('analyze_file_batch', { semesterId, filePath });
export const undoBatchAction = (request: BatchUndoRequest) =>
  invoke<BatchUndoReport>('undo_batch_action', { request });
export const listUntrackedRootFolders = () =>
  invoke<UntrackedFolder[]>('list_untracked_root_folders');
export const adoptRootFolder = (folderName: string, semesterId: string | null) =>
  invoke<AdoptFolderReport>('adopt_root_folder', { folderName, semesterId });
export const getKnowledgeGraph = () => invoke<KnowledgeGraphData>('get_knowledge_graph');
export const upsertCatalogSubject = (patch: CatalogSubjectPatch) =>
  invoke<CatalogSummary>('upsert_catalog_subject', { patch });
export const analyzeFolder = (semesterId: string, folderPath: string, recursive = false) =>
  invoke<BatchScanResult>('analyze_folder', { semesterId, folderPath, recursive });
export const getCatalogSummary = () => invoke<CatalogSummary>('get_catalog_summary');
export const exportCatalogJson = () => invoke<string>('export_catalog_json');
export const importCatalogJson = (rawJson: string) => invoke<CatalogSummary>('import_catalog_json', { rawJson });
export const resetCatalog = () => invoke<CatalogSummary>('reset_catalog');

export async function pickFolder(title = 'Escolher pasta da biblioteca'): Promise<string | null> {
  const res = await open({ directory: true, multiple: false, title });
  return typeof res === 'string' ? res : null;
}

export async function pickDocumentFiles(title = 'Adicionar documentos'): Promise<string[]> {
  const res = await open({
    multiple: true,
    title,
    filters: [{
      name: 'Documentos, notas e código',
      extensions: ['pdf', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg', 'avif', 'md', 'markdown', 'txt', 'py', 'c', 'h', 'cpp', 'cc', 'cxx', 'hpp', 'hh', 'java', 'js', 'mjs', 'cjs', 'ts', 'sql', 'json', 'tex', 'latex', 'bib'],
    }],
  });
  if (!res) return [];
  return Array.isArray(res) ? res : [res];
}
