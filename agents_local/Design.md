# Design.md [SPEC]

> INVARIANT: Reuse symbols/classes below BEFORE creating new ones. Light theme ONLY ("Floresta").

## TOKENS (`src/styles.css`)
- Surfaces: `--c-bg: #f5f0e6` (linen + paper noise), `--c-surface: #fcf9f3`, `--c-surface-2: #efe8da`, `--c-surface-hover: #f3ece0`, `--c-border: #e2d8c5`, `--c-border-strong: #cfc1a8`.
- Ink: `--c-ink: #332820`, `--c-ink-soft: #6b5b4e`, `--c-ink-muted: #8c7b6b`.
- Brand/Status: `--c-moss: #54693e` (`-hover: #445731`, `-soft: #e6edd9`), `--c-sage: #8fa382`, `--c-terracotta: #c2703d` (`-soft: #f5e2d5`), `--c-ochre: #c9a04a`, `--c-bark: #8e735b`, `--c-danger: #b54534` (`-soft: #f8e2de`).
- Fonts (self-hosted): `--font-display: 'Fraunces Variable'` (`font-variation-settings: 'SOFT' 100`), `--font-body: 'Nunito Sans Variable'`.
- Radii: `--r-sm: 6px`, `--r-md: 10px`, `--r-lg: 14px`, `--r-pill: 999px`. Shadows: `--shadow-{sm,md,lg}`.

## REUSE [NEED -> SYMBOL @ FILE]
| Need | Symbol(s) | File |
|---|---|---|
| Modal / confirm / text prompt / inline error | `openDialog`, `confirmDialog`, `promptText`, `fail` | `src/ui/dialogs.ts` |
| Entity forms | `newSemesterDialog`, `editSemesterDialog`, `newSubjectDialog`, `editSubjectDialog`, `addItemDialog`, `editItemDialog`, `suggestAddDialog`, `batchStackDialog`, `adoptRootFoldersDialog`, `newMarkdownNoteDialog` | `src/ui/forms.ts` |
| Markdown / Code highlight | `renderMarkdownInto`, `highlightCodeFile`, `codeLanguageLabel`, `setSanitizedHTML` | `src/ui/markdown.ts` |
| Live Preview Markdown + KaTeX | `mountMarkdownEditor` (CodeMirror 6 Obsidian-style: active line reveals raw syntax, inactive lines render `.cm-h1..4`, `.cm-task-box`, `.cm-math-widget`) | `src/ui/editor.ts` |
| Fuzzy search | `fuzzyMatch` (Damerau-Levenshtein + subsequence) | `src/ui/fuzzy.ts` |
| Toast / escape / selectors / format / download | `toast`, `toastWithAction`, `esc`, `$`, `$$`, `fmtDate`, `fmtBytes`, `greeting`, `downloadBlob`, `extFor` | `src/ui/dom.ts` |
| SVG icons / subject colors / empty illustration | `icon.*`, `kindIcon`, `natureIcon`, `NATURE_ICONS`, `SUBJECT_COLORS`, `foliage` | `src/ui/icons.ts` |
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
