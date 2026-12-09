'use client';

import Link from 'next/link';
import { monthlySpendingPHP, peso, type Trip } from '@/lib/ledger';

/** Home: pesos spent per month this year, across all trips. */
export function MonthChart({ trips, year }: { trips: Trip[]; year: number }) {
  const m = monthlySpendingPHP(trips, year);
  const max = Math.max(...m);
  if (!max) return null;
  const now = new Date().getMonth();
  const names = Array.from({ length: 12 }, (_, i) => new Date(2026, i, 1).toLocaleDateString('en-PH', { month: 'short' }));
  const best = m.indexOf(max);
  return (
    <section className="card">
      <div className="between"><h2>Spent per month</h2><Link className="link" href="/spending">See analytics</Link></div>
      <div className="monthchart" role="img" aria-label={`Spending per month in ${year}. Highest in ${names[best]}, ${peso(max)}.`}>
        {m.map((v, i) => (
          <div className={`mc-col${i === now ? ' now' : ''}`} key={i} title={`${names[i]}: ${peso(v)}`}>
            <div className="mc-bar" style={{ height: `${(v / max) * 100}%` }} />
            <small aria-hidden="true">{names[i].slice(0, 1)}</small>
          </div>
        ))}
      </div>
    </section>
  );
}
