# Design.md [SPEC]

> INVARIANT: Reuse symbols/classes below BEFORE creating new ones. Multi-theme: **Floresta** (light default), **Lazuli** (dark spectral crypt & lantern + ghosts), **Grimório** (dark editorial oak & gold + CC0 backgrounds).

## TOKENS (`src/styles.css`)
- **Floresta (default):** `--c-bg: #f5f0e6`, `--c-surface: #fcf9f3`, `--c-surface-2: #efe8da`, `--c-border: #e2d8c5`, `--c-ink: #332820`, `--c-moss: #54693e`, `--c-terracotta: #c2703d`.
- **Lazuli (`[data-theme="lazuli"]`):** Canvas `#181e1b`, Sidebar `#121715`, Card `#1f2623`, Glass `rgba(25, 32, 29, 0.85)`, Border `rgba(130, 174, 190, 0.36)`, Glow `rgba(130, 174, 190, 0.22)`, Btn `#547183`, Teal `#2d7b84`, Sage `#648f7e`, Danger `#c24a42`, Ink `#d2e7ea`/`#c0dde1`/`#7e9ca1`.
- **Grimório (`[data-theme="grimorio"]`):** Canvas `#1a1410`, Sidebar `#140f0c`, Card `#251d17`, Glass `rgba(34, 26, 20, 0.84)`, Border `rgba(201, 164, 92, 0.34)`, Glow `rgba(201, 164, 92, 0.18)`, Btn `#7c5836`, Gold `#c9a45c`, Danger `#b53b34`, Ink `#f3e8d2`/`#d8c19b`/`#a79173`.
- Fonts (all self-hosted offline, unified across all 3 themes): `Fraunces Variable` (`--font-display`), `Nunito Sans Variable` (`--font-body`), `JetBrains Mono` (`--font-mono`, `tabular-nums`).
- Radii: `--r-sm: 6px`, `--r-md: 10px`, `--r-lg: 14px`, `--r-pill: 999px`. Shadows: `--shadow-{sm,md,lg}`.

## REUSE [NEED -> SYMBOL @ FILE]
| Need | Symbol(s) | File |
|---|---|---|
| Modal / confirm / text prompt / inline error | `openDialog`, `confirmDialog`, `promptText`, `fail` | `src/ui/dialogs.ts` |
| Entity forms | `newSemesterDialog`, `editSemesterDialog`, `newSubjectDialog`, `editSubjectDialog`, `addItemDialog`, `editItemDialog`, `suggestAddDialog`, `batchStackDialog`, `adoptRootFoldersDialog`, `newMarkdownNoteDialog` | `src/ui/forms.ts` |
| Markdown / Code highlight | `renderMarkdownInto`, `highlightCodeFile`, `codeLanguageLabel`, `setSanitizedHTML` | `src/ui/markdown.ts` |
| Live Preview Markdown + KaTeX | `mountMarkdownEditor` (CodeMirror 6 Obsidian-style: active line reveals raw syntax, inactive lines render `.cm-h1..4`, `.cm-task-box`, `.cm-math-widget`, `.md-code-card`, `.md-table-wrap`; `/` + right-click/ContextMenu-key surround menu) | `src/ui/editor.ts` |
| Entrance splash (Manim-style) | `playEntranceSplash` (Canvas 2D HiDPI `NumberPlane` + parametric `Create()` + `tatu-mark.png` reveal, theme-aware, skippable) | `src/ui/splash.ts` |
| Fuzzy search | `fuzzyMatch` (Damerau-Levenshtein + subsequence) | `src/ui/fuzzy.ts` |
| Toast / escape / selectors / format / download | `toast`, `toastWithAction`, `esc`, `$`, `$$`, `fmtDate`, `fmtBytes`, `greeting`, `downloadBlob`, `extFor` | `src/ui/dom.ts` |
| SVG icons / subject colors / empty illustration | `icon.*` (via `lucide`), `kindIcon`, `natureIcon`, `NATURE_ICONS`, `SUBJECT_COLORS`, `foliage` | `src/ui/icons.ts` |
| Theme engine & ornaments | `initTheme`, `getPreferences`, `updatePreferences`, `getThemeCanvasPalette`, `mountThemeOrnaments` | `src/ui/theme.ts`, `src/ui/ornaments.ts` |
| Media thumb / viewer | `thumbHTML` (`<wf-thumb>`), `renderViewer`, `disposeViewer`, `nativePdf` | `src/ui/viewer.ts` |
| Breadcrumb | `trailFor`, `breadcrumbHTML`, `wireBreadcrumb` | `src/ui/breadcrumb.ts` |

## CSS_CLASSES (`src/styles.css`)
- Buttons: `.btn.{primary|ghost|danger|danger-ghost}` + `.sm`; `.icon-btn` + `.sm`; `.fab`.
- Inputs: `.field`, `.field.select`, `.field-label`, `.search`, `.chips` + `.chip[aria-pressed]`.
- Cards/Headings: `.page-head`, `.eyebrow`, `.page-title` (`tabindex="-1"`), `.section-title`, `.card`, `.grid`, `.preview-card`, `.empty-card`, `.tag`, `.kind-badge`, `.subject-chip` (`.lg`).

## PLATFORM_RULES (Modern Web Guidance)
- `<dialog>`: NEVER add `role="dialog"`, `aria-modal`, focus trap, or `Esc` listener; NEVER set `display` outside `dialog[open]`; KEEP `overscroll-behavior: contain` on `dialog:modal` and `overflow: hidden; overscroll-behavior: contain` on `dialog::backdrop`.
- Drawer: Breakpoint `899.98px`; desktop fixed sidebar, mobile `popover="manual"` + `role="dialog"` + `scroll-snap` (`src/ui/sidebar.ts`).
- View Transitions: Guard `prefers-reduced-motion`; focus `h1.page-title` in `transition.finished.finally()`.
- Security: ALWAYS `esc()` interpolated text in HTML templates.
