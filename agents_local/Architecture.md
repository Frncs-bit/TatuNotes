# Architecture.md [SPEC]

> INVARIANT: On any file add/move/rename/delete -> update `#MAP` in SAME turn.

## MODES
- **CURRENT (Sprint 1 — Desktop MVP on `sprint/1-mvp-desktop`):** Tauri 2 (Windows x64 + Arch Linux x64) wrapping Vite + TS frontend. `src/db.ts`, `src/files.ts`, `src/repo.ts` adapt to Rust `invoke` over `src-tauri/` -> `crates/webfacul-core/` (with automatic IndexedDB/OPFS fallback if opened in browser).
  - Disk truth: `<Lib>/<Semester>/<Subject>/<file>` + `<Lib>/.webfacul/{index.db, thumbs/<sha256>.webp, logs/}`.
  - YouTube items: SQLite-only + `manifest.json` on future `.zip` export.
  - Duplicate filename on disk: append ` (2)`, ` (3)`.
  - Simple parser (manual upload): `pdf-extract` (pure Rust, zero external DLL) + PT stemmer + TF-IDF in `crates/webfacul-core/src/parser.rs`.

## DATA_FLOW
- Mutate: UI/dialog -> `src/repo.ts` -> `src/db.ts` + `src/files.ts` -> `notifyChanged()` (`src/state.ts`) -> `src/main.ts` reloads state + re-renders sidebar & active view.
- Route: `hashchange` (`#/`, `#/m/:id`, `#/i/:id`) -> `src/main.ts` syncs `currentSemesterId`, calls `disposeView()` + `disposeViewer()`, wraps DOM swap in `document.startViewTransition()`.

## MAP [CURRENT]
| Path | Exports / Responsibility |
|---|---|
| `index.html` | Shell: `#sidebar` (sidebar/drawer), `.topbar`, `main#view`, `#drop-overlay`, `#toast` |
| `package.json` | Scripts `dev|build|preview`; deps `pdfjs-dist`, `fflate`, `@fontsource-variable/*`, `vite-plugin-pwa` |
| `vite.config.ts` | `base: './'`, PWA manifest + Workbox (6 MB max precache) |
| `tsconfig.json` | Strict TS (`ES2022`, `noUnusedLocals`, `noUnusedParameters`) |
| `public/{favicon.svg,icon-192.png,icon-512.png}` | App & PWA icons |
| `src/main.ts` | Entry, `ensureLibraryReady()`, fonts/CSS, web-only `registerSW`/`storage.persist()`, hash router + View Transitions |
| `src/tauri.ts` | Tauri 2 bridge (`isTauri`, `invoke`, `convertFileSrc`, `pickFolder`, `pickDocumentFiles`, `LibraryStatus`, `ParseSuggestion`) |
| `src/state.ts` | `state`, `loadState`, `setCurrentSemester`, `currentSemester`, `notifyChanged` (`wf:changed`) |
| `src/db.ts` | Metadata adapter: Tauri SQLite via `invoke` on desktop; IDB fallback on web. Types `Semester`, `Subject` (+`keywords`), `Item` (+`sha256`,`relPath`), `ItemKind` |
| `src/files.ts` | Binary adapter: Tauri `convertFileSrc`/`read_item_bytes`/`save_thumb` on desktop; OPFS/IDB fallback on web |
| `src/repo.ts` | Domain ops (`ACCEPT`, `kindOf`, CRUD semester/subject/item, `addFile`, `addFileFromPath`, `analyzeFile`, `addYouTube`, `normalizeTags`) |
| `src/pdf.ts` | Lazy `pdfjs-dist` v6 (`loadPdfjs`, `openPdf` -> `{doc, destroy}`, `renderPage`, `pdfThumbnail`, `imageThumbnail`) |
| `src/youtube.ts` | `parseYouTubeId`, `ytThumb`, `ytEmbed` (`youtube-nocookie`), `ytWatch`, `ytTitle` (oEmbed) |
| `src/backup.ts` | `exportBackup`, `importBackup` via `fflate` (**INACTIVE** in MVP — unimported) |
| `src/styles.css` | Forest light theme tokens, responsive sidebar/drawer, dialogs, viewer, View Transitions |
| `src/ui/dom.ts` | `esc`, `$`, `$$`, `fmtDate`, `fmtBytes`, `greeting`, `toast`, `downloadBlob`, `extFor` |
| `src/ui/icons.ts` | `NATURE_ICONS`, `natureIcon`, `SUBJECT_COLORS`, `icon.*`, `kindIcon`, `foliage` |
| `src/ui/dialogs.ts` | Native `<dialog>` (`showModal`, `closedby="any"` + fallback): `openDialog`, `confirmDialog`, `promptText`, `fail` |
| `src/ui/forms.ts` | `newSemesterDialog`, `editSemesterDialog`, `newSubjectDialog` (+`keywords`), `editSubjectDialog`, `addItemDialog`, `editItemDialog`, `suggestAddDialog` |
| `src/ui/wizard.ts` | First-run library folder picker + missing-folder recovery screen (`ensureLibraryReady`) |
| `src/ui/sidebar.ts` | Desktop sidebar / Mobile `popover="manual"` scroll-snap drawer; `initSidebar`, `renderSidebar`, `openDrawer`, `closeDrawer` |
| `src/ui/breadcrumb.ts` | `trailFor`, `breadcrumbHTML`, `wireBreadcrumb` |
| `src/ui/viewer.ts` | `<wf-thumb>`, `thumbHTML`, `nativePdf`, `renderViewer`, `disposeViewer`, PDF.js fallback w/ zoom |
| `src/views/home.ts` | `homeView`: greeting, desktop "Adicionar documento" button (`suggestAddDialog`), empty state, last-opened breadcrumb + compact viewer, recent strip |
| `src/views/subject.ts` | `subjectView`: search, tag chips, card grid, FAB `+`, global drag&drop (returns cleanup fn) |
| `src/views/item.ts` | `itemView`: breadcrumb, meta, edit/move/download/delete, full viewer |
| `src/views/settings.ts` | `settingsView`: storage meter, persist, backup, flush (**INACTIVE** in MVP — unrouted) |
| `Cargo.toml` | Rust workspace (`crates/webfacul-core`, `src-tauri`) |
| `crates/webfacul-core/src/{lib,models,parser,storage}.rs` | OS-agnostic Rust core: SQLite WAL (`index.db`), real disk folders, `safe_move` SHA-256, `pdf-extract` + PT stemmer + TF-IDF classifier |
| `src-tauri/src/{main,lib}.rs` | Tauri 2 shell, NVIDIA/Wayland `WEBKIT_DISABLE_DMABUF_RENDERER=1` guard, `AppState` + `config.json`, 29 `invoke` commands |
| `src-tauri/{tauri.conf.json,capabilities/default.json}` | Window, `assetProtocol`, NSIS bundle, dialog permissions |
| `packaging/arch/{PKGBUILD,webfacul.desktop}` | Arch/CachyOS/Manjaro pacman & AUR (`webfacul-bin`) recipe + desktop entry |

## MAP [PLANNED_NEXT_SPRINTS]
| Path | Responsibility |
|---|---|
| `src-tauri/src/watcher.rs` | `notify` FS watcher + startup reconciliation (Sprint 3) |
| `.github/workflows/release.yml` | Matrix `windows-latest` (NSIS) + `archlinux:latest` (`.pkg.tar.zst` + AppImage) (Sprint 5) |
