// Backup .zip: manifest.json com os metadados + pasta files/ com os binários.
import { strToU8, strFromU8, unzip, zip, type Zippable } from 'fflate';
import { type Item, type Semester, type Subject, getAll, getMeta, put, setMeta } from './db';
import { fileKey, loadBlob, saveBlob, thumbKey } from './files';

interface Manifest {
  app: 'webfacul';
  version: 1;
  exportedAt: string;
  semesters: Semester[];
  subjects: Subject[];
  items: Item[];
  recent: string[];
}

export async function exportBackup(onProgress?: (msg: string) => void): Promise<Blob> {
  const [semesters, subjects, items] = await Promise.all([
    getAll<Semester>('semesters'), getAll<Subject>('subjects'), getAll<Item>('items'),
  ]);
  const manifest: Manifest = {
    app: 'webfacul', version: 1, exportedAt: new Date().toISOString(),
    semesters, subjects, items, recent: (await getMeta<string[]>('recent')) ?? [],
  };
  const files: Zippable = {};
  let i = 0;
  for (const it of items) {
    onProgress?.(`Empacotando ${++i} de ${items.length}…`);
    for (const key of [fileKey(it.id), thumbKey(it.id)]) {
      const b = await loadBlob(key);
      // level 0: PDFs/imagens já são comprimidos — apenas armazena.
      if (b) files[key] = [new Uint8Array(await b.arrayBuffer()), { level: 0 }];
    }
  }
  const data = await new Promise<Uint8Array>((resolve, reject) =>
    zip(
      { 'manifest.json': strToU8(JSON.stringify(manifest, null, 2)), files },
      (err, out) => (err ? reject(err) : resolve(out)),
    ),
  );
  return new Blob([data as BlobPart], { type: 'application/zip' });
}

/** Importa mesclando: registros com o mesmo id são substituídos. Retorna nº de itens. */
export async function importBackup(file: Blob, onProgress?: (msg: string) => void): Promise<number> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const entries = await new Promise<Record<string, Uint8Array>>((resolve, reject) =>
    unzip(buf, (err, out) => (err ? reject(err) : resolve(out))),
  );
  const raw = entries['manifest.json'];
  if (!raw) throw new Error('Arquivo de backup inválido (manifest.json ausente).');
  const m = JSON.parse(strFromU8(raw)) as Manifest;
  if (m.app !== 'webfacul') throw new Error('Este arquivo não é um backup do Webfacul.');

  for (const s of m.semesters) await put('semesters', s);
  for (const s of m.subjects) await put('subjects', s);
  let i = 0;
  for (const it of m.items) {
    onProgress?.(`Restaurando ${++i} de ${m.items.length}…`);
    for (const key of [fileKey(it.id), thumbKey(it.id)]) {
      const bytes = entries[`files/${key}`];
      if (bytes) {
        const type = key.startsWith('thumb') ? 'image/webp' : it.mime ?? '';
        await saveBlob(key, new Blob([bytes as BlobPart], { type }));
      }
    }
    await put('items', it);
  }
  const current = (await getMeta<string[]>('recent')) ?? [];
  await setMeta('recent', [...new Set([...current, ...m.recent])].slice(0, 7));
  return m.items.length;
}
