---
name: tauri-command
description: Standard pipeline to add or modify a Rust<->TypeScript Tauri 2 command backed by crates/webfacul-core.
---
# SKILL: tauri-command

## ARCHITECTURE_INVARIANTS
- Business logic (SQLite, FS, SHA-256, parser, zip) MUST live in `crates/webfacul-core/` (OS-agnostic, zero Tauri/desktop deps -> preserves future Tauri 2 Mobile port).
- `src-tauri/` MUST be a thin shell: state wiring, `#[tauri::command]`, event emission, path/dialog bindings.
- Errors returned to TS MUST be serializable (`Result<T, String>` or typed `AppError` implementing `serde::Serialize`).
- Long tasks (batch sort, zip export/import) MUST run off main thread (`tauri::async_runtime::spawn_blocking`) and emit progress events (`app.emit("wf:progress", payload)`).
- Cross-device file moves MUST NEVER rely solely on `fs::rename`: on `EXDEV` -> copy -> verify SHA-256 -> remove source.

## PROCEDURE
1. **Core (`crates/webfacul-core/`):**
   - Implement pure/IO function + `serde::{Serialize, Deserialize}` DTOs (`#[serde(rename_all = "camelCase")]`).
   - Add unit test in same module using `tempfile::tempdir()`.
2. **Command (`src-tauri/src/`):**
   - Wrap core fn in `#[tauri::command]`.
   - Register in `tauri::generate_handler![...]` in `src-tauri/src/lib.rs`.
3. **Frontend adapter (`src/db.ts` or `src/files.ts` or dedicated adapter):**
   - Call `invoke<ReturnType>('cmd_name', { argName })` with matching camelCase keys.
   - Keep existing view-facing TS function signatures intact to minimize view churn.
4. **Verify (`Tests.md`):**
   - `cargo test -p webfacul-core <module_filter>`
   - `npx.cmd tsc --noEmit`
   - Update `agents_local/Architecture.md#MAP` if new files were added.
