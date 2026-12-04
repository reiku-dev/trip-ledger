export const THEMES = [
  { id: 'pine', label: 'Pine', a: '#1f5c46', b: '#f2b632' },
  { id: 'ocean', label: 'Ocean', a: '#1c5d8f', b: '#f07a55' },
  { id: 'plum', label: 'Plum', a: '#5a3d8f', b: '#e9a23b' },
  { id: 'clay', label: 'Clay', a: '#a4472a', b: '#2c7d78' },
  { id: 'graphite', label: 'Graphite', a: '#2d3338', b: '#f2b632' },
] as const;
export type ThemeId = (typeof THEMES)[number]['id'];
export type Mode = 'system' | 'light' | 'dark';
export const isTheme = (x: unknown): x is ThemeId => THEMES.some(t => t.id === x);
export const THEME_KEY = 'tl-theme';

/** Applies the theme to <html> and remembers it on this device so the next load doesn't flash. */
export function applyTheme(accent: ThemeId, mode: Mode) {
  const d = document.documentElement;
  if (accent === 'pine') delete d.dataset.accent; else d.dataset.accent = accent;
  if (mode === 'system') delete d.dataset.mode; else d.dataset.mode = mode;
  try { localStorage.setItem(THEME_KEY, JSON.stringify({ accent, mode })); } catch { /* ignore */ }
  const bg = getComputedStyle(d).getPropertyValue('--bg').trim();
  document.querySelectorAll('meta[name="theme-color"]').forEach(m => m.setAttribute('content', bg || '#f2f4ef'));
}

/** Inline script for <head>: sets the saved theme before the page paints. */
export const THEME_BOOT = `try{var t=JSON.parse(localStorage.getItem('${THEME_KEY}')||'{}'),d=document.documentElement;if(t.accent&&t.accent!=='pine')d.dataset.accent=t.accent;if(t.mode==='light'||t.mode==='dark')d.dataset.mode=t.mode;}catch(e){}`;
