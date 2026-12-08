# Relatorio.md [CHANGELOG]

> RULE: Prepend an entry under `## LOG` on EVERY code iteration or sprint close. Include date, branch, `git log` ref, file delta, tests run.

## FORMAT
```markdown
### YYYY-MM-DD | <sprint/iter> | `<branch>`
- commits: `<hash> <msg>`
- delta: `<path>: <summary>`
- tests: `<cmd/check> -> PASS|N/A`
```

## LOG

### 2026-12-08 | Sprints Map Update | `master` (pre-`main`)
- commits: *(uncommitted)*
- delta:
  - `agents_local/Sprints.md`: redefined Sprint 1 as Desktop MVP (full Sprint 0 web parity + simple manual-upload parser + local build); renumbered Sprints 2–6 (batch sort, watcher, export/import, distribution CI, polish).
  - `AGENTS.md`, `agents_local/{Architecture,Tests}.md`: synced sprint references (Sprint 0 = prototype, Sprint 1 = MVP, Sprints 1–6).
- tests: N/A (docs only)

### 2026-12-08 | Agent Docs & Skills | `master` (pre-`main`)
- commits: *(uncommitted)*
- delta:
  - `AGENTS.md`: rewritten as compact agent protocol; registered 4 local skills.
  - `agents_local/{Architecture,Technology,Design,Sprints,Tests,GitWorkflow,Relatorio}.md`: compacted to machine-first spec format.
  - `agents_local/skills/{sprint_commit,tauri-command,ui-dialog,arch-packaging}/SKILL.md`: created.
- tests: N/A (docs only)

### 2026-12-07 | Sprint 0 (Web MVP) | `master` (pre-`main`)
- commits: *(uncommitted — ready for `main` baseline)*
- delta:
  - Scaffold: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `public/{favicon.svg,icon-192.png,icon-512.png}`.
  - Core/storage: `src/{main,state,db,files,repo,pdf,youtube}.ts` (`backup.ts` kept inactive).
  - UI/views: `src/styles.css`, `src/ui/{dom,icons,dialogs,forms,sidebar,breadcrumb,viewer}.ts`, `src/views/{home,subject,item}.ts` (`settings.ts` kept inactive).
- tests: `npm run build` (`tsc --noEmit && vite build`) -> PASS
