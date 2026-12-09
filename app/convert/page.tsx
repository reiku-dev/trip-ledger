'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useApp, useRequireUser } from '../providers';
import { DESTINATIONS } from '@/lib/currencies';
import { flag } from '@/lib/countries';
import { Sheet } from '@/components/ui';

type Cur = { cur: string; sym: string; country: string; id: string; rate: number };
// One entry per currency (first country that uses it), plus pesos.
const ALL: Cur[] = Object.values(Object.fromEntries([...DESTINATIONS].reverse().map(d => [d.cur, { cur: d.cur, sym: d.sym, country: d.country.replace(/ \(.*\)$/, ''), id: d.id, rate: d.rate }])));
const KEY = 'tl:convert-favs';
const SPANS = [['1w', '1 week'], ['1m', '1 month'], ['6m', '6 months'], ['1y', '1 year']] as const;
const fmt = (n: number, cur: string) => (Number.isFinite(n) ? n.toLocaleString('en-PH', { maximumFractionDigits: ['JPY', 'KRW', 'VND', 'IDR'].includes(cur) ? 0 : 2 }) : '—');

export default function ConvertPage() {
  const user = useRequireUser();
  const { snap } = useApp();
  // Start with the currencies of your trips.
  const tripCurs = useMemo(() => [...new Set(Object.values(snap.trips).flatMap(T => [T.cur, ...T.more.map(m => m.cur)]).filter(c => c && c !== 'PHP'))], [snap.trips]);
  const [favs, setFavs] = useState<string[]>([]);
  useEffect(() => {
    let saved: string[] | null = null;
    try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { /* private mode */ }
    setFavs(saved?.length ? saved : [...new Set([...tripCurs, 'USD', 'JPY', 'KRW', 'SGD', 'EUR'])].filter(c => ALL.some(x => x.cur === c)).slice(0, 5));
  }, [tripCurs]);
  const saveFavs = (f: string[]) => { setFavs(f); try { localStorage.setItem(KEY, JSON.stringify(f)); } catch { /* ignore */ } };
  const [amt, setAmt] = useState('1000');
  const [base, setBase] = useState('PHP');
  const [live, setLive] = useState<Record<string, number>>({});
  const [adding, setAdding] = useState(false);
  const [chart, setChart] = useState<string | null>(null);

  useEffect(() => {
    let ok = true;
    for (const c of [...favs, base].filter(c => c !== 'PHP' && !live[c])) {
      fetch(`/api/rate?cur=${c}`).then(r => r.json()).then(j => { if (ok && typeof j.rate === 'number') setLive(x => ({ ...x, [c]: j.rate })); }).catch(() => {});
    }
    return () => { ok = false; };
  }, [favs, base]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!user) return <p className="empty center">Loading…</p>;

  const info = (c: string) => ALL.find(x => x.cur === c) ?? { cur: c, sym: c, country: c, id: '', rate: 0 };
  const php = (c: string) => (c === 'PHP' ? 1 : live[c] ?? info(c).rate); // pesos per 1 unit
  const value = parseFloat(amt) || 0;
  const inPhp = value * php(base);
  const list = ['PHP', ...favs].filter((c, i, a) => c !== base && a.indexOf(c) === i);

  return (
    <>
      <header className="topbar"><Link className="back" href="/">‹ Trips</Link></header>
      <h1 style={{ margin: '0 0 4px' }}>Converter</h1>
      <section className="card">
        <span className="label">Amount</span>
        <div className="conv-base">
          <select aria-label="From currency" value={base} onChange={e => setBase(e.target.value)}>
            {ALL.map(c => <option key={c.cur} value={c.cur}>{flag(c.id === 'PH' ? 'PH' : c.id)} {c.cur}</option>)}
          </select>
          <input type="number" inputMode="decimal" min="0" aria-label={`Amount in ${base}`} value={amt} onChange={e => setAmt(e.target.value)} />
        </div>
      </section>
      <section className="card">
        <div className="between"><h2>Favorite currencies</h2><button type="button" className="btn soft sm" onClick={() => setAdding(true)}>+ Add</button></div>
        <div className="list">
          {list.map(c => {
            const i = info(c);
            const v = inPhp / php(c);
            return (
              <div className="item" key={c}>
                <span className="lead" aria-hidden="true">{flag(i.id || 'PH')}</span>
                <button type="button" className="t" style={{ background: 'none', border: 0, padding: 0, font: 'inherit', textAlign: 'left', color: 'inherit', cursor: 'pointer' }}
                  onClick={() => (c === 'PHP' ? setBase('PHP') : setChart(c))}>{c}</button>
                <span className="s">{i.country}{c !== 'PHP' && ` · ₱${php(c).toLocaleString('en-PH', { maximumFractionDigits: php(c) < 1 ? 4 : 2 })} per 1${live[c] ? '' : ' (saved rate)'}`}</span>
                <span className="v"><b className="num">{i.sym.trim()} {fmt(v, c)}</b>
                  {c !== 'PHP' && <small><button type="button" className="link" onClick={() => saveFavs(favs.filter(x => x !== c))}>Remove</button></small>}</span>
              </div>
            );
          })}
        </div>
        <p className="credit">Tap a currency to see its rate over time. Live rates by <a href="https://www.exchangerate-api.com" target="_blank" rel="noopener noreferrer">Exchange Rate API</a>; history from the European Central Bank via <a href="https://frankfurter.dev" target="_blank" rel="noopener noreferrer">Frankfurter</a>.</p>
      </section>
      {adding && (
        <Sheet title="Add a currency" onClose={() => setAdding(false)}>
          <div className="list">
            {ALL.filter(c => c.cur !== 'PHP' && !favs.includes(c.cur)).map(c => (
              <button key={c.cur} type="button" className="item btnlike" onClick={() => { saveFavs([...favs, c.cur]); setAdding(false); }}>
                <span className="lead" aria-hidden="true">{flag(c.id)}</span><span className="t">{c.cur}</span><span className="s">{c.country}</span>
              </button>
            ))}
          </div>
        </Sheet>
      )}
      {chart && <RateChart cur={chart} sym={info(chart).sym} onClose={() => setChart(null)} />}
    </>
  );
}

function RateChart({ cur, sym, onClose }: { cur: string; sym: string; onClose: () => void }) {
  const [span, setSpan] = useState<(typeof SPANS)[number][0]>('1m');
  const [pts, setPts] = useState<[string, number][] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let ok = true;
    setPts(null); setErr('');
    fetch(`/api/rate/history?cur=${cur}&span=${span}`).then(async r => {
      const j = await r.json();
      if (!ok) return;
      if (!r.ok) setErr(r.status === 404 ? `The European Central Bank doesn’t publish ${cur}, so there’s no chart for it.` : 'Couldn’t load the chart. Try again later.');
      else setPts(j.points);
    }).catch(() => ok && setErr('You’re offline. Connect to see the chart.'));
    return () => { ok = false; };
  }, [cur, span]);
  const w = 320, h = 140;
  const ys = pts?.map(p => p[1]) ?? [];
  const lo = Math.min(...ys), hi = Math.max(...ys);
  const path = pts && pts.length > 1 ? pts.map((p, i) => `${i ? 'L' : 'M'}${(i / (pts.length - 1)) * w},${h - 8 - ((p[1] - lo) / (hi - lo || 1)) * (h - 16)}`).join(' ') : '';
  const first = pts?.[0], last = pts?.[pts.length - 1];
  const change = first && last ? ((last[1] - first[1]) / first[1]) * 100 : 0;
  return (
    <Sheet title={`${sym.trim()}1 ${cur} in pesos`} onClose={onClose}>
      <div className="rchips" role="group" aria-label="Period">
        {SPANS.map(([k, l]) => <button key={k} type="button" className={`chip${span === k ? ' on' : ''}`} onClick={() => setSpan(k)}>{l}</button>)}
      </div>
      {err ? <p className="hint">{err}</p> : !pts ? <p className="hint">Loading…</p> : (
        <>
          <p><b className="num" style={{ fontSize: 'var(--fs-xl)' }}>₱{last![1].toLocaleString('en-PH', { maximumFractionDigits: 4 })}</b>{' '}
            <span className={`num ${change > 0 ? 'neg' : change < 0 ? 'pos' : ''}`}>{change > 0 ? '▲' : change < 0 ? '▼' : ''} {Math.abs(change).toFixed(2)}%</span>
            <br /><small className="hint">{change > 0 ? `${cur} got more expensive` : change < 0 ? `${cur} got cheaper` : 'No change'} since {new Date(first![0] + 'T12:00:00').toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })}</small></p>
          <svg viewBox={`0 0 ${w} ${h}`} className="ratechart" role="img" aria-label={`${cur} to pesos from ₱${first![1]} to ₱${last![1]}`}>
            <path d={path} fill="none" stroke="var(--ink)" strokeWidth="2" strokeLinejoin="round" />
          </svg>
          <div className="between hint"><span>Low ₱{lo.toLocaleString('en-PH', { maximumFractionDigits: 4 })}</span><span>High ₱{hi.toLocaleString('en-PH', { maximumFractionDigits: 4 })}</span></div>
        </>
      )}
    </Sheet>
  );
}
