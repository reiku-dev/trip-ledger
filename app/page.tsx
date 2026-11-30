'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useApp, useRequireUser } from './providers';
import { parseBackup, peso, tripDates, tripTotalPHP, type Trip } from '@/lib/ledger';

function TripCard({ T }: { T: Trip }) {
  const local = T.cur === 'PHP';
  const n = T.expenses.length;
  const meta = [T.country, tripDates(T), `${T.members.length} ${T.members.length === 1 ? 'person' : 'people'}`].filter(Boolean).join(' · ');
  return (
    <Link className="tripcard" href={`/trip?id=${encodeURIComponent(T.id)}`}>
      <span className={`cc ${local ? 'local' : ''}`}>{local ? 'LOCAL' : T.cur}</span>
      <span className="tc-main">
        <span className="tc-name">{T.name}</span>
        <span className="tc-meta">{meta}</span>
      </span>
      <span className="tc-amt">
        {peso(tripTotalPHP(T))}
        <small>{n} expense{n === 1 ? '' : 's'}</small>
      </span>
    </Link>
  );
}

export default function HomePage() {
  const user = useRequireUser();
  const { snap, store, signOut, toast } = useApp();
  const router = useRouter();
  const [imp, setImp] = useState('');
  const [impErr, setImpErr] = useState('');

  if (!user) return <p className="empty center">Loading…</p>;

  const list = Object.values(snap.trips).sort((a, b) => b.createdAt - a.createdAt);
  const all = list.reduce((s, T) => s + tripTotalPHP(T), 0);

  function doImport() {
    try {
      const T = parseBackup(imp);
      store?.save(T);
      toast(`Imported "${T.name}".`);
      router.push(`/trip?id=${encodeURIComponent(T.id)}`);
    } catch (e) {
      setImpErr((e as Error).message);
    }
  }

  return (
    <>
      <header className="topbar">
        <div className="brandrow">
          <div className="logo sm" aria-hidden="true" />
          <h1 className="h1">My trips</h1>
        </div>
        <div className="who">
          <span className="hint">{user.email}</span>
          <button className="btn ghost sm" type="button" onClick={signOut}>Sign out</button>
        </div>
      </header>

      {list.length > 0 && (
        <p className="sub" style={{ margin: 0 }}>
          {list.length} trip{list.length === 1 ? '' : 's'} · {peso(all)} spent in total
          {snap.sync === 'offline' && ' · offline, changes will sync later'}
        </p>
      )}

      <Link className="btn mango big" href="/new" style={{ textAlign: 'center', textDecoration: 'none' }}>+ New trip</Link>

      <div className="trips">
        {!snap.loaded ? (
          <p className="empty">Loading your trips…</p>
        ) : list.length ? (
          list.map(T => <TripCard key={T.id} T={T} />)
        ) : (
          <div className="emptybox">
            <b>No trips yet.</b>
            <span>Tap &quot;New trip&quot; to start one, or bring in your Taiwan trip with &quot;Import a trip&quot; below.</span>
          </div>
        )}
      </div>

      <details className="imp">
        <summary>Import a trip from a backup</summary>
        <p className="hint" style={{ margin: 0 }}>
          In the old Trip Expense Splitter page, tap &quot;Copy backup data&quot; at the bottom, then paste it here. Inside a trip in this app,
          &quot;Copy backup data&quot; works the same way.
        </p>
        <textarea id="impText" rows={5} placeholder="Paste backup data here" value={imp} onChange={e => { setImp(e.target.value); setImpErr(''); }} />
        <div className="foot">
          <button className="btn ghost" type="button" onClick={doImport}>Import trip</button>
          <span className="err" role="alert">{impErr}</span>
        </div>
      </details>
    </>
  );
}
