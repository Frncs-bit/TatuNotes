# Tests.md [SPEC]

> RULE: Mandatory for ALL non-pure-design changes. Run ONLY matching `DIRECT` + `REGRESSION` rows. Never commit with failing checks.

## MATRIX [TOUCHED_AREA -> DIRECT -> REGRESSION]
| Touched Area | DIRECT Tests | REGRESSION Tests |
|---|---|---|
| TS logic / router / state (`src/{main,state,repo,db,files}.ts`) | `npx.cmd tsc --noEmit; npm run build` | Routes `#/`, `#/m/:id`, `#/i/:id`; dialog open/close; drawer toggle |
| Entity CRUD (Semester / Subject / Item) | Create, rename, edit tags, move subject, confirm delete | Breadcrumb trail, sidebar item counts, home recent strip |
| PDF / thumbs / viewer (`src/pdf.ts`, `src/ui/viewer.ts`) | Open PDF, 1st-page thumb, PDF.js fallback + zoom | Image viewer + YouTube embed/thumb intact |
| Parser core (`webfacul-core::parser`) | `cargo test -p webfacul-core parser` (PT norm/stem, TF-IDF, score/margin, reasons) | Scanned/textless PDF + image -> routed to manual confirmation |
| Parser standalone add (home) | Classify 1 file, override target subject, copy (and opt move) | Direct add inside subject (bypassing parser) + SHA-256 duplicate detection |
| Parser batch folder sort (e.g. Downloads) | Scan folder, 3-group split (Confident/Manual/Skipped), safe move + undo | **Standalone file add** (must NOT regress) + cross-device copy->SHA-256->unlink |
| Disk library / SQLite / watcher (`webfacul-core::storage`) | `cargo test -p webfacul-core storage` (real dirs, name collision suffix, rebuild `index.db`) | Rename/delete subject syncs real folder without data loss |
| Export / Import per semester (`webfacul-core::backup`) | `cargo test -p webfacul-core backup` (1 sem, N sems, merge vs copy) | SHA-256 file integrity + tags + YouTube links preserved |
| Packaging / bootstrap (Windows + Arch) | NSIS / `.pkg.tar.zst` / AppImage build + first-run wizard | Wayland launch (NVIDIA DMABUF guard) + WebKitGTK PDF.js fallback |

## PURE_DESIGN_CHANGES (CSS / layout / SVG only)
- Skip Rust/parser tests. Run `npm run build` + verify no horizontal overflow at `>= 1024px` and `~390px`.

## PARSER_BENCHMARK (Sprints 1 & 6)
- Local fixture: ~50 labeled real PDFs. Target: `>= 85%` precision on items flagged as `Confident` (conservative thresholds -> uncertain items go to manual).
