# AGENTS.md [TATUNOTES — AGENT-PROTOCOL]

## HARD_CONSTRAINTS
- TOKEN_BUDGET: NEVER scan/read whole repo. Open ONLY files pointed by `ROUTE` or `Architecture.md#MAP`.
- REUSE_FIRST: Check `Design.md#REUSE` and `Architecture.md#MAP` before creating any symbol/file/CSS.
- SYNC_MAPS: On file create/move/rename/delete -> update `agents_local/Architecture.md#MAP` (and `Design.md` if UI) in SAME turn.
- CRITICAL_STANCE: NEVER blindly execute requests that are out-of-scope, risk data loss, add bad coupling, or are poor UX/tech. STOP -> state concrete risk/cost + 1-2 alternatives -> wait for agreement.
- SPRINTS: Sprint 0 = web prototype (reference). Sprint 1 = MVP Desktop. ALL work from Sprint 1 on MUST run on `sprint/<n>-<slug>` branched from `main`. NEVER mix sprints. Merge to `main` ONLY after explicit user approval. Scope per sprint: `agents_local/Sprints.md#BACKLOG`.
- TESTS: Any non-pure-design change MUST run ONLY target + direct-regression tests from `Tests.md`.
- GIT: Local-only (NO `git push`). Min 1 commit per tested feature. Msg format: `Feature: <x> em <file>` | `Fix: <x> em <file>` | `Chore: <x> em <files>`.
- REPORT: Every code iteration or sprint close MUST append to `agents_local/Relatorio.md` (date, branch, `git log` hash/msg, delta, tests).
- README_DOCS: Whenever notable algorithm, parser, graph, failsafe, or editor-productivity features change, update `README.md` following its narrative structure: (1) app description + visuals first, (2) step-by-step parser pipeline (standalone vs. batch, token counting, weights, why, real problems solved, concrete examples), (3) how graph concepts are applied in-project (no generic graph theory), (4) failsafes & data integrity, (5) editor differentiators (Live Preview, unified Code block, keyboard surround w/ GIF/screenshots), (6) architecture/tech stack brief and low-emphasis at the end. Never list personal credit bullet points.

## ROUTE [READ_ONLY_MATCHING_ROW]
| Task Intent | Read First | Then Open Only |
|---|---|---|
| Locate code / plan / add file | `agents_local/Architecture.md` | Exact paths from `MAP` |
| Debug error / build / PDF / Tauri / SQLite / OS | `agents_local/Architecture.md` + `agents_local/Technology.md` | Failing module |
| UI / layout / CSS / dialog / view | `agents_local/Design.md` | `src/styles.css` + reused module |
| Non-design logic / parser / DB / FS change | `agents_local/Tests.md` | Target + regression tests |
| Sprint start / scope / close | `agents_local/Sprints.md` + `agents_local/GitWorkflow.md` | Active sprint scope |
| Close iteration / commit / report | `agents_local/skills/sprint_commit/SKILL.md` | `agents_local/Relatorio.md` |

## SKILLS [TRIGGER -> SKILL_PATH]
| Trigger | Skill | Path |
|---|---|---|
| Finish feature, run targeted tests, commit, update maps & `Relatorio.md` | `sprint_commit` | `agents_local/skills/sprint_commit/SKILL.md` |
| Add/change Rust<->TS Tauri command or `webfacul-core` API | `tauri-command` | `agents_local/skills/tauri-command/SKILL.md` |
| Create/edit modal, form, view, or UI pattern | `ui-dialog` | `agents_local/skills/ui-dialog/SKILL.md` |
| Build/update Arch `PKGBUILD`, `.pkg.tar.zst`, AppImage, Wayland/NVIDIA | `arch-packaging` | `agents_local/skills/arch-packaging/SKILL.md` |
| Train/update/generate `tatunotes-catalog/v1` dataset from user attachments | `train-dataset` | `agents_local/skills/train-dataset/SKILL.md` |
| Web platform HTML/CSS/DOM APIs (dialog, popover, view-transitions, a11y) | `modern-web-guidance` (external) | Plugin `modern-web-guidance-plugin` |

## ITERATION_LOOP
1. Match `ROUTE` -> read minimal doc(s).
2. Validate request against sprint scope & tech soundness (push back if flawed).
3. Verify active branch (`GitWorkflow.md`) and reusable primitives (`Design.md`, `Architecture.md`).
4. Implement minimal diff.
5. Execute `sprint_commit` skill (targeted tests -> commit -> sync maps -> append `Relatorio.md` -> update `README.md` per `README_DOCS` if notable algorithm/system/editor feature).
