'use client';

import { useEffect, useState } from 'react';
import { useApp } from '@/app/providers';
import type { Buddy } from '@/lib/store';
import type { Trip } from '@/lib/ledger';
import { ping } from '@/lib/push';

/** People you've been on a trip with in the app. Shows the saved list first, then refreshes. */
export function useBuddies() {
  const { store } = useApp();
  const [list, setList] = useState<Buddy[]>(() => store?.cachedBuddies() ?? []);
  const [state, setState] = useState<'loading' | 'ok' | 'setup' | 'offline'>('loading');
  useEffect(() => {
    if (!store) return;
    let ok = true;
    setList(store.cachedBuddies());
    store.buddies().then(l => { if (ok) { setList(l); setState('ok'); } })
      .catch((e: Error) => { if (ok) setState(e.message === 'setup' ? 'setup' : 'offline'); });
    return () => { ok = false; };
  }, [store]);
  return { list, state };
}

const first = (b: Buddy) => b.memberName || b.displayName.split(/\s+/)[0] || 'Friend';

/**
 * The name a buddy goes by on this trip. If the trip already has someone with that name who
 * hasn't joined with an account (added by hand earlier), that person becomes them.
 */
export function nameFor(b: Buddy, members: string[], linked: string[]) {
  const base = first(b);
  const same = members.find(m => m.toLowerCase() === base.toLowerCase());
  if (same && !linked.includes(same)) return same;
  if (!same) return base;
  const last = b.displayName.split(/\s+/).slice(1).join(' ');
  let n = last ? `${base} ${last[0].toUpperCase()}.` : `${base} 2`;
  for (let i = 2; members.some(m => m.toLowerCase() === n.toLowerCase()); i++) n = `${base} ${i}`;
  return n;
}

function Chip({ b, on, busy, onClick }: { b: Buddy; on?: boolean; busy?: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`buddy${on ? ' on' : ''}`} aria-pressed={on} disabled={busy} onClick={onClick}
      title={b.displayName && b.displayName !== first(b) ? b.displayName : undefined}>
      <span className="ini" aria-hidden="true">{on ? '✓' : first(b).slice(0, 1).toUpperCase()}</span>
      <span>{first(b)}</span>
      <small>{busy ? 'adding…' : `${b.trips} trip${b.trips === 1 ? '' : 's'}`}</small>
    </button>
  );
}

/** On the New trip form: tap past travel buddies to bring them along. */
export function BuddyPicker({ picked, onToggle }: { picked: string[]; onToggle: (b: Buddy) => void }) {
  const { list, state } = useBuddies();
  if (!list.length) return null;
  return (
    <div className="field"><span className="label">Traveled with you before</span>
      <div className="buddies">{list.slice(0, 24).map(b => <Chip key={b.userId} b={b} on={picked.includes(b.userId)} onClick={() => onToggle(b)} />)}</div>
      <span className="hint">They’re added right away and the trip shows up in their app. No invite link needed.{state === 'offline' ? ' You’re offline, so they’ll be added when you’re back online.' : ''}</span>
    </div>
  );
}

/** In Trip settings: add a past travel buddy to this trip. */
export function BuddyAdd({ T, update }: { T: Trip; update: (fn: (t: Trip) => void) => void }) {
  const { store, toast, sb } = useApp();
  const { list, state } = useBuddies();
  const [busy, setBusy] = useState('');
  const onTrip = new Set(T.accounts.map(a => a.userId));
  const left = list.filter(b => !onTrip.has(b.userId));
  if (state === 'setup' && T.accounts.length) return <span className="hint">To add past travel buddies without a link, run <b>0006_travel_buddies.sql</b> in Supabase.</span>;
  if (!left.length) return null;
  async function add(b: Buddy) {
    if (!store || busy) return;
    const name = nameFor(b, T.members, T.accounts.map(a => a.memberName));
    setBusy(b.userId);
    try {
      if (!T.members.includes(name)) update(t => { if (!t.members.includes(name)) t.members.push(name); });
      await store.addBuddy(T.id, b.userId, name);
      void ping(sb, undefined, { event: 'buddy-added', tripId: T.id, userId: b.userId });
      toast(`${name} is on the trip. It now shows up in their app.`);
    } catch (e) { toast((e as Error).message); }
    setBusy('');
  }
  return (
    <div className="stack" style={{ gap: 6 }}>
      <span className="hint" style={{ fontWeight: 600 }}>Add someone you’ve traveled with</span>
      <div className="buddies">{left.slice(0, 24).map(b => <Chip key={b.userId} b={b} busy={busy === b.userId} onClick={() => add(b)} />)}</div>
    </div>
  );
}
