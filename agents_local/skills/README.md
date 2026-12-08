# agents_local/skills [REGISTRY]

## RULES
- Create `agents_local/skills/<name>/SKILL.md` for recurring workflows after user approval.
- Format: machine-first (frontmatter `name`/`description`, invariants, numbered steps, verification commands). Zero human prose.
- Register every active skill in `AGENTS.md#SKILLS`.

## ACTIVE
- `sprint_commit/SKILL.md` — feature tests + commit + map sync + `Relatorio.md`
- `tauri-command/SKILL.md` — Rust `webfacul-core` + `#[tauri::command]` + TS adapter
- `ui-dialog/SKILL.md` — Forest UI reuse + native `<dialog>` + Modern Web Guidance
- `arch-packaging/SKILL.md` — Arch/CachyOS/Manjaro `PKGBUILD`, `.pkg.tar.zst`, AppImage, Wayland/NVIDIA
