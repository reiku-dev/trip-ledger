'use client';

import { useEffect, useState } from 'react';
import { useApp } from '@/app/providers';
import { disablePush, enablePush, pushReady, pushState } from '@/lib/push';
import { platform } from './InstallPrompt';

function usePush() {
  const [state, setState] = useState<'on' | 'off' | 'blocked' | 'unsupported' | ''>('');
  useEffect(() => { pushState().then(setState).catch(() => setState('unsupported')); }, []);
  return [state, setState] as const;
}

const WHAT = ['A friend adds an expense to your trip', 'Someone says they paid you (so you can confirm)', 'Your payment is confirmed', 'Someone adds you to a trip', 'Your flight is tomorrow'];

/** Notifications section on the profile. */
export function NotifyCard() {
  const { sb, toast } = useApp();
  const [state, setState] = usePush();
  const [busy, setBusy] = useState(false);
  if (!pushReady() || !state) return null;
  const p = platform();
  const iosNeedsInstall = p.ios && !p.standalone;
  async function on() {
    if (!sb) return;
    setBusy(true);
    try { await enablePush(sb); setState('on'); toast('Notifications are on.'); } catch (e) { toast((e as Error).message); setState(await pushState()); }
    setBusy(false);
  }
  return (
    <section className="card">
      <div className="between"><h2>Notifications</h2>{state === 'on' && <span className="tag soft">On</span>}</div>
      {iosNeedsInstall ? <p className="hint">On iPhone, add Trip Ledger to your Home Screen first (Share → Add to Home Screen), open it from there, then turn on notifications here.</p>
        : state === 'unsupported' ? <p className="hint">This browser can’t show notifications. Open Trip Ledger in Chrome (or install the app) to get them.</p>
        : state === 'blocked' ? <p className="hint">Notifications are blocked for this site. Allow them in your browser’s site settings, then come back here.</p>
        : (<>
          <ul className="notify-list">{WHAT.map(w => <li key={w}>{w}</li>)}</ul>
          {state === 'on'
            ? <button type="button" className="btn ghost block" disabled={busy} onClick={async () => { if (!sb) return; setBusy(true); await disablePush(sb).catch(() => {}); setState('off'); setBusy(false); }}>Turn off on this phone</button>
            : <button type="button" className="btn mango block" disabled={busy} onClick={on}>{busy ? 'Turning on…' : 'Turn on notifications'}</button>}
        </>)}
    </section>
  );
}

/** One-time nudge on the home screen for people on shared trips. */
export function NotifyNudge() {
  const { sb, snap, toast, user } = useApp();
  const [state, setState] = usePush();
  const [hide, setHide] = useState(true);
  const key = `tl.notify.nudge.${user?.id}`;
  useEffect(() => { try { setHide(!!localStorage.getItem(key)); } catch { setHide(false); } }, [key]);
  const shared = Object.values(snap.trips).some(t => t.accounts.length > 1);
  if (!pushReady() || state !== 'off' || hide || !shared) return null;
  const p = platform();
  if (p.ios && !p.standalone) return null;
  const close = () => { setHide(true); try { localStorage.setItem(key, '1'); } catch { /* ignore */ } };
  return (
    <div className="nudge">
      <span className="nudge-i" aria-hidden="true">🔔</span>
      <span><b>Know when friends add expenses or pay you</b><br /><small>Turn on notifications for this phone.</small></span>
      <button type="button" className="btn sm mango" onClick={async () => {
        if (!sb) return;
        try { await enablePush(sb); setState('on'); toast('Notifications are on.'); } catch (e) { toast((e as Error).message); }
        close();
      }}>Turn on</button>
      <button type="button" className="icon-btn" aria-label="Not now" onClick={close}>×</button>
    </div>
  );
}
