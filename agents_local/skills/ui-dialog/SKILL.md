---
name: ui-dialog
description: Create/edit modals, forms, or views reusing Webfacul Forest design tokens, native <dialog>, and Modern Web Guidance rules.
---
# SKILL: ui-dialog

## MANDATORY_REUSE (DO NOT REIMPLEMENT)
- Modal/form/confirm: `openDialog`, `confirmDialog`, `promptText`, `fail` (`src/ui/dialogs.ts`)
- DOM/format/notify: `esc`, `$`, `$$`, `fmtDate`, `fmtBytes`, `toast` (`src/ui/dom.ts`)
- Icons/visuals: `icon.*`, `kindIcon`, `natureIcon`, `NATURE_ICONS`, `SUBJECT_COLORS`, `foliage` (`src/ui/icons.ts`)
- Domain cards/media: `thumbHTML`, `renderViewer`, `disposeViewer` (`src/ui/viewer.ts`)
- Navigation trail: `trailFor`, `breadcrumbHTML`, `wireBreadcrumb` (`src/ui/breadcrumb.ts`)

## HARD_RULES
- THEME: Light-only Forest palette (`--c-bg: #f5f0e6`, `--c-surface: #fcf9f3`, `--c-moss: #54693e`, `--c-terracotta: #c2703d`, `--c-ink: #332820`). NEVER hardcode off-palette hex colors.
- ESCAPING: ALWAYS wrap untrusted/user strings in `esc(...)` inside `innerHTML`.
- NATIVE_DIALOG: NEVER add `role="dialog"`, `aria-modal`, manual focus trap, or `Esc` handler. NEVER set `display` on `dialog` unconditionally (scope to `dialog[open]`). Keep `overscroll-behavior: contain` on `dialog:modal` and `overflow: hidden; overscroll-behavior: contain` on `dialog::backdrop`.
- DESTRUCTIVE_CONFIRM: `autofocus` MUST go on Cancel button; show affected item/subject count.
- VIEW_TRANSITIONS: Every view `<h1>` MUST have `class="page-title" tabindex="-1"` so `src/main.ts` routes focus post-transition.
- PLATFORM_CHECK: For new web UI primitives (popover, anchor, tabs, custom select), query `modern-web-guidance` skill FIRST.

## VERIFY
1. `npx.cmd tsc --noEmit; npm run build`
2. Check zero horizontal overflow at `>= 1024px` (sidebar fixed) and `~390px` (drawer mode).
3. If new reusable helper/class added -> update `agents_local/Design.md`.
