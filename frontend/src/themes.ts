export interface ThemeOption {
  id: string;
  num: number;
  label: string;
  shortName: string;
  mode: 'Light' | 'Dark';
  swatch: string;
  sidebarSwatch: string;
}

export const ERP_THEMES: ThemeOption[] = [
  { id: 'teal', num: 1, label: '1. Medical Teal Clean', shortName: 'Medical Teal', mode: 'Light', swatch: '#0d9488', sidebarSwatch: '#0f2933' },
  { id: 'sage', num: 2, label: '2. Eye-Care Sage Green', shortName: 'Sage Green', mode: 'Light', swatch: '#2e7d5b', sidebarSwatch: '#1b382a' },
  { id: 'paper', num: 3, label: '3. Warm Paper Comfort', shortName: 'Warm Paper', mode: 'Light', swatch: '#9a6b3f', sidebarSwatch: '#2e241d' },
  { id: 'sky', num: 4, label: '4. Calm Hospital Sky', shortName: 'Hospital Sky', mode: 'Light', swatch: '#0284c7', sidebarSwatch: '#102a43' },
  { id: 'sand', num: 5, label: '5. Warm Sand Neutral', shortName: 'Warm Sand', mode: 'Light', swatch: '#0f766e', sidebarSwatch: '#26292e' },
  { id: 'navy', num: 6, label: '6. Royal Navy Executive', shortName: 'Royal Navy', mode: 'Light', swatch: '#1d4ed8', sidebarSwatch: '#0f172a' },
  { id: 'indigo', num: 7, label: '7. Soft Clinical Indigo', shortName: 'Clinical Indigo', mode: 'Light', swatch: '#4f46e5', sidebarSwatch: '#1e1b4b' },
  { id: 'obsidian', num: 8, label: '8. Obsidian Emerald Dark', shortName: 'Obsidian Dark', mode: 'Dark', swatch: '#10b981', sidebarSwatch: '#060911' },
  { id: 'slatedark', num: 9, label: '9. Soft Slate Night Dark', shortName: 'Slate Night', mode: 'Dark', swatch: '#38bdf8', sidebarSwatch: '#0c111b' },
  { id: 'forestdark', num: 10, label: '10. Forest Eye-Rest Dark', shortName: 'Forest Dark', mode: 'Dark', swatch: '#48bb78', sidebarSwatch: '#09110d' },
];

export function getThemeMeta(themeId: string): ThemeOption {
  return ERP_THEMES.find((t) => t.id === themeId) || ERP_THEMES[0];
}

export function getNextTheme(currentId: string): ThemeOption {
  const idx = ERP_THEMES.findIndex((t) => t.id === currentId);
  const nextIdx = idx >= 0 ? (idx + 1) % ERP_THEMES.length : 0;
  return ERP_THEMES[nextIdx];
}

export function applyThemeDom(themeId: string): void {
  const valid = ERP_THEMES.some((t) => t.id === themeId) ? themeId : 'teal';
  document.documentElement.setAttribute('data-theme', valid);
  try {
    localStorage.setItem('manzar_erp_theme', valid);
  } catch {
    // ignore storage errors
  }
}

export function getSavedTheme(): string {
  try {
    const saved = localStorage.getItem('manzar_erp_theme');
    if (saved && ERP_THEMES.some((t) => t.id === saved)) return saved;
  } catch {
    // ignore
  }
  return 'teal';
}
