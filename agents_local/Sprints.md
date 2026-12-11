# Sprints.md [SPEC]

> RULE: From Sprint 1 on, ALL work MUST execute on `sprint/<n>-<slug>` branched from `main`. No scope mixing. Merge to `main` ONLY after user approval.
> BASELINE: Sprint 0 = existing Web PWA prototype (reference implementation for UI/UX to port). Sprint 1 = first usable desktop release (MVP). Sprints 2+ extend the MVP.

## BACKLOG
| # | Branch | Status | Scope / Exit Deliverable |
|---|---|---|---|
| 0 | `main` | DONE (`f00f834`, branch `web-prototype`) | Web PWA prototype — UI/UX reference only. Not shipped as product |
| 1 | `sprint/1-mvp-desktop` | DONE (`57b34fd`) | **MVP Desktop (TatuNotes)** — see `#SPRINT_1_MVP` |
| 2a | `sprint/2-banco-padrao` | DONE (`faf9cb5`) | Banco padrão de matérias embutido em JSON (`default_catalog.json`, UFC CC 146 disciplinas), enriquecimento de matérias vazias, sugestão de criação de novas matérias no parser, comandos backend export/import/reset JSON e gerador offline `build_catalog` |
| 2 | `sprint/2-sort-lote` | DONE (`faf9cb5`) | Batch folder sort: folder picker (e.g. Downloads), pré-análise de títulos em blocos de 50, fila deslizante de 8 docs, PDF 2p/5p + 25 MB guard, stacked popup review UI (`batchStackDialog`) com "Aceitar todos", Desfazer 10s (`undo_batch_action`), ícone tatu runtime e adoção de pastas novas na raiz |
| 3a | `sprint/3-grafo-catalogo` | DONE (`3fd483d`) | Catálogo padrão UFC 20+ keywords + pré-requisitos, motor 2-passos em grafo bipartido Termo<->Matéria com sinergia saturada + desempate exclusivo + suporte direcional de pré-requisitos, deduplicação semântica local/default, e visualização interativa `#/grafo` (`d3-force` + Canvas 2D) com cores por semelhança, edição manual e export JSON/PNG |
| 4a | `sprint/4-mudancas-iteracoes` | DONE (`b10989b`) | 3 iterações de UI/UX + polimentos: (1) Multi-tema Floresta(+toggle gradiente)/Lazuli(+ornamentos & fantasminhas)/Grimório(+fundos CC0 e tipografia unificada) + `#/configuracoes`; (2) Editor Markdown Pro (tabelas GFM, bloco `Código` único, atalhos, menu `/` com auto-scroll, botão direito surround + tecla ContextMenu); (3) Ícones Lucide, `#/grafo` esticado + modo "Apenas disciplinas" + inspetor abaixo + debounce 1,5s; (4) Splash minimalista estilo Manim + seção autoral (`PORTFOLIO_LOG`) + build release `.exe` |
| 3 | `sprint/3-watcher` | TODO | `notify` FS watcher + startup reconciliation + full `index.db` rebuild from disk (external edits in Explorer/Dolphin/Nautilus) |
| 4 | `sprint/4-export-import` | TODO | Per-semester `.zip` (real folders + `manifest.json`), multi-select semesters on export/import, merge vs import-as-copy, SHA-256 dedup |
| 5 | `sprint/5-distribuicao` | TODO | GH Actions CI: Windows NSIS + `archlinux:latest` (`.pkg.tar.zst`, AUR `tatunotes-bin`, AppImage); `tauri-plugin-updater` (Windows/AppImage only); desktop entry/icons |
| 6 | `sprint/6-polimento` | TODO | Settings view (parser thresholds, change library path, storage info); ~50-PDF calibration (>=85% precision on Confident); parser learns from user corrections; a11y pass |
| 7 | `sprint/7-notas-temas-langs` | TODO | **Notas adesivas (post-it) sobre o PDF** (canvas PDF.js + camada `(page, x, y)`); **Biblioteca de temas CSS para Markdown** (estilo Obsidian: Floresta, Acadêmico, Minimal, Caderno); **Download/ativação de syntax highlights** para linguagens extras além das 6 base |
| F | — | FUTURE | Tauri 2 Mobile (Android -> iOS) reusing UI + `webfacul-core`, share sheet add, camera, `.zip` transfer. Optional OCR (Tesseract) |

## SPRINT_1_MVP [EXIT_CRITERIA = ALL CHECKED]
Feature order = commit order (1 feature >= 1 commit via `skills/sprint_commit`).
1. **F1 Tauri shell:** Tauri 2 wrapping current Vite frontend; `crates/webfacul-core` created; Windows dev build + Arch dev build run; NVIDIA/Wayland DMABUF guard.
2. **F2 First-run wizard:** pick library folder; persist path (app config); detect missing folder on startup -> re-pick.
3. **F3 SQLite + schema:** `<Lib>/.webfacul/index.db` (WAL), tables `semesters|subjects(keywords)|items(sha256,rel_path)|item_tags|item_text|recent`, migrations.
4. **F4 Disk library adapter:** replace IndexedDB/OPFS (`src/db.ts`, `src/files.ts`) with `invoke` adapters keeping view-facing signatures. Real folders `<Lib>/<Semester>/<Subject>/<file>`; rename semester/subject renames folder; name collision -> ` (2)`; thumbs in `.webfacul/thumbs/<sha256>.webp`.
5. **F5 Port ALL Sprint 0 features (parity):**
   - Semester CRUD (create/rename/delete w/ counts), current semester select.
   - Subject CRUD w/ color (`SUBJECT_COLORS`) + nature icon (`NATURE_ICONS`).
   - Items: PDF, image, YouTube link (thumb + `youtube-nocookie` embed + oEmbed title).
   - Item actions: rename, tags, move to other subject (moves real file), download/open original, delete w/ confirm.
   - Home: greeting, breadcrumb above last-opened preview, recent strip, empty states w/ `foliage`.
   - Subject view: search by name, tag chip filter, card grid w/ thumbs, FAB add dialog (file tab + YouTube tab), drag&drop on window.
   - Viewer: PDF via asset protocol (`<iframe>` on WebView2) + PDF.js fallback on WebKitGTK; image viewer; zoom.
   - Forest theme, responsive sidebar/drawer, View Transitions (unchanged from Sprint 0).
6. **F6 Simple parser (manual upload ONLY):** `pdfium` text extract -> PT normalize + stopwords + stemmer -> TF-IDF vs subjects of SELECTED semester (signals: existing docs text, subject name, user `keywords`, filename). Output: top subject + confidence (score + margin) + 3-5 reason terms. Textless PDF/image -> no suggestion (manual). SHA-256 duplicate warning.
7. **F7 Home "Adicionar documento" + suggestion dialog:** button on home (+ window drop on home) -> analyze -> dialog shows suggested subject (editable select), confidence, reasons, tags -> on confirm COPY into subject folder (opt "move instead"). Subject edit dialog gains `keywords` field.
8. **F8 Local release build:** `npm run tauri build` produces Windows NSIS `.exe` + Linux binary/`.pkg.tar.zst` via local `makepkg` (no CI yet). Smoke test on Windows 11 + CachyOS/Manjaro.

- **F5b TatuNotes UX + Notas + Markdown + Código (Sprint 1):**
   - Brand **TatuNotes** + SVG tatu-bola brasileiro enrolado (`icon.tatu`, `favicon.svg`, `src-tauri/icons/`).
   - Reduced border radii (`--r-sm: 6px`, `--r-md: 10px`, `--r-lg: 14px`); collapsible desktop sidebar rail (`.app.is-collapsed`).
   - Home: quick semester pills below greeting, minimized recent cards grid (same as subject view), "Adicionar documento" + "Nova nota .md" buttons.
   - Subject view: "Adicionar arquivo / vídeo" + "Nova nota .md" buttons in header (no FAB).
   - Item notes below viewer (PDF/video/image/code) inside `.viewer-card` (`save_item_notes`).
   - `.md` note creation + preview/edit viewer (`marked` + `DOMPurify`, default Forest CSS); `.txt` & code files w/ `highlight.js` (Python, C, C++, Java, JavaScript, SQL).

OUT_OF_SCOPE Sprint 1: batch folder sort, FS watcher, export/import, CI/AUR publish, auto-updater, settings view, OCR, PDF sticky-note post-its (Sprint 7), Markdown CSS theme library (Sprint 7), downloadable extra code highlights (Sprint 7).

## SPRINT_PROTOCOL
1. Branch: `git checkout main; git checkout -b sprint/<n>-<slug>`.
2. Split into atomic features; per feature run `agents_local/skills/sprint_commit/SKILL.md`.
3. Present summary -> wait for explicit user approval -> `git checkout main; git merge --no-ff sprint/<n>-<slug>` -> set status `DONE` here -> log in `Relatorio.md`.
