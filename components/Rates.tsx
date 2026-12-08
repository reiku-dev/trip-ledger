'use client';

import { useState } from 'react';
import { symOf, tripCurs, type Trip } from '@/lib/ledger';
import { countryByCode, countryName, currencySymbol, FALLBACK_RATES, flag } from '@/lib/countries';
import { CountryPicker } from './ui';

type Update = (fn: (t: Trip) => void) => void;

async function todaysRate(cur: string) {
  const j = await (await fetch(`/api/rate?cur=${cur}`)).json();
  if (typeof j.rate !== 'number') throw new Error();
  return { v: +j.rate.toFixed(j.rate < 0.1 ? 6 : 4), date: j.date as string };
}

/** One currency's rate, with a button for today's rate. */
function RateRow({ T, cur, update, label }: { T: Trip; cur: string; update: Update; label: React.ReactNode }) {
  const rate = cur === T.cur ? T.rate : T.more.find(m => m.cur === cur)?.rate ?? 1;
  const [txt, setTxt] = useState(String(rate));
  const [note, setNote] = useState('');
  const set = (v: number) => update(t => { if (cur === t.cur) t.rate = v; for (const m of t.more) if (m.cur === cur) m.rate = v; });
  return (
    <div className="rate-row">
      <span className="rr-l">{label}</span>
      <div className="ratebox"><span>{symOf(T, cur).trim()}1 = ₱</span>
        <input type="number" min="0" step="any" inputMode="decimal" aria-label={`Pesos per 1 ${cur}`} value={txt}
          onChange={e => { setTxt(e.target.value); const v = parseFloat(e.target.value); if (v > 0) set(v); }} />
        <button type="button" className="btn soft sm" onClick={async () => {
          setNote('Getting today’s rate…');
          try { const r = await todaysRate(cur); setTxt(String(r.v)); set(r.v); setNote(`Today’s rate (${r.date || 'latest'}).`); }
          catch { setNote('Couldn’t get today’s rate. Check your connection.'); }
        }}>Today&apos;s rate</button></div>
      {note && <span className="hint">{note}{note.startsWith('Today') && <> <a href="https://www.exchangerate-api.com" target="_blank" rel="noopener noreferrer">Rates By Exchange Rate API</a></>}</span>}
    </div>
  );
}

/** Countries on the trip, the exchange rate of each currency, and which currency totals are shown in. */
export function CountriesField({ T, update }: { T: Trip; update: Update }) {
  const [pick, setPick] = useState(false);
  const [err, setErr] = useState('');
  const curs = tripCurs(T).filter(c => c !== 'PHP');
  const used = (cur: string) => T.expenses.some(e => e.cur === cur) || T.payments.some(p => p.cur === cur);
  return (
    <div className="field countries">
      <span className="label">Countries and exchange rates</span>
      {T.countryCode && T.countryCode !== 'PH' && (
        <RateRow T={T} cur={T.cur} update={update} label={<>{flag(T.countryCode)} <b>{countryName(T.countryCode)}</b> <span className="muted">{T.cur}</span></>} />
      )}
      {T.more.map(m => (
        <div key={m.code} className="stop">
          {m.cur !== 'PHP' && m.cur !== T.cur && T.more.find(x => x.cur === m.cur) === m
            ? <RateRow T={T} cur={m.cur} update={update} label={<>{flag(m.code)} <b>{countryName(m.code)}</b> <span className="muted">{m.cur}</span></>} />
            : <span className="rr-l">{flag(m.code)} <b>{countryName(m.code)}</b> <span className="muted">{m.cur === 'PHP' ? 'pesos' : `${m.cur}, same rate as above`}</span></span>}
          <button type="button" className="link" onClick={() => {
            const still = T.more.some(x => x !== m && x.cur === m.cur) || m.cur === T.cur;
            if (!still && used(m.cur)) { setErr(`Some expenses are in ${m.cur}. Change them to another currency before removing ${countryName(m.code)}.`); return; }
            setErr('');
            update(t => { t.more = t.more.filter(x => x.code !== m.code); if (!tripCursOf(t).includes(t.view)) t.view = 'PHP'; });
          }}>Remove</button>
        </div>
      ))}
      <button type="button" className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => setPick(true)}>+ Add another country</button>
      <p className="err" role="alert">{err}</p>
      {curs.length > 0 && <span className="hint">All amounts recalculate when you change a rate. Use your card or money changer rate for exact totals.</span>}
      {curs.length > 0 && (
        <div className="between" style={{ marginTop: 6 }}><span className="label">Show totals in</span>
          <div className="seg inline" role="radiogroup" aria-label="Show totals in">
            {tripCurs(T).map(c => <label key={c}><input type="radio" name="sView" checked={T.view === c} onChange={() => update(t => { t.view = c; })} />{c === 'PHP' ? '₱ Peso' : symOf(T, c).trim()}</label>)}
          </div></div>
      )}
      {pick && (
        <CountryPicker value="" title="Add a country to this trip" onClose={() => setPick(false)} onPick={async code => {
          setPick(false);
          if (code === T.countryCode || T.more.some(m => m.code === code)) return;
          const cur = countryByCode(code)?.cur || 'USD';
          const known = cur === 'PHP' ? 1 : cur === T.cur ? T.rate : T.more.find(m => m.cur === cur)?.rate;
          update(t => { t.more.push({ code, cur, rate: known ?? FALLBACK_RATES[cur] ?? 1, sym: currencySymbol(cur) }); });
          if (known == null) {
            try { const r = await todaysRate(cur); update(t => { for (const m of t.more) if (m.cur === cur) m.rate = r.v; }); } catch { /* keep the fallback */ }
          }
        }} />
      )}
    </div>
  );
}

const tripCursOf = (t: Trip) => tripCurs(t);
