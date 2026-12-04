'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useApp, useFirstName, useRequireUser } from '../providers';
import { newId, normalize, parseBackup } from '@/lib/ledger';
import { FALLBACK_RATES, countryByCode, currencySymbol, provinceName } from '@/lib/countries';
import { passportState } from '@/lib/profile';
import { CountryButton, CountryPicker, ProvincePicker } from '@/components/ui';
import { PlacesField } from '@/components/TripExtras';

type RateInfo = { rate: string; note: string; loading: boolean };

export default function NewTripPage() {
  const user = useRequireUser();
  const { snap, store, profile, toast } = useApp();
  const firstName = useFirstName();
  const router = useRouter();
  const [mode, setMode] = useState<'new' | 'import'>('new');

  const latest = useMemo(() => Object.values(snap.trips).sort((a, b) => b.createdAt - a.createdAt)[0], [snap.trips]);
  const defaultMe = latest?.me || firstName;

  const [code, setCode] = useState('PH');
  const [picking, setPicking] = useState<'' | 'country' | 'prov'>('');
  const [provinces, setProvinces] = useState<string[]>([]);
  const [places, setPlaces] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [rate, setRate] = useState<RateInfo>({ rate: '', note: '', loading: false });
  const [me, setMe] = useState<string | null>(null);
  const [people, setPeople] = useState('');
  const [err, setErr] = useState('');
  const [imp, setImp] = useState('');
  const [impErr, setImpErr] = useState('');

  const c = countryByCode(code);
  const local = code === 'PH';
  const cur = c?.cur || 'USD';
  const sym = currencySymbol(cur);
  const sameCur = !local && cur === 'PHP';

  // Live rate when the destination changes.
  useEffect(() => {
    if (local || cur === 'PHP') { setRate({ rate: '', note: '', loading: false }); return; }
    let alive = true;
    setRate({ rate: FALLBACK_RATES[cur] ? String(FALLBACK_RATES[cur]) : '', note: '', loading: true });
    fetch(`/api/rate?cur=${cur}`).then(r => r.json()).then(j => {
      if (!alive) return;
      if (typeof j.rate === 'number') setRate({ rate: String(+j.rate.toFixed(j.rate < 0.1 ? 6 : 4)), note: `Today's rate (${j.date || 'latest'}). Change it to your card or money changer rate if different.`, loading: false });
      else throw new Error();
    }).catch(() => {
      if (alive) setRate(r => ({ ...r, loading: false, note: r.rate ? 'Approximate rate (couldn’t get today’s rate). Change it if needed.' : 'Enter how many pesos one unit is worth.' }));
    });
    return () => { alive = false; };
  }, [cur, local]);

  if (!user) return <p className="empty center">Loading…</p>;
  const meVal = me ?? defaultMe;
  const pp = passportState(profile, start || undefined);

  function create(e: React.FormEvent) {
    e.preventDefault();
    if (!store) return;
    const r = local || cur === 'PHP' ? 1 : parseFloat(rate.rate);
    if (!(r > 0)) return setErr('Enter the exchange rate (how many pesos one unit is worth).');
    if (end && start && end < start) return setErr('The end date is before the start date.');
    const meName = meVal.trim();
    if (!meName) return setErr('Enter your name.');
    const members: string[] = [];
    [meName, ...people.split(/[\n,]+/).map(s => s.trim()).filter(Boolean)].forEach(m => {
      if (!members.some(x => x.toLowerCase() === m.toLowerCase())) members.push(m);
    });
    const country = c?.name || code;
    const where = local && provinces.length ? provinceName(provinces[0]) : country;
    const T = normalize({
      id: newId(), name: name.trim() || `${where} trip`, country, countryCode: code, provinces: local ? provinces : [], places,
      startDate: start, endDate: end || start, cur: local ? 'PHP' : cur, sym: local ? '₱' : sym, rate: r,
      members, me: meName, expenses: [], payments: [], view: 'PHP', lastCur: local ? 'PHP' : cur, createdAt: Date.now(), updatedAt: Date.now(),
    });
    store.save(T);
    router.push(`/trip?id=${encodeURIComponent(T.id)}`);
  }

  function doImport() {
    try {
      const T = parseBackup(imp);
      store?.save(T);
      toast(`Imported "${T.name}".`);
      router.push(`/trip?id=${encodeURIComponent(T.id)}`);
    } catch (e) { setImpErr((e as Error).message); }
  }

  return (
    <>
      <header className="hello"><h1>New trip</h1></header>
      <div className="seg" role="tablist" aria-label="Start a trip">
        <button type="button" role="tab" aria-selected={mode === 'new'} onClick={() => setMode('new')}>Start fresh</button>
        <button type="button" role="tab" aria-selected={mode === 'import'} onClick={() => setMode('import')}>Import backup</button>
      </div>

      {mode === 'new' ? (
        <form className="card stack" onSubmit={create} noValidate>
          <div className="field">
            <span className="label">Where to?</span>
            <CountryButton code={code} onClick={() => setPicking('country')} />
          </div>

          {local ? (
            <div className="field">
              <span className="label">Provinces you&apos;ll visit</span>
              <div className="chips">
                {provinces.map(p => (
                  <span className="chip" key={p}>{provinceName(p)}
                    <button type="button" aria-label={`Remove ${provinceName(p)}`} onClick={() => setProvinces(v => v.filter(x => x !== p))}>×</button></span>
                ))}
                <button type="button" className="pick" onClick={() => setPicking('prov')}>+ Add province</button>
              </div>
              <span className="hint">Local trip: everything is in pesos. Provinces color your Philippines map.</span>
            </div>
          ) : null}

          {code && <PlacesField code={local ? 'PH' : code} value={places} onChange={setPlaces} provinces={local ? provinces : undefined} label={local ? 'Places you’ll visit (optional)' : 'Cities or places you’ll visit'} />}

          {local || sameCur ? null : (
            <div className="field">
              <label className="label" htmlFor="nRate">Exchange rate</label>
              <div className="ratebox"><span>{sym.trim()}1 = ₱</span>
                <input type="number" id="nRate" step="any" min="0" inputMode="decimal" value={rate.rate} onChange={e => setRate(r => ({ ...r, rate: e.target.value }))} /></div>
              <span className="hint">{rate.loading ? 'Getting today’s rate…' : rate.note}
                {rate.note.startsWith('Today') && <> <a href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer">Rates by Exchange Rate API</a></>}</span>
            </div>
          )}

          <div className="field">
            <label className="label" htmlFor="nName">Trip name</label>
            <input type="text" id="nName" placeholder={local ? 'e.g. Bicol road trip' : `e.g. ${c?.name || 'Tokyo'} with the barkada`} value={name} onChange={e => setName(e.target.value)} />
          </div>
          <div className="row">
            <div className="field"><label className="label" htmlFor="nStart">Start</label><input type="date" id="nStart" value={start} onChange={e => { setStart(e.target.value); if (!end || end < e.target.value) setEnd(e.target.value); }} /></div>
            <div className="field"><label className="label" htmlFor="nEnd">End</label><input type="date" id="nEnd" value={end} min={start || undefined} onChange={e => setEnd(e.target.value)} /></div>
          </div>
          {!local && (pp.state === 'soon' || pp.state === 'expired') && (
            <div className={`alert ${pp.state === 'expired' ? 'bad' : 'warn'}`}>
              <span><b>{pp.state === 'expired' ? 'Your passport will be expired' : `Your passport has only ${pp.days} days left${start ? ' on the start date' : ''}`}</b>
                Many countries require at least 6 months of validity on arrival.</span>
            </div>
          )}
          <div className="field"><label className="label" htmlFor="nMe">Your name</label>
            <input type="text" id="nMe" autoComplete="given-name" value={meVal} onChange={e => setMe(e.target.value)} /></div>
          <div className="field"><label className="label" htmlFor="nPeople">Who else is coming</label>
            <textarea id="nPeople" rows={3} placeholder="One name per line, or separated by commas" value={people} onChange={e => setPeople(e.target.value)} />
            <span className="hint">You can add or remove people later.</span></div>
          <p className="err" role="alert">{err}</p>
          <button className="btn mango block" type="submit">Create trip</button>
        </form>
      ) : (
        <div className="card stack">
          <p>Bring in a trip from the old Trip Expense Splitter page or another Trip Ledger account.</p>
          <ol className="hint" style={{ margin: 0, paddingLeft: 18 }}>
            <li>In the old page (or in a trip&apos;s settings here), tap <b>Copy backup data</b>.</li>
            <li>Paste it below and tap <b>Import trip</b>.</li>
          </ol>
          <textarea rows={6} placeholder="Paste backup data here" value={imp} onChange={e => { setImp(e.target.value); setImpErr(''); }} aria-label="Backup data" />
          <p className="err" role="alert">{impErr}</p>
          <button className="btn block" type="button" onClick={doImport} disabled={!imp.trim()}>Import trip</button>
        </div>
      )}

      {picking === 'country' && <CountryPicker value={code} onClose={() => setPicking('')} onPick={x => { if (x !== code) setPlaces([]); setCode(x); setPicking(''); }} />}
      {picking === 'prov' && <ProvincePicker value={provinces} onClose={() => setPicking('')} onToggle={p => setProvinces(v => (v.includes(p) ? v.filter(x => x !== p) : [...v, p]))} />}
    </>
  );
}
