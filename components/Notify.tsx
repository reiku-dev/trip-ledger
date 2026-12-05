'use client';

import { useEffect, useState } from 'react';
import { useApp } from '@/app/providers';
import { disablePush, enablePush, pushReady, pushState, resave, sendTest } from '@/lib/push';
import { platform } from './InstallPrompt';

function usePush() {
  const { sb } = useApp();
  const [state, setState] = useState<'on' | 'off' | 'blocked' | 'unsupported' | ''>('');
  useEffect(() => {
    pushState().then(st => { setState(st); if (st === 'on' && sb) void resave(sb).catch(() => {}); }).catch(() => setState('unsupported'));
  }, [sb]);
  return [state, setState] as const;
}

const WHAT = ['A friend adds an expense to your trip', 'Someone says they paid you (so you can confirm)', 'Your payment is confirmed', 'Someone adds you to a trip', 'Your flight is tomorrow'];

/** Notifications row on the profile: a switch, a test button, and what you'll get on request. */
export function NotifyCard() {
  const { sb, toast } = useApp();
  const [state, setState] = usePush();
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState(false);
  if (!pushReady() || !state) return null;
  const p = platform();
  const iosNeedsInstall = p.ios && !p.standalone;
  const can = !iosNeedsInstall && state !== 'unsupported' && state !== 'blocked';
  async function flip() {
    if (!sb || busy) return;
    setBusy(true);
    try {
      if (state === 'on') { await disablePush(sb); setState('off'); toast('Notifications are off on this phone.'); }
      else { await enablePush(sb); setState('on'); toast('Notifications are on.'); }
    } catch (e) { toast((e as Error).message); setState(await pushState()); }
    setBusy(false);
  }
  return (
    <section className="card notify">
      <div className="notify-row">
        <span className="notify-i" aria-hidden="true">🔔</span>
        <span className="notify-t"><b>Notifications</b>
          <small>{iosNeedsInstall ? 'Add the app to your Home Screen first' : state === 'unsupported' ? 'Not available in this browser' : state === 'blocked' ? 'Blocked in your browser settings' : state === 'on' ? 'On for this phone' : 'Off'}</small></span>
        {can && <button type="button" role="switch" aria-checked={state === 'on'} aria-label="Notifications" className="switch" disabled={busy} onClick={flip}><i /></button>}
      </div>
      <div className="notify-links">
        {state === 'on' && <button type="button" className="link" disabled={busy} onClick={async () => {
          if (!sb) return;
          setBusy(true);
          try { await sendTest(sb); toast('Test sent. It should pop up in a few seconds.'); } catch (e) { toast((e as Error).message); }
          setBusy(false);
        }}>Send a test</button>}
        <button type="button" className="link" onClick={() => setInfo(v => !v)}>{info ? 'Hide' : 'What you’ll get'}</button>
      </div>
      {info && <ul className="notify-list">{WHAT.map(w => <li key={w}>{w}</li>)}</ul>}
      {info && iosNeedsInstall && <p className="hint">On iPhone: Share → Add to Home Screen, open Trip Ledger from there, then turn this on.</p>}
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
