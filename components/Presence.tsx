'use client';

import { money, presentOn, symOf, tripDayList, ymdToMs, type Trip } from '@/lib/ledger';

type Update = (fn: (t: Trip) => void) => void;
const day = (d: string) => new Date(ymdToMs(d)).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });

/** Trip settings: when each person arrives and leaves, if not the whole trip. */
export function PresenceField({ T, update }: { T: Trip; update: Update }) {
  const days = tripDayList(T);
  if (T.members.length < 2 || days.length < 2) return null;
  const first = days[0], last = days[days.length - 1];
  const set = (m: string, k: 'from' | 'to', v: string) => update(t => {
    const p = t.presence[m] ? { ...t.presence[m] } : { from: '', to: '' };
    p[k] = (k === 'from' && v <= first) || (k === 'to' && v >= last) ? '' : v; // the trip's own first/last day = "the whole trip"
    if (p.from && p.to && p.from > p.to) { if (k === 'from') p.to = ''; else p.from = ''; }
    if (p.from || p.to) t.presence[m] = p; else delete t.presence[m];
  });
  return (
    <div className="field">
      <span className="label">Who's there which days</span>
      <span className="hint">For someone who arrives late or leaves early. New expenses on days they aren't there won't include them.</span>
      <div className="presence">
        {T.members.map(m => {
          const p = T.presence[m];
          return (
            <div className="presence-row" key={m}>
              <b>{m}</b>
              <label><span className="sr">{m} arrives</span>
                <select value={p?.from || first} onChange={e => set(m, 'from', e.target.value)}>{days.map(d => <option key={d} value={d}>{day(d)}</option>)}</select></label>
              <span aria-hidden="true">–</span>
              <label><span className="sr">{m} leaves</span>
                <select value={p?.to || last} onChange={e => set(m, 'to', e.target.value)}>{days.map(d => <option key={d} value={d}>{day(d)}</option>)}</select></label>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** In the expense form: who isn't there on the chosen day. */
export function AwayNote({ T, day: d, split }: { T: Trip; day: string; split: string[] }) {
  const here = presentOn(T, d);
  const away = T.members.filter(m => !here.includes(m));
  if (!away.length) return null;
  const why = (m: string) => { const p = T.presence[m]; return p.from && d < p.from ? `arrives ${day(p.from)}` : `left ${day(p.to)}`; };
  const included = away.filter(m => split.includes(m));
  return (
    <p className="hint away-note">
      Not there on {day(d)}: {away.map(m => `${m} (${why(m)})`).join(', ')}.
      {included.length > 0 && <> {included.join(' and ')} {included.length > 1 ? 'are' : 'is'} still in the split below.</>}
    </p>
  );
}

/** "Several people paid": how much each one put in. */
export function ManyPayers({ T, value, onChange, amt, cur }: { T: Trip; value: Record<string, string>; onChange: (v: Record<string, string>) => void; amt: number; cur: string }) {
  const sum = Object.values(value).reduce((t, v) => t + (parseFloat(v) || 0), 0);
  const left = Math.round((amt - sum) * 100) / 100;
  return (
    <div className="manypay">
      <span className="label">Who paid how much</span>
      {T.members.map(m => (
        <label className="manypay-row" key={m}>
          <span>{m}</span>
          <span className="manypay-in"><span aria-hidden="true">{symOf(T, cur).trim()}</span>
            <input type="number" min="0" step="0.01" inputMode="decimal" placeholder="0" aria-label={`${m} paid`} value={value[m] ?? ''}
              onChange={e => onChange({ ...value, [m]: e.target.value })} /></span>
        </label>
      ))}
      <p className={`hint ${left && amt ? 'neg' : 'pos'}`}>
        {!amt ? 'Enter the bill amount first.' : left === 0 ? `Adds up to ${money(T, amt, cur)}.` : left > 0 ? `${money(T, left, cur)} still to assign.` : `${money(T, -left, cur)} more than the bill.`}
      </p>
    </div>
  );
}
