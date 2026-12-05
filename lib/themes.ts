/** The two looks, picked in Profile → Appearance. Each is a complete light or dark theme. */
export const THEMES = [
  { id: 'pass', label: 'Boarding Pass', hint: 'Light · navy and coral', a: '#0f1b2d', b: '#ff6a4d', bg: '#eef1f4' },
  { id: 'night', label: 'Night Market', hint: 'Dark · lime and violet', a: '#c8f169', b: '#b7a4ff', bg: '#0e1110' },
] as const;
export type ThemeId = (typeof THEMES)[number]['id'];
export type Mode = 'system' | 'light' | 'dark';
export const isTheme = (x: unknown): x is ThemeId => THEMES.some(t => t.id === x);
export const THEME_KEY = 'tl-theme';

/** Applies the theme to <html> and remembers it on this device so the next load doesn't flash. */
export function applyTheme(theme: ThemeId) {
  const d = document.documentElement;
  if (theme === 'pass') delete d.dataset.theme; else d.dataset.theme = theme;
  try { localStorage.setItem(THEME_KEY, JSON.stringify({ theme })); } catch { /* ignore */ }
  const bg = THEMES.find(t => t.id === theme)?.bg ?? '#eef1f4';
  document.querySelectorAll('meta[name="theme-color"]').forEach(m => m.setAttribute('content', bg));
}

/** Inline script for <head>: sets the saved theme before the page paints. */
export const THEME_BOOT = `try{var t=JSON.parse(localStorage.getItem('${THEME_KEY}')||'{}');if(t.theme==='night')document.documentElement.dataset.theme='night';}catch(e){}`;
