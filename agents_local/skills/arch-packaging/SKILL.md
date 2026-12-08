---
name: arch-packaging
description: Build, validate, and maintain Arch-based Linux packaging (.pkg.tar.zst, AUR webfacul-bin, AppImage, Wayland/NVIDIA guard).
---
# SKILL: arch-packaging

## TARGETS
- Primary: Arch Linux, CachyOS, Manjaro, EndeavourOS (`x86_64` generic — compatible with CachyOS `x86-64-v3/v4`).
- Artifacts: `.pkg.tar.zst` (pacman), `packaging/arch/PKGBUILD` (AUR `webfacul-bin`), `.AppImage` (fallback; needs `fuse2`).
- Out-of-scope v1: `.deb`, `.rpm`, ARM.

## PACKAGE_SPEC (`packaging/arch/PKGBUILD`)
- `pkgname=webfacul-bin`
- `arch=('x86_64')`
- `depends=('webkit2gtk-4.1' 'gtk3' 'libsoup3' 'librsvg' 'openssl')`
- `optdepends=('libappindicator-gtk3: system tray support')`
- Install paths:
  - Binary: `/usr/bin/webfacul`
  - Bundled `libpdfium.so`: `/usr/lib/webfacul/libpdfium.so` (rpath/loader configured)
  - Desktop entry: `/usr/share/applications/webfacul.desktop` (optional `MimeType=application/pdf;`)
  - Icons: `/usr/share/icons/hicolor/{128x128,256x256,512x512}/apps/webfacul.png`

## RUNTIME_INVARIANTS
- **NVIDIA + Wayland blank window:** In `src-tauri/src/main.rs` BEFORE GTK/Tauri init, detect Wayland + NVIDIA (`/proc/driver/nvidia/version` or DRM driver) -> set `WEBKIT_DISABLE_DMABUF_RENDERER=1` unless user explicitly overrode env/setting.
- **No self-updater conflict:** Disable `tauri-plugin-updater` when installed via pacman/AUR (compile flag `--features no-updater` or `/usr/bin` detection). Keep updater enabled on Windows & AppImage.
- **WebKitGTK PDF:** `nativePdf()` MUST fall back to PDF.js (`src/ui/viewer.ts`).

## BUILD_&_CHECKLIST
1. Update `pkgver`, `pkgrel`, `sha256sums` in `packaging/arch/PKGBUILD`.
2. Build in `archlinux:latest` container (CI or local Docker/Podman): `makepkg -sf --noconfirm` -> verify `.pkg.tar.zst` generated.
3. Run `namcap PKGBUILD *.pkg.tar.zst` (zero missing-dep errors).
4. Verify `.desktop` (`desktop-file-validate`) and binary linkage (`ldd /usr/bin/webfacul` -> no missing libs).
5. Smoke test on Wayland (CachyOS/KDE) + Manjaro stable WebKitGTK.
