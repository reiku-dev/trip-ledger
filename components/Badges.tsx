'use client';

import { useEffect, useState } from 'react';
import { useApp } from '@/app/providers';
import { badges, type Badge } from '@/lib/badges';

/** Badges grid for the profile. */
export function BadgesCard() {
  const { snap, profile } = useApp();
  const list = badges(Object.values(snap.trips), profile);
  const got = list.filter(b => b.got);
  const [all, setAll] = useState(false);
  const shown = all ? list : [...got, ...list.filter(b => !b.got).slice(0, Math.max(0, 6 - got.length))];
  return (
    <section className="card">
      <div className="between"><h2>Badges</h2><span className="hint num">{got.length} of {list.length}</span></div>
      <div className="badges">
        {shown.map(b => <BadgeTile key={b.id} b={b} />)}
      </div>
      {!all && shown.length < list.length && <button type="button" className="link" style={{ marginTop: 10 }} onClick={() => setAll(true)}>See all {list.length} badges</button>}
    </section>
  );
}

function BadgeTile({ b }: { b: Badge }) {
  return (
    <div className={`badge${b.got ? ' got' : ''}`} title={b.how}>
      <span className="medal" aria-hidden="true">{b.icon}</span>
      <b>{b.name}</b>
      <small>{b.got ? b.how : b.progress ? `${b.progress[0]} of ${b.progress[1]}` : b.how}</small>
      {!b.got && b.progress && <span className="bprog"><i style={{ width: `${(b.progress[0] / b.progress[1]) * 100}%` }} /></span>}
    </div>
  );
}

/** Pops up once when a new badge is earned (checked on the home screen). */
export function NewBadgeToast() {
  const { snap, profile, user } = useApp();
  const [nu, setNu] = useState<Badge | null>(null);
  useEffect(() => {
    if (!snap.loaded || !user) return;
    const key = `tl.badges.${user.id}`;
    const got = badges(Object.values(snap.trips), profile).filter(b => b.got);
    let seen: string[] | null = null;
    try { seen = JSON.parse(localStorage.getItem(key) || 'null'); } catch { /* ignore */ }
    try { localStorage.setItem(key, JSON.stringify(got.map(b => b.id))); } catch { /* ignore */ }
    if (!seen) return; // first time: don't celebrate everything at once
    const fresh = got.find(b => !seen!.includes(b.id));
    if (fresh) setNu(fresh);
  }, [snap.loaded, snap.trips, profile, user]);
  if (!nu) return null;
  return (
    <button type="button" className="badge-pop" onClick={() => setNu(null)} aria-live="polite">
      <span className="medal">{nu.icon}</span>
      <span><small>New badge</small><b>{nu.name}</b><span>{nu.how}</span></span>
    </button>
  );
}
