'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useApp, useFirstName, useRequireUser } from '../providers';
import { countryName, flag } from '@/lib/countries';

type Preview = { id: string; name: string; countryCode: string; cur: string; members: string[]; taken: string[] };

function JoinScreen() {
  const code = useSearchParams().get('code') || '';
  const user = useRequireUser();
  const { store, snap, toast } = useApp();
  const first = useFirstName();
  const router = useRouter();
  const [p, setP] = useState<Preview | null | undefined>(undefined);
  const [err, setErr] = useState('');
  const [pick, setPick] = useState('');
  const [custom, setCustom] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!store || !code) return;
    store.preview(code).then(setP).catch(e => { setErr((e as Error).message); setP(null); });
  }, [store, code]);

  if (!user) return <p className="empty center">Loading…</p>;
  if (!code) return <div className="emptybox"><b>This link is missing its invite code.</b><span>Ask for the invite link again.</span></div>;
  if (p === undefined) return <p className="empty center">{err || 'Opening invite…'}</p>;
  if (p === null) return (
    <div className="emptybox"><b>This invite link doesn&apos;t work</b><span>{err || 'It may have been reset. Ask the trip owner for a new link.'}</span><Link className="btn" href="/">Go to my trips</Link></div>
  );
  if (snap.trips[p.id]) return (
    <div className="emptybox"><b>You&apos;re already on “{p.name}”</b><Link className="btn" href={`/trip?id=${encodeURIComponent(p.id)}`}>Open trip</Link></div>
  );

  const taken = new Set(p.taken);
  const free = p.members.filter(m => !taken.has(m));
  const name = pick === '__new' ? custom.trim() : pick;

  async function join() {
    if (!store || !p) return;
    if (!name) return setErr('Pick your name, or type it if you’re not on the list.');
    setBusy(true); setErr('');
    try {
      const id = await store.join(code, name);
      const T = store.getSnapshot().trips[id];
      if (T && !T.members.some(m => m.toLowerCase() === name.toLowerCase())) store.save({ ...T, members: [...T.members, name], me: name, updatedAt: Date.now() });
      toast(`You joined “${p.name}”.`);
      router.replace(`/trip?id=${encodeURIComponent(id)}`);
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  }

  return (
    <>
      <header className="hello"><div><p className="hint">You&apos;re invited to</p><h1>{p.name}</h1></div></header>
      <section className="card stack">
        <p className="muted">{flag(p.countryCode)} {countryName(p.countryCode)}{p.cur && p.cur !== 'PHP' ? ` · ${p.cur}` : ''} · {p.members.length} people</p>
        <p>Join to see the trip&apos;s expenses, add your own, and see who owes whom. Everyone on the trip sees the same list.</p>
        <div className="field">
          <span className="label">Which one are you?</span>
          <div className="chips">
            {free.map(m => <button key={m} type="button" className="pick" aria-pressed={pick === m} onClick={() => setPick(m)}>{m}</button>)}
            <button type="button" className="pick" aria-pressed={pick === '__new'} onClick={() => { setPick('__new'); if (!custom) setCustom(first); }}>I&apos;m not on the list</button>
          </div>
          {pick === '__new' && <input type="text" aria-label="Your name" placeholder="Your name" value={custom} onChange={e => setCustom(e.target.value)} />}
          {taken.size > 0 && <span className="hint">Already joined: {[...taken].join(', ')}</span>}
        </div>
        <p className="err" role="alert">{err}</p>
        <button className="btn mango block" type="button" disabled={busy} onClick={join}>{busy ? 'Joining…' : 'Join trip'}</button>
      </section>
    </>
  );
}

export default function JoinPage() {
  return <Suspense fallback={<p className="empty center">Loading…</p>}><JoinScreen /></Suspense>;
}
