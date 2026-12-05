/** Appearance: one design, light or dark. Auto follows the phone or computer. */
export type Mode = 'system' | 'light' | 'dark';
export const MODES: { id: Mode; label: string }[] = [
  { id: 'system', label: 'Auto' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
];
export const THEME_KEY = 'tl-theme';
const BG = { light: '#f6f6f7', dark: '#0b0b0c' };

/** Applies light or dark to <html> and remembers it on this device so the next load doesn't flash. */
export function applyTheme(mode: Mode) {
  const d = document.documentElement;
  if (mode === 'system') delete d.dataset.mode; else d.dataset.mode = mode;
  try { localStorage.setItem(THEME_KEY, JSON.stringify({ mode })); } catch { /* ignore */ }
  const dark = mode === 'dark' || (mode === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelectorAll('meta[name="theme-color"]').forEach(m => m.setAttribute('content', dark ? BG.dark : BG.light));
}

/** Inline script for <head>: sets the saved mode before the page paints. */
export const THEME_BOOT = `try{var t=JSON.parse(localStorage.getItem('${THEME_KEY}')||'{}');if(t.mode==='light'||t.mode==='dark')document.documentElement.dataset.mode=t.mode;}catch(e){}`;
