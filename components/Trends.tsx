'use client';

import { dailySpending, money, monthlySpendingPHP, peso, todayYmd, type Trip } from '@/lib/ledger';
import { categoryOf } from '@/lib/categories';

const short = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });

/** Trip Overview: spending per day, stacked by category, with the daily average so far. */
export function DailySpendChart({ T }: { T: Trip }) {
  const today = todayYmd();
  const { days, avg, todayTotal } = dailySpending(T, today);
  if (days.length < 2 || !days.some(d => d.total)) return null;
  const V = T.view;
  const max = Math.max(...days.map(d => d.total), avg, 1);
  const top = days.reduce((a, d) => (d.total > a.total ? d : a), days[0]);
  const onTrip = days.some(d => d.day === today);
  const many = days.length > 14;
  return (
    <section className="card">
      <div className="between"><h2>Spending per day</h2><span className="hint num">avg {money(T, avg / 100, V)}</span></div>
      {onTrip && avg > 0 && (
        <p className="hint">Today {money(T, todayTotal / 100, V)}: {todayTotal > avg ? `${Math.round((todayTotal / avg - 1) * 100)}% above` : todayTotal < avg ? `${Math.round((1 - todayTotal / avg) * 100)}% below` : 'right at'} your daily average.</p>
      )}
      <div className="daychart" role="img"
        aria-label={`Spending per day. Average ${money(T, avg / 100, V)}. Highest ${short(top.day)}, ${money(T, top.total / 100, V)}.`}>
        <span className="avgline" style={{ bottom: `calc(18px + ${(avg / max).toFixed(4)} * (100% - 18px))` }} aria-hidden="true" />
        {days.map((d, i) => (
          <div className={`dc-col${d.day === today ? ' today' : ''}`} key={d.day} title={`${short(d.day)}: ${money(T, d.total / 100, V)}`}>
            <div className="dc-bar" style={{ height: `${(d.total / max) * 100}%` }}>
              {Object.entries(d.cats).sort((a, b) => b[1] - a[1]).map(([c, v]) => (
                <span key={c} style={{ flexGrow: v, background: categoryOf(c).color }} />
              ))}
            </div>
            <small aria-hidden="true">{!many || i % Math.ceil(days.length / 10) === 0 ? +d.day.slice(8) : ''}</small>
          </div>
        ))}
      </div>
    </section>
  );
}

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
      <div className="between"><h2>Spent per month</h2><span className="hint">{year}</span></div>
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
