// Ornamentos SVG exclusivos dos temas Lazuli (cripta espectral, lanterna, galhos botânicos e fantasminhas)
// e Grimório (filigranas douradas de canto). Sempre não-interativos e ocultáveis via Configurações.

export const BotanicalCornerSvg = `
<svg class="orn-botanical" viewBox="0 0 180 180" fill="none" aria-hidden="true" focusable="false">
  <path d="M8 172 C24 128, 56 88, 108 52 C134 34, 154 22, 172 10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" opacity=".55"/>
  <path d="M52 114 C42 92, 46 72, 62 60 C68 80, 66 98, 52 114Z" fill="currentColor" opacity=".18" stroke="currentColor" stroke-width="1.1"/>
  <path d="M84 76 C94 56, 114 48, 134 52 C122 68, 104 78, 84 76Z" fill="currentColor" opacity=".15" stroke="currentColor" stroke-width="1.1"/>
  <path d="M112 50 C106 32, 114 16, 130 8 C134 24, 128 38, 112 50Z" fill="currentColor" opacity=".2" stroke="currentColor" stroke-width="1.1"/>
  <path d="M36 142 C58 134, 78 138, 94 150 C76 156, 54 154, 36 142Z" fill="currentColor" opacity=".14" stroke="currentColor" stroke-width="1.1"/>
  <circle cx="148" cy="30" r="2.2" fill="currentColor" opacity=".5"/>
  <circle cx="72" cy="96" r="1.8" fill="currentColor" opacity=".45"/>
</svg>`;

export const HangingLanternSvg = `
<svg class="orn-lantern" viewBox="0 0 96 168" fill="none" aria-hidden="true" focusable="false">
  <defs>
    <radialGradient id="lz-lantern-glow" cx="50%" cy="62%" r="48%">
      <stop offset="0%" stop-color="#C0DDE1" stop-opacity="0.58"/>
      <stop offset="48%" stop-color="#82AEBE" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="#82AEBE" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <circle cx="48" cy="108" r="44" fill="url(#lz-lantern-glow)"/>
  <line x1="48" y1="0" x2="48" y2="56" stroke="currentColor" stroke-width="1.5" stroke-dasharray="3 3" opacity=".6"/>
  <circle cx="48" cy="60" r="4.5" stroke="currentColor" stroke-width="1.5" opacity=".8"/>
  <path d="M32 74 C36 66, 60 66, 64 74 Z" fill="currentColor" opacity=".32" stroke="currentColor" stroke-width="1.4"/>
  <path d="M34 74 L30 116 L48 128 L66 116 L62 74 Z" fill="rgba(130, 174, 190, 0.14)" stroke="currentColor" stroke-width="1.5"/>
  <line x1="48" y1="74" x2="48" y2="128" stroke="currentColor" stroke-width="1.1" opacity=".45"/>
  <path d="M48 92 C52 98, 53 105, 48 111 C43 105, 44 98, 48 92 Z" fill="#D2E7EA" opacity=".9"/>
  <circle cx="48" cy="134" r="2.2" fill="currentColor" opacity=".65"/>
</svg>`;

export const SpectralGhostSvg = (variant: 'a' | 'b') => `
<svg class="orn-ghost is-${variant}" viewBox="0 0 64 72" fill="none" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="lz-ghost-${variant}" x1="32" y1="6" x2="32" y2="66" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#D2E7EA" stop-opacity="0.46"/>
      <stop offset="68%" stop-color="#82AEBE" stop-opacity="0.18"/>
      <stop offset="100%" stop-color="#82AEBE" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <path d="M32 8 C19 8, 11 18, 11 32 L11 58 C15 53, 19 53, 23 58 C27 53, 31 53, 35 58 C39 53, 43 53, 47 58 C50 54, 52 54, 53 58 L53 32 C53 18, 45 8, 32 8 Z"
    fill="url(#lz-ghost-${variant})" stroke="rgba(192, 221, 225, 0.45)" stroke-width="1.3"/>
  <circle cx="25" cy="29" r="2.4" fill="#D2E7EA" opacity=".88"/>
  <circle cx="38" cy="29" r="2.4" fill="#D2E7EA" opacity=".88"/>
  <path d="M29 36 Q32 39 35 36" stroke="#D2E7EA" stroke-width="1.3" stroke-linecap="round" opacity=".65"/>
</svg>`;

export const GrimoireFiligreeSvg = `
<svg class="orn-filigree" viewBox="0 0 120 120" fill="none" aria-hidden="true" focusable="false">
  <path d="M10 110 L10 22 C10 14, 14 10, 22 10 L110 10" stroke="currentColor" stroke-width="1.4" opacity=".55"/>
  <path d="M18 92 L18 28 C18 22, 22 18, 28 18 L92 18" stroke="currentColor" stroke-width="0.9" opacity=".35"/>
  <path d="M22 22 L38 38 M26 14 L34 22 M14 26 L22 34" stroke="currentColor" stroke-width="1.2" opacity=".48"/>
  <polygon points="10,10 17,10 10,17" fill="currentColor" opacity=".5"/>
  <circle cx="42" cy="42" r="2" fill="currentColor" opacity=".45"/>
</svg>`;

export function mountThemeOrnaments(host: HTMLElement): void {
  host.innerHTML = `
    <div class="orn-layer orn-lazuli">
      <div class="orn-pos is-bl">${BotanicalCornerSvg}</div>
      <div class="orn-pos is-tr">${HangingLanternSvg}</div>
      <div class="orn-pos is-ghost-a">${SpectralGhostSvg('a')}</div>
      <div class="orn-pos is-ghost-b">${SpectralGhostSvg('b')}</div>
    </div>
    <div class="orn-layer orn-grimorio">
      <div class="orn-pos is-tl">${GrimoireFiligreeSvg}</div>
      <div class="orn-pos is-br">${GrimoireFiligreeSvg}</div>
    </div>`;
}
