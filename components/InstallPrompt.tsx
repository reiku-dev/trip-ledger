'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';

type BIP = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };
declare global { interface Window { __bip?: BIP | null } }

const KEY = 'tl.install.dismissed';
const RESUME = 'tl.resume';
const DAYS = 3;

export function platform() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return { standalone: false, ios: false, android: false, inApp: false };
  const ua = navigator.userAgent;
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const android = /Android/.test(ua);
  // Messenger, Facebook, Instagram, TikTok and similar open links in their own browser,
  // which can't install apps and where Google blocks sign-in.
  const inApp = /FBAN|FBAV|FB_IAB|FBIOS|Instagram|Messenger|Line\/|MicroMessenger|musical_ly|TikTok|Snapchat/i.test(ua);
  return { standalone, ios, android, inApp };
}

/** Where to continue after installing: the invite or trip that was opened, not the home screen. */
function rememberPlace() {
  const here = location.pathname + location.search;
  const next = location.pathname === '/login' ? new URLSearchParams(location.search).get('next') || '' : here;
  if (/^\/(join|trip)\b/.test(next)) try { localStorage.setItem(RESUME, JSON.stringify({ path: next, at: Date.now() })); } catch { /* ignore */ }
}

export async function installNow() {
  const e = window.__bip;
  if (!e) return false;
  rememberPlace();
  await e.prompt();
  const r = await e.userChoice.catch(() => ({ outcome: 'dismissed' as const }));
  window.__bip = null;
  window.dispatchEvent(new Event('tl-bip'));
  return r.outcome === 'accepted';
}

/** Shows "Install app" as soon as someone opens the site or an invite link. */
export default function InstallPrompt() {
  const path = usePathname();
  const router = useRouter();
  const [mode, setMode] = useState<'' | 'native' | 'ios' | 'inapp'>('');
  const [open, setOpen] = useState(false);
  const p = platform();

  // Opened from the home screen right after installing: go back to the invite that was open.
  useEffect(() => {
    if (!p.standalone || path !== '/') return;
    try {
      const r = JSON.parse(localStorage.getItem(RESUME) || 'null');
      localStorage.removeItem(RESUME);
      if (r && Date.now() - r.at < 864e5 && /^\/(join|trip)\b/.test(r.path)) router.replace(r.path);
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (p.standalone) return;
    const snoozed = () => { try { return Date.now() - Number(localStorage.getItem(KEY) || 0) < DAYS * 864e5; } catch { return false; } };
    const pick = () => {
      if (p.inApp) return 'inapp';
      if (window.__bip) return 'native';
      // iPhone keeps home screen apps' sign-in separate from Safari, so suggest it after joining, not before.
      if (p.ios && !/^\/(login|join|auth)/.test(path)) return 'ios';
      return '';
    };
    const update = () => {
      const m = pick();
      setMode(m);
      if (m && (m === 'inapp' || !snoozed())) setOpen(true);
      if (!m) setOpen(false);
    };
    const t = setTimeout(update, 900);
    window.addEventListener('tl-bip', update);
    return () => { clearTimeout(t); window.removeEventListener('tl-bip', update); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  if (!open || !mode) return null;
  const close = () => { setOpen(false); if (mode !== 'inapp') try { localStorage.setItem(KEY, String(Date.now())); } catch { /* ignore */ } };
  const chrome = `intent://${location.host}${location.pathname}${location.search}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(location.href)};end`;

  return (
    <>
      <div className="sheet-backdrop" onClick={close} />
      <div className="sheet install" role="dialog" aria-modal="true" aria-label="Install Trip Ledger">
        <div className="grab" />
        <div className="inst-head">
          <img src="/icons/icon-192.png" alt="" width={56} height={56} />
          <div><h2>{mode === 'inapp' ? 'Open in your browser' : 'Install Trip Ledger'}</h2>
            <p className="hint">{mode === 'inapp' ? 'This page opened inside another app.' : 'Free · no app store needed'}</p></div>
        </div>

        {mode === 'native' && (<>
          <ul className="inst-perks">
            <li>Opens from your home screen like any app</li>
            <li>Works offline: add expenses with no signal</li>
            <li>Faster to log expenses on the go</li>
          </ul>
          <button type="button" className="btn mango block" onClick={async () => { const ok = await installNow(); setOpen(false); if (!ok) close(); }}>Install app</button>
          <button type="button" className="btn ghost block" onClick={close}>Not now</button>
        </>)}

        {mode === 'ios' && (<>
          <ol className="inst-steps">
            <li>Tap the <b>Share</b> button <span className="ios-share" aria-label="Share icon">⬆︎</span> at the bottom of Safari</li>
            <li>Scroll down and tap <b>Add to Home Screen</b></li>
            <li>Tap <b>Add</b>. Trip Ledger is now on your home screen.</li>
          </ol>
          <button type="button" className="btn block" onClick={close}>Got it</button>
        </>)}

        {mode === 'inapp' && (<>
          <p>To sign in with Google and install the app, open this link in {p.ios ? 'Safari' : 'Chrome'}. Google sign-in doesn’t work inside Messenger, Facebook or Instagram.</p>
          {p.android ? (
            <a className="btn mango block" href={chrome}>Open in Chrome</a>
          ) : (
            <ol className="inst-steps">
              <li>Tap <b>•••</b> (top or bottom corner)</li>
              <li>Tap <b>Open in Safari</b> or <b>Open in browser</b></li>
            </ol>
          )}
          <button type="button" className="btn ghost block" onClick={async () => {
            try { await navigator.clipboard.writeText(location.href); setOpen(false); } catch { /* ignore */ }
          }}>Copy link instead</button>
          <button type="button" className="btn ghost block" onClick={close}>Continue here</button>
        </>)}
      </div>
    </>
  );
}

/** "Install app" button for Profile, shown only when the browser can install it. */
export function InstallRow() {
  const [can, setCan] = useState(false);
  useEffect(() => {
    const u = () => setCan(!!window.__bip && !platform().standalone);
    u();
    window.addEventListener('tl-bip', u);
    return () => window.removeEventListener('tl-bip', u);
  }, []);
  if (!can) return null;
  return <button type="button" className="btn mango block" onClick={() => { void installNow(); }}>Install Trip Ledger app</button>;
}
