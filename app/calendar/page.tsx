'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useApp, useRequireUser } from '../providers';
import { todayYmd, tripDayList, tripTotalPHP, peso, type Trip } from '@/lib/ledger';
import { flag } from '@/lib/countries';
import { tripsIcs } from '@/lib/ics';

const pad = (n: number) => String(n).padStart(2, '0');
const ymdOf = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
// A soft color per trip, so overlapping trips can be told apart.
const HUES = ['var(--c-food)', 'var(--c-lodging)', 'var(--c-transport)', 'var(--c-activities)', 'var(--c-shopping)', 'var(--c-other)'];

export default function CalendarPage() {
  const user = useRequireUser();
  const { snap } = useApp();
  const today = todayYmd();
  const [ym, setYm] = useState(() => ({ y: +today.slice(0, 4), m: +today.slice(5, 7) - 1 }));
  if (!user) return <p className="empty center">Loading…</p>;

  const trips = Object.values(snap.trips).filter(T => T.startDate).sort((a, b) => a.startDate.localeCompare(b.startDate));
  const color = new Map(trips.map((T, i) => [T.id, HUES[i % HUES.length]]));
  const on = new Map<string, Trip[]>();
  for (const T of trips) for (const d of tripDayList(T)) on.set(d, [...(on.get(d) || []), T]);
  const extra = new Map<string, string[]>(); // flights and plans, for dots
  for (const T of trips) {
    for (const f of T.flights) if (f.date) extra.set(f.date, [...(extra.get(f.date) || []), '✈']);
    for (const p of T.plan) extra.set(p.day, [...(extra.get(p.day) || []), '•']);
  }

  const first = new Date(ym.y, ym.m, 1);
  const lead = (first.getDay() + 6) % 7; // Monday first
  const count = new Date(ym.y, ym.m + 1, 0).getDate();
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: count }, (_, i) => ymdOf(ym.y, ym.m, i + 1))];
  while (cells.length % 7) cells.push(null);
  const monthStart = ymdOf(ym.y, ym.m, 1), monthEnd = ymdOf(ym.y, ym.m, count);
  const inMonth = trips.filter(T => T.startDate <= monthEnd && (T.endDate || T.startDate) >= monthStart);
  const title = first.toLocaleDateString('en-PH', { month: 'long', year: 'numeric' });
  const go = (k: number) => setYm(({ y, m }) => { const d = new Date(y, m + k, 1); return { y: d.getFullYear(), m: d.getMonth() }; });
  const isToday = ym.y === +today.slice(0, 4) && ym.m === +today.slice(5, 7) - 1;

  function exportIcs() {
    const blob = new Blob([tripsIcs(trips)], { type: 'text/calendar' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'Trip Ledger trips.ics';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  return (
    <>
      <header className="topbar"><Link className="back" href="/">‹ Trips</Link>
        {trips.length > 0 && <button type="button" className="btn ghost sm" onClick={exportIcs}>Add to phone calendar</button>}</header>
      <section className="card cal">
        <div className="cal-head">
          <button type="button" className="icon-btn" aria-label="Previous month" onClick={() => go(-1)}>‹</button>
          <h1>{title}</h1>
          <button type="button" className="icon-btn" aria-label="Next month" onClick={() => go(1)}>›</button>
        </div>
        {!isToday && <button type="button" className="link cal-today" onClick={() => setYm({ y: +today.slice(0, 4), m: +today.slice(5, 7) - 1 })}>Back to today</button>}
        <div className="cal-grid" role="grid" aria-label={title}>
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => <span key={d} className="cal-dow" role="columnheader">{d.slice(0, 2)}</span>)}
          {cells.map((d, i) => {
            if (!d) return <span key={'x' + i} className="cal-cell empty" />;
            const ts = on.get(d) || [];
            const T = ts[0];
            const startT = T && T.startDate === d, endT = T && (T.endDate || T.startDate) === d;
            const label = `${+d.slice(8)}${ts.length ? `: ${ts.map(x => x.name).join(', ')}` : ''}${extra.get(d)?.includes('✈') ? ', flight' : ''}`;
            const inner = (<>
              <span className="cal-n">{+d.slice(8)}</span>
              {extra.get(d) && <span className="cal-dots" aria-hidden="true">{extra.get(d)!.includes('✈') ? '✈' : '•'}</span>}
            </>);
            const cls = `cal-cell${T ? ' trip' : ''}${startT ? ' s' : ''}${endT ? ' e' : ''}${d === today ? ' today' : ''}`;
            const style = T ? { ['--tc' as string]: color.get(T.id) } : undefined;
            return T
              ? <Link key={d} href={`/trip?id=${encodeURIComponent(T.id)}`} className={cls} style={style} aria-label={label}>{inner}</Link>
              : <Link key={d} href={`/new?start=${d}`} className={cls} aria-label={`${label}. Start a trip on this day`}>{inner}</Link>;
          })}
        </div>
        <p className="hint">Tap a highlighted day to open that trip, or an empty day to start a trip on it. ✈ flight · • plans.</p>
      </section>

      <section className="stack" style={{ gap: 10 }}>
        <h2 className="lbl">{inMonth.length ? `Trips in ${first.toLocaleDateString('en-PH', { month: 'long' })}` : 'No trips this month'}</h2>
        {inMonth.map(T => (
          <Link key={T.id} href={`/trip?id=${encodeURIComponent(T.id)}`} className="cal-trip">
            <span className="cal-sw" style={{ background: color.get(T.id) }} aria-hidden="true" />
            <span className="lead" aria-hidden="true">{flag(T.countryCode)}</span>
            <span className="t"><b>{T.name}</b><small>{fmtRange(T)} · {T.members.length} {T.members.length === 1 ? 'person' : 'people'}</small></span>
            <span className="v num">{peso(tripTotalPHP(T)).replace(/\.\d\d$/, '')}</span>
          </Link>
        ))}
        <Link className="btn soft" href={`/new${isToday ? '' : `?start=${monthStart}`}`}>+ Add new trip</Link>
      </section>
    </>
  );
}

function fmtRange(T: Trip) {
  const f = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });
  return T.endDate && T.endDate !== T.startDate ? `${f(T.startDate)} – ${f(T.endDate)}` : f(T.startDate);
}
