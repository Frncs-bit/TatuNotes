---
name: sprint_commit
description: Close a feature iteration: run targeted Tests.md checks, commit on sprint branch, sync Architecture.md/Design.md, append Relatorio.md.
---
# SKILL: sprint_commit

## PRECONDITIONS
- Active branch MUST be `sprint/<n>-<slug>` (NOT `main`, unless committing Sprint 0 baseline with explicit user approval).
- Shell: Windows PowerShell 5.1 (use `;`, check `$LASTEXITCODE`; NEVER `&&`).

## PROCEDURE
1. **Classify diff:** `git status -s`
   - Pure CSS/visual only -> run `npm run build`.
   - Any logic/DB/FS/parser/Tauri -> read `agents_local/Tests.md`, extract exact `DIRECT` + `REGRESSION` checks for touched areas, run ONLY those.
   - Abort if any check fails (`$LASTEXITCODE -ne 0`).
2. **Sync maps (if files added/moved/renamed/deleted):**
   - Update `agents_local/Architecture.md#MAP`.
   - If UI component/token/helper added -> update `agents_local/Design.md#REUSE`.
3. **Commit feature (min 1 commit per tested feature):**
   - Stage only feature-scoped files: `git add <paths>`
   - Message regex: `^(Feature|Fix|Chore): .+ em .+$`
     - `Feature: <what> em <file(s)>`
     - `Fix: <bug> em <file(s)>`
     - `Chore: <task> em <file(s)>`
   - Run: `git commit -m "<msg>"`
4. **Update `agents_local/Relatorio.md`:**
   - Fetch commit ref: `git log -n 1 --oneline` and branch: `git branch --show-current`.
   - Prepend compact entry under `## LOG`:
     ```markdown
     ### YYYY-MM-DD | <sprint/iter> | `<branch>`
     - commits: `<hash> <msg>`
     - delta: `<file>: <change>`
     - tests: `<cmd/check> -> PASS`
     ```
   - Amend or add `Chore: atualizar Relatorio.md em agents_local/Relatorio.md` (prefer amending ONLY if unpushed & local, or single trailing chore commit at sprint end).
5. **Sprint close (ONLY when user approves):**
   - `git checkout main; git merge --no-ff sprint/<n>-<slug>`
   - Update status row in `agents_local/Sprints.md`.
   - Append merge record to `agents_local/Relatorio.md`.
   - NEVER `git push`.
