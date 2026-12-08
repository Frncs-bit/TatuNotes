import { exportBackup, importBackup } from '../backup';
import { clearAll } from '../db';
import { revokeAllURLs, wipeOPFS } from '../files';
import { notifyChanged } from '../state';
import { fail, openDialog } from '../ui/dialogs';
import { downloadBlob, esc, fmtBytes, toast } from '../ui/dom';
import { icon } from '../ui/icons';

export async function settingsView(root: HTMLElement) {
  const est = await navigator.storage?.estimate?.().catch(() => undefined);
  const persisted = await navigator.storage?.persisted?.().catch(() => false);
  const used = est?.usage ?? 0;
  const quota = est?.quota ?? 0;
  const pct = quota ? Math.min(100, (used / quota) * 100) : 0;

  root.innerHTML = `
    <header class="page-head">
      <p class="eyebrow">Webfacul</p>
      <h1 class="page-title" tabindex="-1">Configurações</h1>
    </header>

    <section class="panel" aria-labelledby="st-h">
      <h2 id="st-h" class="section-title">Armazenamento</h2>
      <p class="muted">Tudo fica somente neste dispositivo — nada é enviado para a internet.</p>
      <div class="meter-row">
        <meter min="0" max="100" value="${pct.toFixed(2)}" low="70" high="90" optimum="10" aria-label="Espaço usado"></meter>
        <span><strong>${fmtBytes(used)}</strong> usados${quota ? ` de ${fmtBytes(quota)} disponíveis` : ''}</span>
      </div>
      <p class="status-line ${persisted ? 'ok' : 'warn'}">
        ${persisted
          ? `${icon.leaf} Armazenamento persistente ativo: o navegador não apagará seus dados automaticamente.`
          : `Armazenamento não persistente: o navegador pode limpar os dados se faltar espaço. Faça backups.`}
      </p>
      ${persisted ? '' : `<button type="button" class="btn ghost sm" id="persist">Solicitar armazenamento persistente</button>`}
    </section>

    <section class="panel" aria-labelledby="bk-h">
      <h2 id="bk-h" class="section-title">Backup</h2>
      <p class="muted">Exporte um arquivo .zip para guardar ou levar seus materiais para outro aparelho (PC ↔ celular). A importação mescla com o que já existe.</p>
      <div class="actions">
        <button type="button" class="btn primary" id="export">${icon.download} Exportar backup</button>
        <label class="btn ghost" id="import-label">${icon.upload} Importar backup
          <input type="file" accept=".zip,application/zip" id="import" class="visually-hidden"></label>
      </div>
      <p class="muted small" id="bk-status" role="status"></p>
    </section>

    <section class="panel danger-zone" aria-labelledby="dz-h">
      <h2 id="dz-h" class="section-title">Zona de perigo</h2>
      <p class="muted">Apaga todos os semestres, matérias, arquivos e o histórico deste aparelho de uma vez.</p>
      <button type="button" class="btn danger" id="flush">${icon.trash} Apagar todos os dados</button>
    </section>`;

  const status = root.querySelector<HTMLElement>('#bk-status')!;

  root.querySelector('#persist')?.addEventListener('click', async () => {
    const ok = await navigator.storage.persist();
    toast(ok ? 'Armazenamento persistente ativado' : 'O navegador recusou o pedido. Instalar o app costuma ajudar.');
    if (ok) notifyChanged();
  });

  root.querySelector('#export')!.addEventListener('click', async (e) => {
    const btn = e.currentTarget as HTMLButtonElement;
    btn.disabled = true;
    try {
      const blob = await exportBackup((m) => (status.textContent = m));
      const date = new Date().toISOString().slice(0, 10);
      downloadBlob(blob, `webfacul-backup-${date}.zip`);
      status.textContent = `Backup gerado (${fmtBytes(blob.size)}).`;
    } catch (err) {
      status.textContent = `Falha ao exportar: ${esc((err as Error).message)}`;
    } finally {
      btn.disabled = false;
    }
  });

  root.querySelector<HTMLInputElement>('#import')!.addEventListener('change', async (e) => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      const n = await importBackup(file, (m) => (status.textContent = m));
      status.textContent = `Importação concluída: ${n} ${n === 1 ? 'item' : 'itens'}.`;
      toast('Backup importado');
      notifyChanged();
    } catch (err) {
      status.textContent = `Falha ao importar: ${(err as Error).message}`;
    }
  });

  root.querySelector('#flush')!.addEventListener('click', async () => {
    const ok = await openDialog({
      title: 'Apagar todos os dados?',
      danger: true,
      submitLabel: 'Apagar tudo',
      body: `<p class="dialog-text">Esta ação é <strong>irreversível</strong>. Considere exportar um backup antes.</p>
        <label class="field-label">Digite <strong>APAGAR</strong> para confirmar
          <input class="field" name="v" autocomplete="off" autocapitalize="characters" autofocus></label>`,
      submit: (f) => {
        const v = (f.elements.namedItem('v') as HTMLInputElement).value.trim().toUpperCase();
        return v === 'APAGAR' || fail(f, 'Digite APAGAR para confirmar.', 'input');
      },
    });
    if (!ok) return;
    revokeAllURLs();
    await wipeOPFS();
    await clearAll();
    toast('Todos os dados foram apagados');
    location.hash = '#/';
    notifyChanged();
  });
}
