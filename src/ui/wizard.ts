// Assistente de primeira execução (F2): escolha ou reconexão da pasta da biblioteca.
import { invoke, isTauri, pickFolder, type LibraryStatus } from '../tauri';
import { $, esc } from './dom';
import { foliage, icon } from './icons';

export async function ensureLibraryReady(): Promise<void> {
  if (!isTauri()) return;
  let status: LibraryStatus = { ready: false, path: null, missing: false };
  let initialError = '';
  try {
    status = await invoke<LibraryStatus>('get_library_status');
  } catch (e) {
    initialError = e instanceof Error ? e.message : String(e);
  }
  if (status.ready) return;

  const app = $('.app');
  app.hidden = true;

  const host = document.createElement('section');
  host.className = 'wizard';
  host.setAttribute('aria-labelledby', 'wiz-title');
  document.body.append(host);

  await new Promise<void>((resolve) => {
    const draw = (errMsg = initialError) => {
      const missingNote = status.missing && status.path
        ? `<p class="dup-warn">A pasta anterior não foi encontrada:<br><code>${esc(status.path)}</code><br>Reconecte o disco ou escolha outra pasta.</p>`
        : '';
      host.innerHTML = `
        <div class="empty-card wizard-card">
          ${foliage}
          <p class="eyebrow">TatuNotes Desktop</p>
          <h1 id="wiz-title" class="page-title">${status.missing ? 'Pasta da biblioteca ausente' : 'Onde guardar seus materiais?'}</h1>
          <p>Escolha uma pasta no computador. O TatuNotes organiza seus PDFs, notas e códigos em subpastas legíveis por semestre e matéria — tudo 100% local.</p>
          ${missingNote}
          ${errMsg ? `<p class="form-error" role="alert">${esc(errMsg)}</p>` : ''}
          <div class="actions">
            ${status.missing ? `<button type="button" class="btn ghost" id="wiz-retry">Tentar novamente</button>` : ''}
            <button type="button" class="btn primary" id="wiz-pick">${icon.upload} Escolher pasta</button>
          </div>
        </div>`;

      host.querySelector('#wiz-retry')?.addEventListener('click', async () => {
        try {
          status = await invoke<LibraryStatus>('get_library_status');
          if (status.ready) {
            host.remove();
            app.hidden = false;
            resolve();
          } else {
            draw('A pasta ainda não está acessível.');
          }
        } catch (e) {
          draw(String(e));
        }
      });

      host.querySelector('#wiz-pick')!.addEventListener('click', async () => {
        const chosen = await pickFolder('Escolher pasta da biblioteca TatuNotes');
        if (!chosen) return;
        try {
          status = await invoke<LibraryStatus>('set_library_path', { path: chosen });
          if (status.ready) {
            host.remove();
            app.hidden = false;
            resolve();
          }
        } catch (e) {
          draw(String(e));
        }
      });
    };
    draw();
  });
}
