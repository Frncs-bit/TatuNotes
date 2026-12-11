// Tela de Configurações do TatuNotes (#/configuracoes):
// Temas (Floresta, Lazuli, Grimório), modo de fundo, ornamentos, preferências do editor,
// pasta da biblioteca e gerenciamento do catálogo do parser.
import {
  exportCatalogJson,
  importCatalogJson,
  resetCatalog,
} from '../repo';
import { notifyChanged } from '../state';
import {
  getCatalogSummary,
  invoke,
  isTauri,
  pickFolder,
  type CatalogSummary,
  type LibraryStatus,
} from '../tauri';
import { confirmDialog } from '../ui/dialogs';
import { downloadBlob, esc, toast } from '../ui/dom';
import { icon } from '../ui/icons';
import {
  getPreferences,
  THEMES,
  updatePreferences,
  type GrimoireBgMode,
  type ThemeId,
} from '../ui/theme';

export async function settingsView(root: HTMLElement): Promise<void> {
  const prefs = getPreferences();
  let libStatus: LibraryStatus | null = null;
  let catSummary: CatalogSummary | null = null;

  if (isTauri()) {
    libStatus = await invoke<LibraryStatus>('get_library_status').catch(() => null);
    catSummary = await getCatalogSummary().catch(() => null);
  }

  const themeCardsHTML = THEMES.map(
    (t) => `
    <button type="button" class="theme-card" data-theme-pick="${t.id}" aria-pressed="${prefs.theme === t.id}">
      <div class="theme-swatches" aria-hidden="true">
        ${t.swatches.map((hex) => `<span style="background:${hex}"></span>`).join('')}
      </div>
      <div class="theme-card-body">
        <div class="theme-card-head">
          <strong>${esc(t.name)}</strong>
          <span class="tag">${t.scheme === 'dark' ? 'Escuro' : 'Claro'}</span>
        </div>
        <p class="card-meta">${esc(t.subtitle)}</p>
      </div>
    </button>`,
  ).join('');

  root.innerHTML = `
    <header class="page-head">
      <p class="eyebrow">TatuNotes</p>
      <h1 class="page-title" tabindex="-1">Configurações</h1>
    </header>

    <div class="settings-grid">
      <section class="panel" aria-labelledby="set-theme-h">
        <h2 id="set-theme-h" class="section-title">Aparência e Temas</h2>
        <p class="muted">Escolha a atmosfera visual do aplicativo. Todos os temas funcionam 100% offline com fontes embutidas.</p>
        <div class="theme-grid" role="group" aria-label="Escolher tema">
          ${themeCardsHTML}
        </div>

        <div class="settings-subrow" id="floresta-grad-row" ${prefs.theme === 'floresta' ? '' : 'hidden'}>
          <label class="switch-row" style="margin-top:0">
            <input type="checkbox" id="set-floresta-gradient" ${prefs.florestaGradient ? 'checked' : ''}>
            <span>
              <strong>Gradiente de fundo (estilo atmosférico)</strong>
              <small>Aplica iluminação radial suave no fundo do tema Floresta (no mesmo padrão atmosférico do Lazuli). Desative para fundo sólido limpo.</small>
            </span>
          </label>
        </div>

        <div class="settings-subrow" id="grimoire-bg-row" ${prefs.theme === 'grimorio' ? '' : 'hidden'}>
          <span class="field-label">Fundo do Grimório</span>
          <div class="chips" role="group" aria-label="Modo de fundo do Grimório">
            <button type="button" class="chip" data-gbg="full" aria-pressed="${prefs.grimoireBg === 'full'}">Modo Completo (Mesa)</button>
            <button type="button" class="chip" data-gbg="blend" aria-pressed="${prefs.grimoireBg === 'blend'}">Modo Top Blend (Horizonte)</button>
            <button type="button" class="chip" data-gbg="solid" aria-pressed="${prefs.grimoireBg === 'solid'}">Sólido (Sem imagem)</button>
          </div>
        </div>

        <label class="switch-row">
          <input type="checkbox" id="set-ornaments" ${prefs.ornaments ? 'checked' : ''}>
          <span>
            <strong>Ornamentos decorativos dos temas</strong>
            <small>Exibe galhos botânicos, lanterna espectral e fantasminhas no <em>Lazuli</em>, e filigranas douradas no <em>Grimório</em>.</small>
          </span>
        </label>
      </section>

      <section class="panel" aria-labelledby="set-editor-h">
        <h2 id="set-editor-h" class="section-title">Editor de Notas e Código</h2>
        <div class="settings-range-row">
          <label class="field-label" for="set-font-size">Tamanho da fonte do editor: <strong class="num-tabular" id="set-font-val">${prefs.editorFontSize}px</strong></label>
          <input type="range" id="set-font-size" min="13" max="22" step="1" value="${prefs.editorFontSize}">
        </div>
        <label class="switch-row">
          <input type="checkbox" id="set-code-lines" ${prefs.codeLineNumbers ? 'checked' : ''}>
          <span>
            <strong>Numeração de linhas em blocos de código</strong>
            <small>Exibe números de linha alinhados nos blocos <code>\`\`\`linguagem</code> dentro das notas Markdown.</small>
          </span>
        </label>
      </section>

      ${isTauri() ? `
      <section class="panel" aria-labelledby="set-lib-h">
        <h2 id="set-lib-h" class="section-title">Biblioteca Local</h2>
        <p class="muted">Suas pastas reais de semestres e matérias ficam salvas neste diretório:</p>
        <p class="lib-path-box"><code>${esc(libStatus?.path ?? 'Não configurada')}</code></p>
        <div class="actions">
          <button type="button" class="btn ghost sm" id="set-change-lib">${icon.move} Trocar pasta da biblioteca</button>
        </div>
      </section>

      <section class="panel" aria-labelledby="set-cat-h">
        <h2 id="set-cat-h" class="section-title">Catálogo do Parser (JSON)</h2>
        <p class="muted">
          Catálogo ativo: <strong>${esc(catSummary?.name ?? 'Padrão')}</strong>
          ${catSummary ? ` (<span class="num-tabular">${catSummary.subjectCount}</span> matérias${catSummary.custom ? ' · customizado' : ' · embutido'})` : ''}.
        </p>
        <div class="actions">
          <a class="btn primary sm" href="#/grafo">${icon.graph} Abrir Grafo Termo ↔ Matéria</a>
          <button type="button" class="btn ghost sm" id="set-cat-export">${icon.download} Exportar JSON</button>
          <button type="button" class="btn ghost sm" id="set-cat-import">${icon.upload} Importar JSON</button>
          ${catSummary?.custom ? `<button type="button" class="btn danger-ghost sm" id="set-cat-reset">Restaurar padrão</button>` : ''}
          <input type="file" id="set-cat-file" accept=".json,application/json" hidden>
        </div>
      </section>` : ''}
    </div>`;

  const florestaGradRow = root.querySelector<HTMLElement>('#floresta-grad-row')!;
  const grimoireRow = root.querySelector<HTMLElement>('#grimoire-bg-row')!;

  root.querySelectorAll<HTMLButtonElement>('[data-theme-pick]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const theme = btn.dataset.themePick as ThemeId;
      updatePreferences({ theme });
      root.querySelectorAll<HTMLButtonElement>('[data-theme-pick]').forEach((b) =>
        b.setAttribute('aria-pressed', String(b.dataset.themePick === theme)),
      );
      florestaGradRow.hidden = theme !== 'floresta';
      grimoireRow.hidden = theme !== 'grimorio';
      toast(`Tema “${THEMES.find((t) => t.id === theme)?.name ?? theme}” ativado`);
    }),
  );

  root.querySelector<HTMLInputElement>('#set-floresta-gradient')?.addEventListener('change', (e) => {
    updatePreferences({ florestaGradient: (e.currentTarget as HTMLInputElement).checked });
  });

  root.querySelectorAll<HTMLButtonElement>('[data-gbg]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const grimoireBg = btn.dataset.gbg as GrimoireBgMode;
      updatePreferences({ grimoireBg });
      root.querySelectorAll<HTMLButtonElement>('[data-gbg]').forEach((b) =>
        b.setAttribute('aria-pressed', String(b.dataset.gbg === grimoireBg)),
      );
    }),
  );

  root.querySelector<HTMLInputElement>('#set-ornaments')?.addEventListener('change', (e) => {
    updatePreferences({ ornaments: (e.currentTarget as HTMLInputElement).checked });
  });

  const fontInput = root.querySelector<HTMLInputElement>('#set-font-size');
  const fontVal = root.querySelector<HTMLElement>('#set-font-val');
  fontInput?.addEventListener('input', () => {
    const size = Number(fontInput.value);
    if (fontVal) fontVal.textContent = `${size}px`;
    updatePreferences({ editorFontSize: size });
  });

  root.querySelector<HTMLInputElement>('#set-code-lines')?.addEventListener('change', (e) => {
    updatePreferences({ codeLineNumbers: (e.currentTarget as HTMLInputElement).checked });
  });

  root.querySelector('#set-change-lib')?.addEventListener('click', async () => {
    const picked = await pickFolder('Escolher nova pasta da biblioteca');
    if (!picked) return;
    try {
      await invoke('set_library_path', { path: picked });
      toast('Pasta da biblioteca alterada');
      notifyChanged();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Erro ao trocar pasta');
    }
  });

  root.querySelector('#set-cat-export')?.addEventListener('click', async () => {
    try {
      const raw = await exportCatalogJson();
      downloadBlob(new Blob([raw], { type: 'application/json;charset=utf-8' }), 'tatunotes-catalogo.json');
      toast('Catálogo exportado em JSON');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Erro ao exportar');
    }
  });

  const catFile = root.querySelector<HTMLInputElement>('#set-cat-file');
  root.querySelector('#set-cat-import')?.addEventListener('click', () => catFile?.click());
  catFile?.addEventListener('change', async () => {
    const file = catFile.files?.[0];
    catFile.value = '';
    if (!file) return;
    try {
      const sum = await importCatalogJson(await file.text());
      toast(`Catálogo importado (${sum.subjectCount} matérias ativas)`);
      notifyChanged();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'JSON inválido');
    }
  });

  root.querySelector('#set-cat-reset')?.addEventListener('click', async () => {
    const ok = await confirmDialog(
      'Restaurar catálogo padrão',
      'Descartar customizações do catálogo local e voltar ao banco padrão embutido?',
      'Restaurar',
      true,
    );
    if (!ok) return;
    await resetCatalog();
    toast('Catálogo restaurado');
    notifyChanged();
  });
}
