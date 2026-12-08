# Architecture.md [SPEC]

> INVARIANT: On any file add/move/rename/delete -> update `#MAP` in SAME turn.

## MODES
- **CURRENT (Sprint 0 — Web Prototype):** Vite + TS + Web Components PWA (UI/UX reference). Metadata: IndexedDB (`src/db.ts`). Blobs/thumbs: OPFS w/ IDB fallback (`src/files.ts`).
- **TARGET (Sprints 1–6 — Desktop Tauri 2; Sprint 1 = MVP):** Same frontend; `src/db.ts` + `src/files.ts` become Tauri `invoke` adapters over `src-tauri/` -> `crates/webfacul-core/` (Rust, OS-agnostic for future Tauri 2 Mobile).
  - Disk truth: `<Lib>/<Semester>/<Subject>/<file>` + `<Lib>/.webfacul/{index.db, thumbs/<sha256>.webp, logs/lote-*.json}`.
  - YouTube items: SQLite-only + `manifest.json` on `.zip` export.
  - Duplicate filename on disk: append ` (2)`, ` (3)`.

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
| `src/main.ts` | Entry, fonts/CSS, `registerSW`, `storage.persist()`, hash router + View Transitions |
| `src/state.ts` | `state`, `loadState`, `setCurrentSemester`, `currentSemester`, `notifyChanged` (`wf:changed`) |
| `src/db.ts` | IDB stores `semesters|subjects|items|meta|blobs`; types `Semester`, `Subject`, `Item`, `ItemKind`; `list*`, `getRecent`, `pushRecent`, `removeRecent`, `clearAll` *(Desktop: adapt to invoke/SQLite)* |
| `src/files.ts` | OPFS w/ IDB fallback (`meta.blobBackend`); `saveBlob`, `loadBlob`, `deleteBlob`, `wipeOPFS`, `fileKey`, `thumbKey`, `blobURL`, `revokeURL`, `revokeAllURLs` *(Desktop: adapt to FS/asset)* |
| `src/repo.ts` | `ACCEPT`, `kindOf`, CRUD (`create|rename|deleteSemester`, `create|update|deleteSubject`, `addFile`, `addYouTube`, `update|deleteItem`), `normalizeTags` |
| `src/pdf.ts` | Lazy `pdfjs-dist` v6 (`loadPdfjs`, `openPdf` -> `{doc, destroy}`, `renderPage`, `pdfThumbnail`, `imageThumbnail`) |
| `src/youtube.ts` | `parseYouTubeId`, `ytThumb`, `ytEmbed` (`youtube-nocookie`), `ytWatch`, `ytTitle` (oEmbed) |
| `src/backup.ts` | `exportBackup`, `importBackup` via `fflate` (**INACTIVE** in MVP — unimported) |
| `src/styles.css` | Forest light theme tokens, responsive sidebar/drawer, dialogs, viewer, View Transitions |
| `src/ui/dom.ts` | `esc`, `$`, `$$`, `fmtDate`, `fmtBytes`, `greeting`, `toast`, `downloadBlob`, `extFor` |
| `src/ui/icons.ts` | `NATURE_ICONS`, `natureIcon`, `SUBJECT_COLORS`, `icon.*`, `kindIcon`, `foliage` |
| `src/ui/dialogs.ts` | Native `<dialog>` (`showModal`, `closedby="any"` + fallback): `openDialog`, `confirmDialog`, `promptText`, `fail` |
| `src/ui/forms.ts` | `newSemesterDialog`, `editSemesterDialog`, `newSubjectDialog`, `editSubjectDialog`, `addItemDialog`, `editItemDialog` |
| `src/ui/sidebar.ts` | Desktop sidebar / Mobile `popover="manual"` scroll-snap drawer; `initSidebar`, `renderSidebar`, `openDrawer`, `closeDrawer` |
| `src/ui/breadcrumb.ts` | `trailFor`, `breadcrumbHTML`, `wireBreadcrumb` |
| `src/ui/viewer.ts` | `<wf-thumb>`, `thumbHTML`, `nativePdf`, `renderViewer`, `disposeViewer`, PDF.js fallback w/ zoom |
| `src/views/home.ts` | `homeView`: greeting, empty state, last-opened breadcrumb + compact viewer, recent strip |
| `src/views/subject.ts` | `subjectView`: search, tag chips, card grid, FAB `+`, global drag&drop (returns cleanup fn) |
| `src/views/item.ts` | `itemView`: breadcrumb, meta, edit/move/download/delete, full viewer |
| `src/views/settings.ts` | `settingsView`: storage meter, persist, backup, flush (**INACTIVE** in MVP — unrouted) |

## MAP [PLANNED_DESKTOP]
| Path | Responsibility |
|---|---|
| `crates/webfacul-core/` | Pure Rust core (desktop + mobile): SQLite (`index.db`), disk library, pdfium extract + PT stemmer + TF-IDF classifier, SHA-256 safe move, per-semester `.zip` |
| `src-tauri/src/{main.rs,lib.rs}` | Tauri 2 shell, `invoke` handlers, `wf:progress` events, NVIDIA/Wayland DMABUF guard |
| `src-tauri/src/watcher.rs` | `notify` FS watcher + startup reconciliation |
| `packaging/arch/PKGBUILD` | Arch/CachyOS/Manjaro pacman & AUR (`webfacul-bin`) |
| `.github/workflows/release.yml` | Matrix `windows-latest` (NSIS) + `archlinux:latest` (`.pkg.tar.zst` + AppImage) |
