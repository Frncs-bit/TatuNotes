// Gerenciamento central de temas (Floresta, Lazuli, Grimório) e preferências do usuário.
export type ThemeId = 'floresta' | 'lazuli' | 'grimorio';
export type GrimoireBgMode = 'full' | 'blend' | 'solid';

export interface AppPreferences {
  theme: ThemeId;
  grimoireBg: GrimoireBgMode;
  florestaGradient: boolean;
  ornaments: boolean;
  editorFontSize: number;
  codeLineNumbers: boolean;
}

const STORAGE_KEY = 'tatunotes-prefs';

export const DEFAULT_PREFS: AppPreferences = {
  theme: 'floresta',
  grimoireBg: 'blend',
  florestaGradient: false,
  ornaments: true,
  editorFontSize: 16,
  codeLineNumbers: true,
};

export interface ThemeMeta {
  id: ThemeId;
  name: string;
  scheme: 'light' | 'dark';
  subtitle: string;
  swatches: [string, string, string, string];
}

export const THEMES: ThemeMeta[] = [
  {
    id: 'floresta',
    name: 'Floresta',
    scheme: 'light',
    subtitle: 'Papel quente, musgo orgânico e leitura natural diurna.',
    swatches: ['#F5F0E6', '#FCF9F3', '#54693E', '#C2703D'],
  },
  {
    id: 'lazuli',
    name: 'Lazuli',
    scheme: 'dark',
    subtitle: 'Cripta espectral — ardósia azul-esverdeada, vidro frio, lanterna e fantasminhas.',
    swatches: ['#181E1B', '#1F2623', '#547183', '#82AEBE'],
  },
  {
    id: 'grimorio',
    name: 'Grimório',
    scheme: 'dark',
    subtitle: 'Editorial quente — carvalho escuro, vidro fosco âmbar, filigrana dourada e acentos carmesim.',
    swatches: ['#1A1410', '#251D17', '#7C5836', '#C9A45C'],
  },
];

let currentPrefs: AppPreferences = loadPreferences();

export function loadPreferences(): AppPreferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<AppPreferences>;
    const theme: ThemeId =
      parsed.theme === 'lazuli' || parsed.theme === 'grimorio' || parsed.theme === 'floresta'
        ? parsed.theme
        : DEFAULT_PREFS.theme;
    const grimoireBg: GrimoireBgMode =
      parsed.grimoireBg === 'full' || parsed.grimoireBg === 'blend' || parsed.grimoireBg === 'solid'
        ? parsed.grimoireBg
        : DEFAULT_PREFS.grimoireBg;
    const editorFontSize =
      typeof parsed.editorFontSize === 'number'
        ? Math.max(13, Math.min(22, Math.round(parsed.editorFontSize)))
        : DEFAULT_PREFS.editorFontSize;
    return {
      theme,
      grimoireBg,
      florestaGradient: parsed.florestaGradient === true,
      ornaments: parsed.ornaments !== false,
      editorFontSize,
      codeLineNumbers: parsed.codeLineNumbers !== false,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function getPreferences(): AppPreferences {
  return { ...currentPrefs };
}

export function applyPreferences(prefs: AppPreferences): void {
  const root = document.documentElement;
  const meta = THEMES.find((t) => t.id === prefs.theme) ?? THEMES[0];
  root.dataset.theme = prefs.theme;
  root.dataset.grimoireBg = prefs.grimoireBg;
  root.dataset.florestaGradient = prefs.florestaGradient ? '1' : '0';
  root.dataset.ornaments = prefs.ornaments ? '1' : '0';
  root.dataset.codeLines = prefs.codeLineNumbers ? '1' : '0';
  root.style.setProperty('--editor-font-size', `${prefs.editorFontSize}px`);

  const schemeMeta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (schemeMeta) schemeMeta.content = meta.scheme;

  const themeColorMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (themeColorMeta) themeColorMeta.content = meta.swatches[0];
}

export function updatePreferences(patch: Partial<AppPreferences>): AppPreferences {
  currentPrefs = { ...currentPrefs, ...patch };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(currentPrefs));
  } catch {
    /* ignora storage indisponível */
  }
  applyPreferences(currentPrefs);
  window.dispatchEvent(new CustomEvent('wf:theme', { detail: currentPrefs }));
  return getPreferences();
}

export function initTheme(): void {
  currentPrefs = loadPreferences();
  applyPreferences(currentPrefs);
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY) {
      currentPrefs = loadPreferences();
      applyPreferences(currentPrefs);
      window.dispatchEvent(new CustomEvent('wf:theme', { detail: currentPrefs }));
    }
  });
}

export function getThemeCanvasPalette(): {
  bg: string;
  ink: string;
  inkSoft: string;
  inkMuted: string;
  surface: string;
  localAccent: string;
  localLabel: string;
  prereqStroke: string;
  prereqArrow: string;
  edgeDefault: string;
  edgeLocal: string;
  haloStroke: string;
  labelOutline: string;
} {
  if (currentPrefs.theme === 'lazuli') {
    return {
      bg: '#181E1B',
      ink: '#D2E7EA',
      inkSoft: '#C0DDE1',
      inkMuted: '#7E9CA1',
      surface: '#1F2623',
      localAccent: '#82AEBE',
      localLabel: '#D2E7EA',
      prereqStroke: 'rgba(100, 143, 126, 0.62)',
      prereqArrow: 'rgba(130, 174, 190, 0.85)',
      edgeDefault: 'rgba(126, 156, 161, 0.28)',
      edgeLocal: 'rgba(130, 174, 190, 0.82)',
      haloStroke: '#D2E7EA',
      labelOutline: 'rgba(24, 30, 27, 0.92)',
    };
  }
  if (currentPrefs.theme === 'grimorio') {
    return {
      bg: '#1A1410',
      ink: '#F3E8D2',
      inkSoft: '#D8C19B',
      inkMuted: '#A79173',
      surface: '#251D17',
      localAccent: '#C9A45C',
      localLabel: '#F3E8D2',
      prereqStroke: 'rgba(110, 148, 114, 0.62)',
      prereqArrow: 'rgba(201, 164, 92, 0.85)',
      edgeDefault: 'rgba(167, 145, 115, 0.28)',
      edgeLocal: 'rgba(201, 164, 92, 0.82)',
      haloStroke: '#F3E8D2',
      labelOutline: 'rgba(26, 20, 16, 0.92)',
    };
  }
  return {
    bg: '#F5F0E6',
    ink: '#332820',
    inkSoft: '#6B5B4E',
    inkMuted: '#8C7B6B',
    surface: '#FCF9F3',
    localAccent: '#C2703D',
    localLabel: '#8C3F19',
    prereqStroke: 'rgba(84, 105, 62, 0.55)',
    prereqArrow: 'rgba(84, 105, 62, 0.75)',
    edgeDefault: 'rgba(142, 115, 91, 0.34)',
    edgeLocal: 'rgba(194, 112, 61, 0.72)',
    haloStroke: '#332820',
    labelOutline: 'rgba(245, 240, 230, 0.92)',
  };
}
