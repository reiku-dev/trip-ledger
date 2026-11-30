'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useApp, useRequireUser } from '../providers';
import { DESTINATIONS, RATES_AS_OF } from '@/lib/currencies';
import { newId, normalize } from '@/lib/ledger';

export default function NewTripPage() {
  const user = useRequireUser();
  const { snap, store } = useApp();
  const router = useRouter();

  const latest = useMemo(() => Object.values(snap.trips).sort((a, b) => b.createdAt - a.createdAt)[0], [snap.trips]);
  const defaultMe = latest?.me || String(user?.user_metadata?.full_name || user?.user_metadata?.name || '').split(' ')[0] || '';

  const [name, setName] = useState('');
  const [destId, setDestId] = useState('PH');
  const [country, setCountry] = useState('');
  const [code, setCode] = useState('');
  const [sym, setSym] = useState('');
  const [rate, setRate] = useState('');
  const [me, setMe] = useState<string | null>(null);
  const [people, setPeople] = useState('');
  const [err, setErr] = useState('');

  if (!user) return <p className="empty center">Loading…</p>;

  const d = DESTINATIONS.find(x => x.id === destId)!;
  const other = d.id === 'OTHER';
  const curCode = other ? code.trim().toUpperCase() : d.cur;
  const curSym = other ? sym.trim() || (curCode ? curCode + ' ' : '') : d.sym;
  const local = curCode === 'PHP';
  const meVal = me ?? defaultMe;

  function pickDest(id: string) {
    setDestId(id);
    const x = DESTINATIONS.find(y => y.id === id)!;
    setRate(x.rate && x.cur !== 'PHP' ? String(x.rate) : '');
  }

  function create(e: React.FormEvent) {
    e.preventDefault();
    if (!store) return;
    if (other && !/^[A-Z]{3}$/.test(curCode)) return setErr('Enter a 3-letter currency code, like MYR or CNY.');
    const r = local ? 1 : parseFloat(rate);
    if (!local && !(r > 0)) return setErr('Enter the exchange rate (how many pesos one unit is worth).');
    const meName = meVal.trim();
    if (!meName) return setErr('Enter your name.');
    const members: string[] = [];
    [meName, ...people.split(/[\n,]+/).map(s => s.trim()).filter(Boolean)].forEach(m => {
      if (!members.some(x => x.toLowerCase() === m.toLowerCase())) members.push(m);
    });
    const ctry = other ? country.trim() || curCode : local ? 'Philippines' : d.country;
    const T = normalize({
      id: newId(),
      name: name.trim() || (local ? 'Local trip' : `${ctry} trip`),
      country: ctry,
      cur: curCode,
      sym: local ? '₱' : curSym,
      rate: r,
      members,
      me: meName,
      expenses: [],
      payments: [],
      view: 'PHP',
      lastCur: curCode,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    store.save(T);
    router.push(`/trip?id=${encodeURIComponent(T.id)}`);
  }

  const rateLabel = other ? `${curSym.trim() || '1 unit'}${curSym.trim() ? '1' : ''} = ₱` : `${d.sym.trim()}1 = ₱`;

  return (
    <>
      <header className="topbar"><Link className="back" href="/">‹ My trips</Link></header>
      <section>
        <h2>New trip</h2>
        <form className="stack" onSubmit={create} noValidate>
          <div className="field">
            <label className="label" htmlFor="nName">Trip name</label>
            <input type="text" id="nName" placeholder="e.g. Bicol road trip or Tokyo with the barkada" value={name} onChange={e => setName(e.target.value)} />
          </div>
          <div className="field">
            <label className="label" htmlFor="nDest">Where</label>
            <select id="nDest" value={destId} onChange={e => pickDest(e.target.value)}>
              {DESTINATIONS.map(x => (
                <option key={x.id} value={x.id}>{x.country}{x.cur && x.cur !== 'PHP' ? ` · ${x.cur}` : ''}</option>
              ))}
            </select>
          </div>
          {other && (
            <div className="row">
              <div className="field"><label className="label" htmlFor="nCountry">Country</label>
                <input type="text" id="nCountry" placeholder="e.g. Malaysia" value={country} onChange={e => setCountry(e.target.value)} /></div>
              <div className="field" style={{ flex: '0 1 110px' }}><label className="label" htmlFor="nCode">Currency code</label>
                <input type="text" id="nCode" maxLength={3} placeholder="MYR" autoCapitalize="characters" value={code} onChange={e => setCode(e.target.value)} /></div>
              <div className="field" style={{ flex: '0 1 100px' }}><label className="label" htmlFor="nSym">Symbol</label>
                <input type="text" id="nSym" maxLength={4} placeholder="RM" value={sym} onChange={e => setSym(e.target.value)} /></div>
            </div>
          )}
          {local ? (
            <p className="note">Local trip: everything is in pesos, no conversion.</p>
          ) : (
            <div className="field">
              <label className="label" htmlFor="nRate">Exchange rate</label>
              <div className="ratebox"><span>{rateLabel}</span>
                <input type="number" id="nRate" step="any" min="0" inputMode="decimal" value={rate} onChange={e => setRate(e.target.value)} /></div>
              <span className="hint">
                {other ? 'How many pesos one unit is worth. Check your bank or money changer.'
                  : `Approximate rate as of ${RATES_AS_OF}. Change it to your card or money changer rate. You can also change it later.`}
              </span>
            </div>
          )}
          <div className="field">
            <label className="label" htmlFor="nMe">Your name</label>
            <input type="text" id="nMe" autoComplete="given-name" value={meVal} onChange={e => setMe(e.target.value)} />
          </div>
          <div className="field">
            <label className="label" htmlFor="nPeople">Who else is coming</label>
            <textarea id="nPeople" rows={3} placeholder="One name per line, or separated by commas" value={people} onChange={e => setPeople(e.target.value)} />
            <span className="hint">You can add or remove people later.</span>
          </div>
          <p className="err" role="alert">{err}</p>
          <button className="btn mango big" type="submit">Create trip</button>
        </form>
      </section>
    </>
  );
}
