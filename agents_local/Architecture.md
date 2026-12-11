# Architecture.md [TATUNOTES — SPEC]

> INVARIANT: On any file add/move/rename/delete -> update `#MAP` in SAME turn.

## MODES
- **CURRENT (Sprint 1 — TatuNotes Desktop MVP on `sprint/1-mvp-desktop`):** Tauri 2 (Windows x64 + Arch Linux x64) wrapping Vite + TS frontend. `src/db.ts`, `src/files.ts`, `src/repo.ts` adapt to Rust `invoke` over `src-tauri/` -> `crates/webfacul-core/` (with automatic IndexedDB/OPFS fallback if opened in browser).
  - Disk truth: `<Lib>/<Semester>/<Subject>/<file>` + `<Lib>/.tatunotes/{index.db, thumbs/<sha256>.webp, logs/}` (auto-migrates legacy `.webfacul/` if present).
  - Supported `ItemKind`: `pdf | image | youtube | markdown | code` (`.txt`, `.py`, `.c`, `.h`, `.cpp`, `.java`, `.js`, `.ts`, `.sql`, `.json`, `.tex`, `.latex`, `.bib`).
  - Item attached notes: `items.notes` column in SQLite, displayed below viewer inside `.viewer-card`.
  - Simple parser (manual upload): `pdf-extract` (PDF) + UTF-8 text (`.md`/`.txt`/code) + PT stemmer + TF-IDF in `crates/webfacul-core/src/parser.rs`.

## DATA_FLOW
- Mutate: UI/dialog -> `src/repo.ts` -> `src/db.ts` + `src/files.ts` -> `notifyChanged()` (`src/state.ts`) -> `src/main.ts` reloads state + re-renders sidebar & active view.
- Route: `hashchange` (`#/`, `#/m/:id`, `#/i/:id`) -> `src/main.ts` syncs `currentSemesterId`, calls `disposeView()` + `disposeViewer()`, wraps DOM swap in `document.startViewTransition()`.

## MAP [CURRENT]
| Path | Exports / Responsibility |
|---|---|
| `README.md` | Technical README: app overview, step-by-step standalone vs. batch parser pipeline, weights & problems solved, graph application, failsafes, editor productivity + visuals |
| `docs/images/*` | Clean README screenshots (`home.jpg`, `batch-queue.jpg`, `catalog-fallback-dropdown.png`, `graph-{overview,jacobi,prereqs,editor}.*`, `editor-code-katex.jpg`, `youtube-notes.jpg`) + animated `editor-surround.gif` |
| `index.html` | Shell: `#sidebar` (sidebar/drawer), `.topbar`, `main#view`, `#drop-overlay`, `#toast` |
| `package.json` | Scripts `dev|build|preview`; deps `pdfjs-dist`, `fflate`, `@fontsource-variable/*`, `vite-plugin-pwa` |
| `vite.config.ts` | `base: './'`, PWA manifest + Workbox (6 MB max precache) |
| `tsconfig.json` | Strict TS (`ES2022`, `noUnusedLocals`, `noUnusedParameters`) |
| `public/{tatu-mark.png,icon-192.png,icon-512.png,themes/*}` | App & PWA icons (TatuNotes armadillo) + public-domain/CC0 Grimoire backgrounds (`grimoire-desk.jpg`, `grimoire-horizon.jpg`) |
| `src/main.ts` | Entry, `ensureLibraryReady()`, fonts/CSS, web-only `registerSW`/`storage.persist()`, hash router + View Transitions |
| `src/tauri.ts` | Tauri 2 bridge (`isTauri`, `invoke`, `convertFileSrc`, `pickFolder`, `pickDocumentFiles`, `LibraryStatus`, `ParseSuggestion`, `NewSubjectSuggestion`, `CatalogSummary`, catalog export/import/reset) |
| `src/state.ts` | `state`, `loadState`, `setCurrentSemester`, `currentSemester`, `notifyChanged` (`wf:changed`) |
| `src/db.ts` | Metadata adapter: Tauri SQLite via `invoke` on desktop; IDB fallback on web. Types `Semester`, `Subject` (+`keywords`), `Item` (+`sha256`,`relPath`), `ItemKind` |
| `src/files.ts` | Binary adapter: Tauri `convertFileSrc`/`read_item_bytes`/`save_thumb` on desktop; OPFS/IDB fallback on web |
| `src/repo.ts` | Domain ops (`ACCEPT`, `kindOf`, CRUD semester/subject/item, `addFile`, `addFileFromPath`, `analyzeFile`, `addYouTube`, `normalizeTags`) |
| `src/pdf.ts` | Lazy `pdfjs-dist` v6 (`loadPdfjs`, `openPdf` -> `{doc, destroy}`, `renderPage`, `pdfThumbnail`, `imageThumbnail`) |
| `src/youtube.ts` | `parseYouTubeId`, `ytThumb`, `ytEmbed` (`youtube-nocookie`), `ytWatch`, `ytTitle` (oEmbed) |
| `src/backup.ts` | `exportBackup`, `importBackup` via `fflate` (**INACTIVE** in MVP — unimported) |
| `src/styles.css` | Forest light theme tokens, responsive sidebar/drawer, dialogs, viewer, View Transitions |
| `src/ui/dom.ts` | `esc`, `$`, `$$`, `fmtDate`, `fmtBytes`, `greeting`, `toast`, `toastWithAction`, `downloadBlob`, `extFor` |
| `src/ui/icons.ts` | `NATURE_ICONS`, `natureIcon`, `SUBJECT_COLORS`, `icon.*` (via official `lucide` icons + `tatu` mark), `kindIcon`, `foliage` |
| `src/ui/theme.ts` | Multi-theme engine (`floresta`, `lazuli`, `grimorio`), `GrimoireBgMode` (`full`/`blend`/`solid`), `getPreferences`, `updatePreferences`, `initTheme`, `getThemeCanvasPalette` |
| `src/ui/ornaments.ts` | Exclusive non-interactive SVG theme ornaments (`BotanicalCornerSvg`, `HangingLanternSvg`, `SpectralGhostSvg`, `GrimoireFiligreeSvg`, `mountThemeOrnaments`) |
| `src/ui/splash.ts` | Manim-style HiDPI 60 FPS entrance splash (`playEntranceSplash`: `NumberPlane`, parametric `Create()` rings/spiral, convergence reveal of `tatu-mark.png`, theme-aware, skippable) |
| `src/ui/markdown.ts` | `renderMarkdownInto` (`marked` + KaTeX + `DOMPurify`), `highlightCodeFile` (`highlight.js`: Python, C, C++, Java, JS, SQL, JSON, LaTeX), `codeLanguageLabel` |
| `src/ui/editor.ts` | Obsidian-style Live Preview Pro Markdown editor (`@codemirror/view` + GFM + KaTeX + `blockWidgetField` StateField for `CodeBlockWidget` & GFM `TableWidget` + single generic `Código` block + arrow auto-scroll + right-click/ContextMenu-key surround menu) |
| `src/ui/fuzzy.ts` | `fuzzyMatch(query, target)` (Damerau-Levenshtein + subsequence + accent normalization) |
| `src/ui/dialogs.ts` | Native `<dialog>` (`showModal`, `closedby="any"` + fallback): `openDialog`, `confirmDialog`, `promptText`, `fail` |
| `src/ui/forms.ts` | `newSemesterDialog`, `editSemesterDialog`, `newSubjectDialog` (+`keywords`), `editSubjectDialog`, `addItemDialog`, `editItemDialog`, `suggestAddDialog`, `batchStackDialog`, `adoptRootFoldersDialog`, `newMarkdownNoteDialog` |
| `src/ui/wizard.ts` | First-run library folder picker + missing-folder recovery screen (`ensureLibraryReady`) |
| `src/ui/sidebar.ts` | Collapsible desktop sidebar rail (`.app.is-collapsed`) / Mobile `popover="manual"` scroll-snap drawer; `initSidebar`, `renderSidebar`, `openDrawer`, `closeDrawer` |
| `src/ui/breadcrumb.ts` | `trailFor`, `breadcrumbHTML`, `wireBreadcrumb` |
| `src/ui/viewer.ts` | `<wf-thumb>`, `thumbHTML`, `nativePdf`, `renderViewer` (PDF/img/YT/Markdown preview+edit/Code w/ hljs), `disposeViewer` |
| `src/views/home.ts` | `homeView`: greeting, quick semester pills, "Adicionar documento", "Organizar pasta", "Nova nota .md", minimized recent cards grid |
| `src/views/graph.ts` | `graphView` (`#/grafo`): interactive global bipartite graph (`d3-force` + Canvas 2D), similarity-based colors, visual weight for local/override terms, "Apenas disciplinas" mode, full-width stretched stage + bottom inspector/editor + JSON/PNG export |
| `src/views/subject.ts` | `subjectView`: 1x/session folder sync (`syncSubjectFolder`), buttons ("Adicionar arquivo / vídeo", "Nova nota") above search, flicker-free fuzzy search, lang badges, card grid w/ `.md`/code thumb previews |
| `src/views/item.ts` | `itemView`: seamless borderless note page (`.note-page`) for `.md`; `.viewer-card` + minimal integrated notes below for PDF/video/image/code |
| `src/views/settings.ts` | `settingsView` (`#/configuracoes`): theme switcher (Floresta/Lazuli/Grimório), Grimoire bg mode, ornaments toggle, editor font size & code line numbers, library folder & catalog JSON actions |
| `Cargo.toml` | Rust workspace (`crates/webfacul-core`, `src-tauri`) |
| `crates/webfacul-core/src/{lib,models,parser,storage,catalog}.rs` | OS-agnostic Rust core: SQLite WAL (`.tatunotes/index.db`), real disk folders, `sync_subject_folder`, `read_item_snippet`, `safe_move` SHA-256, `pdf-extract` + UTF-8 text + PT stemmer + TF-IDF, embedded default catalog (`catalog.rs`, enrichment + new-subject suggestion + JSON export/import/reset), markdown/code/json/latex/notes CRUD |
| `crates/webfacul-core/data/default_catalog.json` | Embedded UFC Ciência da Computação default subject catalog (`tatunotes-catalog/v1`, 146 subjects with >=20 keywords each + official prerequisites + optional `keywordWeights`) |
| `crates/webfacul-core/src/bin/build_catalog.rs` | Dev-only offline batch CLI to generate/upgrade `default_catalog.json` from subject document folders via corpus-wide TF-IDF |
| `src-tauri/src/{main,lib}.rs` | Tauri 2 shell, NVIDIA/Wayland `WEBKIT_DISABLE_DMABUF_RENDERER=1` guard, runtime tatu window icon (`set_icon`), `AppState` + `config.json`, 47 `invoke` commands (incl. `get_knowledge_graph`, `upsert_catalog_subject`) |
| `src-tauri/{tauri.conf.json,capabilities/default.json}` | Window (`TatuNotes`), `assetProtocol`, NSIS bundle, dialog permissions |
| `packaging/arch/{PKGBUILD,tatunotes.desktop}` | Arch/CachyOS/Manjaro pacman & AUR (`tatunotes-bin`) recipe + desktop entry |
| `scripts/tatu_intro.py` | Optional standalone Manim Community Python scene (`TatuNotesIntro`) using `public/tatu-mark.png` for external MP4/WebM export |
| `agents_local/skills/train-dataset/SKILL.md` | Local skill: train/update/generate `tatunotes-catalog/v1` JSON dataset from user-attached curricula, syllabi, PDFs, or document folders |

## MAP [PLANNED_NEXT_SPRINTS]
| Path | Responsibility |
|---|---|
| `src-tauri/src/watcher.rs` | `notify` FS watcher + startup reconciliation (Sprint 3) |
| `.github/workflows/release.yml` | Matrix `windows-latest` (NSIS) + `archlinux:latest` (`.pkg.tar.zst` + AppImage) (Sprint 5) |
