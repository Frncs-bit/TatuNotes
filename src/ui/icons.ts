// Ícones vetoriais oficiais via Lucide (stroke uniforme 1.85, currentColor)
// + ícones de natureza para matérias e marca oficial TatuNotes.
import {
  ChevronRight,
  Code2,
  Download,
  ExternalLink,
  FileText,
  FolderInput,
  Home,
  Image,
  Leaf,
  Menu,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Play,
  Plus,
  Search,
  Settings,
  StickyNote,
  Tag,
  Trash2,
  Upload,
  X,
  type IconNode,
} from 'lucide';

const svg = (body: string, cls = '') =>
  `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;

function renderLucide(node: IconNode, cls = ''): string {
  const inner = node
    .map(([tag, attrs]) => {
      const a = Object.entries(attrs)
        .filter(([k]) => k !== 'key')
        .map(([k, v]) => `${k}="${String(v)}"`)
        .join(' ');
      return `<${tag} ${a}/>`;
    })
    .join('');
  return svg(inner, cls);
}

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
  menu: renderLucide(Menu),
  close: renderLucide(X),
  plus: renderLucide(Plus),
  home: renderLucide(Home),
  settings: renderLucide(Settings),
  search: renderLucide(Search),
  download: renderLucide(Download),
  upload: renderLucide(Upload),
  trash: renderLucide(Trash2),
  edit: renderLucide(Pencil),
  move: renderLucide(FolderInput),
  pdf: renderLucide(FileText),
  image: renderLucide(Image),
  play: renderLucide(Play),
  markdown: renderLucide(StickyNote),
  code: renderLucide(Code2),
  note: renderLucide(StickyNote),
  sidebarCollapse: renderLucide(PanelLeftClose),
  sidebarExpand: renderLucide(PanelLeftOpen),
  external: renderLucide(ExternalLink),
  chevron: renderLucide(ChevronRight),
  tag: renderLucide(Tag),
  graph: renderLucide(Network),
  leaf: renderLucide(Leaf),
  /** Marca TatuNotes (tatu-bola adaptado do ícone oficial) */
  tatu: `<img class="tatu-svg" src="./tatu-mark.png" alt="" decoding="async">`,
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
<svg class="foliage" viewBox="0 0 220 140" aria-hidden="true" focusable="false">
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
