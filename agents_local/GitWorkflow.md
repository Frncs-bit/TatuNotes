# GitWorkflow.md [SPEC]

> MODE: Local-only Git. NEVER run `git push` or configure remotes unless explicitly requested.

## BRANCHES
- `main` = last APPROVED sprint (clean, tested). NEVER commit WIP directly to `main`.
- `sprint/<n>-<slug>` = active sprint work, branched from `main`.
- Bootstrap pending: repo currently on unborn `master`. Before Sprint 1 -> `git branch -M main` + Sprint 0 baseline commit.

## COMMIT_CONTRACT
- Granularity: MIN 1 commit per implemented & tested feature (`Tests.md` PASS).
- Format:
  - `Feature: <desc> em <file(s)>`
  - `Fix: <desc> em <file(s)>`
  - `Chore: <desc> em <file(s)>`

## COMMANDS [POWERSHELL_5.1]
```powershell
# Start sprint
git checkout main; git checkout -b sprint/<n>-<slug>

# Commit feature
git add <files>; git commit -m "Feature: <desc> em <file>"

# Log for Relatorio.md
git log main..HEAD --oneline

# Close sprint (ONLY after explicit user approval)
git checkout main; git merge --no-ff sprint/<n>-<slug>
```
