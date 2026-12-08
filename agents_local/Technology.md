# Technology.md [SPEC]

## STACK
- **Web MVP:** Vite `8.x`, TS `7.x` (strict), vanilla Web Components, `vite-plugin-pwa` `2.x`, `pdfjs-dist` `6.x` (worker via `?url`), `fflate` `0.8.x`, `@fontsource-variable/{fraunces,nunito-sans}` (self-hosted).
- **Desktop Target:** Tauri 2, Rust (`webfacul-core`), SQLite (`rusqlite` WAL), `pdfium-render` (no OCR in v1), `notify`, Windows x64 (NSIS + WebView2), Arch Linux x64 (`.pkg.tar.zst` + AUR `webfacul-bin` + AppImage).
- **Arch runtime deps:** `webkit2gtk-4.1`, `gtk3`, `libsoup3`, `librsvg`, `openssl` (opt: `libappindicator-gtk3`; AppImage needs `fuse2`).

## COMMANDS [WINDOWS_POWERSHELL_5.1]
> SYNTAX: Use `;` + check `$LASTEXITCODE`. NEVER `&&` / `||`.
```powershell
npm run dev                  # Vite dev server
npx.cmd tsc --noEmit         # Fast typecheck
npm run build                # tsc --noEmit + Vite + PWA build
npm run preview              # Preview dist/
# Desktop (post-Sprint 1):
# cargo test -p webfacul-core <filter>
# npm run tauri dev
# npm run tauri build
```

## DEBUG_LOOKUP [SYMPTOM -> CAUSE -> FILE]
| Symptom | Cause | Fix / Location |
|---|---|---|
| `Property 'destroy' does not exist on PDFDocumentProxy` | `pdfjs-dist` v6 moved `destroy()` to `PDFDocumentLoadingTask` | `src/pdf.ts`: `openPdf` returns `{ doc, destroy: () => task.destroy() }` |
| PDF blank on Linux (WebKitGTK) or iOS | No native inline PDF viewer | `src/ui/viewer.ts`: `nativePdf()` must fall back to `renderPdfFallback` |
| Blank window on Arch/CachyOS Wayland + NVIDIA | WebKitGTK DMABUF bug | `src-tauri/src/main.rs`: set `WEBKIT_DISABLE_DMABUF_RENDERER=1` before init |
| Mobile drawer stuck / backdrop solid | Missing `@supports (animation-timeline: scroll())` or `IntersectionObserver` | `src/ui/sidebar.ts`, `src/styles.css` (`@media (max-width: 899.98px)`) |
| Dialog closes on text-drag onto backdrop | Checking `event.target` instead of rect bounds on down+up | `src/ui/dialogs.ts` (`lightDismissFallback`) |
| `EXDEV` moving file across drives/partitions | `fs::rename` fails cross-device | `webfacul-core`: copy -> verify SHA-256 -> unlink source |
| Missing library path on startup | External drive disconnected | Desktop bootstrap: detect missing dir before opening `index.db` |
| Updater conflicts with pacman/AUR | Self-updater overwriting `/usr/bin` | Disable `tauri-plugin-updater` on pacman/AUR builds; keep on Windows/AppImage |
