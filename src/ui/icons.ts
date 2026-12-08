// Ícones SVG inline (traço 24x24). Natureza para matérias + ícones de interface.

const svg = (body: string, cls = '') =>
  `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const NATURE_ICONS: Record<string, { label: string; body: string }> = {
  folha: { label: 'Folha', body: '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>' },
  broto: { label: 'Broto', body: '<path d="M7 20h10"/><path d="M10 20c5.5-2.5.8-6.4 3-10"/><path d="M9.5 9.4c1.1.8 1.8 2.2 2.3 3.7-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2 2.8-.5 4.4 0 5.5.8z"/><path d="M14.1 6a7 7 0 0 0-1.1 4c1.9-.1 3.3-.6 4.3-1.4 1-1 1.6-2.3 1.7-4.6-2.7.1-4 1-4.9 2z"/>' },
  cogumelo: { label: 'Cogumelo', body: '<path d="M3 12a9 7.5 0 0 1 18 0Z"/><path d="M9 12v6a3 3 0 0 0 6 0v-6"/><circle cx="9" cy="8" r=".8"/><circle cx="14.5" cy="7" r=".8"/><circle cx="12" cy="10" r=".6"/>' },
  montanha: { label: 'Pedra', body: '<path d="m8 3 4 8 5-5 5 15H2L8 3z"/>' },
  flor: { label: 'Flor', body: '<circle cx="12" cy="8" r="1.6"/><circle cx="12" cy="4.6" r="2"/><circle cx="15.4" cy="8" r="2"/><circle cx="12" cy="11.4" r="2"/><circle cx="8.6" cy="8" r="2"/><path d="M12 13.4V22"/><path d="M12 18c-1.8 0-3.6-.9-4.5-2.7 1.8 0 3.6.9 4.5 2.7z"/>' },
  pinheiro: { label: 'Pinheiro', body: '<path d="m17 14 3 3.3a1 1 0 0 1-.7 1.7H4.7a1 1 0 0 1-.7-1.7L7 14h-.3a1 1 0 0 1-.7-1.7L9 9h-.2A1 1 0 0 1 8 7.3L12 3l4 4.3a1 1 0 0 1-.8 1.7H15l3 3.3a1 1 0 0 1-.7 1.7H17Z"/><path d="M12 22v-3"/>' },
  gota: { label: 'Gota', body: '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/>' },
  sol: { label: 'Sol', body: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>' },
  pena: { label: 'Pena', body: '<path d="M20.24 12.24a6 6 0 0 0-8.49-8.49L5 10.5V19h8.5z"/><path d="M16 8 2 22"/><path d="M17.5 15H9"/>' },
  bolota: { label: 'Bolota', body: '<path d="M4 10c0-3 3.6-5 8-5s8 2 8 5Z"/><path d="M6 10c0 6 3 10 6 11 3-1 6-5 6-11"/><path d="M12 5V2.5"/>' },
  lua: { label: 'Lua', body: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>' },
  onda: { label: 'Rio', body: '<path d="M2 6c.6.5 1.2 1 2.5 1C7 7 7 5 9.5 5c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/><path d="M2 12c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/><path d="M2 18c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/>' },
};

export const natureIcon = (key: string, cls = '') => svg((NATURE_ICONS[key] ?? NATURE_ICONS.folha).body, cls);

export const SUBJECT_COLORS: { value: string; label: string }[] = [
  { value: '#6B7F4E', label: 'Musgo' },
  { value: '#8FA382', label: 'Sálvia' },
  { value: '#C2703D', label: 'Terracota' },
  { value: '#A65E46', label: 'Argila' },
  { value: '#C9A04A', label: 'Ocre' },
  { value: '#B79E78', label: 'Areia' },
  { value: '#7A5638', label: 'Café' },
  { value: '#5E7275', label: 'Ardósia' },
  { value: '#7D5A6B', label: 'Amora' },
  { value: '#8A8A4A', label: 'Oliva' },
];

export const icon = {
  menu: svg('<path d="M4 6h16M4 12h16M4 18h10"/>'),
  close: svg('<path d="M18 6 6 18M6 6l12 12"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  home: svg('<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/>'),
  settings: svg('<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>'),
  search: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
  download: svg('<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>'),
  upload: svg('<path d="M12 21V9"/><path d="m7 14 5-5 5 5"/><path d="M5 3h14"/>'),
  trash: svg('<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M10 11v6M14 11v6"/>'),
  edit: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>'),
  move: svg('<path d="M4 20h16a1 1 0 0 0 1-1V8a1 1 0 0 0-1-1h-8l-2-3H4a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1z"/><path d="m12 10 3 3-3 3"/><path d="M8 13h7"/>'),
  pdf: svg('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M9 13h6M9 17h4"/>'),
  image: svg('<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>'),
  play: svg('<rect x="2" y="5" width="20" height="14" rx="4"/><path d="m10 9 5 3-5 3z"/>'),
  markdown: svg('<path d="M4 5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M7 15V9l2.5 3L12 9v6"/><path d="M16.5 9v6m0 0-2-2m2 2 2-2"/>'),
  code: svg('<path d="m8 9-4 3 4 3"/><path d="m16 9 4 3-4 3"/><path d="m13.5 6-3 12"/>'),
  note: svg('<path d="M15.5 3H6a2 2 0 0 0-2 2v14c0 1.1.9 2 2 2h12a2 2 0 0 0 2-2V7.5z"/><path d="M15 3v5h5"/><path d="M8 13h8M8 17h5"/>'),
  sidebarCollapse: svg('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/><path d="m15 9-3 3 3 3"/>'),
  sidebarExpand: svg('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/><path d="m13 9 3 3-3 3"/>'),
  external: svg('<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>'),
  chevron: svg('<path d="m9 18 6-6-6-6"/>'),
  tag: svg('<path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4z"/><circle cx="7.5" cy="7.5" r="1"/>'),
  leaf: natureIcon('folha'),
  /** Tatu-bola brasileiro enrolado (Tolypeutes tricinctus) — marca do TatuNotes */
  tatu: `<svg class="tatu-svg" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <circle cx="32" cy="32" r="22"/>
    <path d="M16 17.5C26.5 16 37.5 22 42.5 33"/>
    <path d="M11.5 24C23 22.5 34 29 38 40"/>
    <path d="M10.5 31.5C21.5 30 31.5 36 33.5 46"/>
    <path d="M22.5 52C24.2 42.5 31 37.5 40 39.2C44 40 47.2 42.5 49 45.8"/>
    <path d="M35.8 39C36.4 35 39.4 33.8 41.2 36.8"/>
    <path d="M42.5 40.2L49 34.8"/>
    <path d="M31.5 53.8C36.5 49 43 47.2 49 45.8"/>
    <circle cx="34.8" cy="44.8" r="2.1" fill="currentColor" stroke="none"/>
  </svg>`,
};

export const kindIcon = (kind: string) =>
  kind === 'pdf'
    ? icon.pdf
    : kind === 'image'
      ? icon.image
      : kind === 'markdown'
        ? icon.markdown
        : kind === 'code'
          ? icon.code
          : icon.play;

/** Ilustração de folhagem para estados vazios. */
export const foliage = `
<svg class="foliage" viewBox="0 0 220 140" aria-hidden="true">
  <g fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="M20 128C70 112 120 78 150 30" stroke="var(--c-bark)" stroke-width="3"/>
    <path d="M60 114c-6-18-2-34 12-44 6 18 2 34-12 44Z" fill="var(--c-sage)" stroke="var(--c-moss)" stroke-width="1.5"/>
    <path d="M60 114c10-14 24-20 40-16-10 14-24 20-40 16Z" fill="var(--c-moss)" opacity=".85"/>
    <path d="M98 88c-4-18 2-32 18-40 4 18-2 32-18 40Z" fill="var(--c-moss)" stroke="var(--c-moss)" stroke-width="1.5" opacity=".9"/>
    <path d="M100 86c12-12 26-16 42-10-12 12-26 16-42 10Z" fill="var(--c-sage)"/>
    <path d="M128 54c-2-16 4-28 18-34 2 16-4 28-18 34Z" fill="var(--c-sage)" stroke="var(--c-moss)" stroke-width="1.5"/>
    <path d="M131 52c10-10 22-12 34-8-10 10-22 12-34 8Z" fill="var(--c-terracotta)" opacity=".75"/>
    <circle cx="160" cy="112" r="5" fill="var(--c-terracotta)" opacity=".6"/>
    <circle cx="176" cy="102" r="3.5" fill="var(--c-ochre)" opacity=".7"/>
    <path d="M150 128h60" stroke="var(--c-bark)" stroke-width="2" opacity=".35"/>
  </g>
</svg>`;
