// Spending across all trips for the analytics page: pesos, by category, trip, country or month.
import { categoryOf } from './categories';
import { conv, expShares, ymd, type Expense, type Trip } from './ledger';

export type Measure = 'group' | 'mine';
export type Breakdown = 'category' | 'trip' | 'country' | 'month';
export type Range = { from: string; to: string }; // YYYY-MM-DD, '' = open

export function rangeOf(preset: 'last30' | 'last6m' | 'thisYear' | 'lastYear' | 'all', today: string): Range {
  const d = new Date(today + 'T12:00:00');
  const iso = (x: Date) => x.toISOString().slice(0, 10);
  if (preset === 'last30') { const a = new Date(d); a.setDate(a.getDate() - 29); return { from: iso(a), to: today }; }
  if (preset === 'last6m') { const a = new Date(d); a.setMonth(a.getMonth() - 6); a.setDate(a.getDate() + 1); return { from: iso(a), to: today }; }
  if (preset === 'thisYear') return { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` };
  if (preset === 'lastYear') { const y = +today.slice(0, 4) - 1; return { from: `${y}-01-01`, to: `${y}-12-31` }; }
  return { from: '', to: '' };
}

export interface Row { key: string; label: string; php: number; count: number }

/** Pesos for one expense: the whole amount, or only your share of it. */
function pesos(T: Trip, e: Expense, m: Measure) {
  if (m === 'group') return conv(T, e.amt, e.cur, 'PHP');
  if (!T.me) return 0;
  return conv(T, (expShares(T, e)[T.me] || 0) / 100, T.view, 'PHP');
}

export function analyze(trips: Trip[], r: Range, by: Breakdown, m: Measure) {
  const rows = new Map<string, Row>();
  let total = 0, count = 0;
  const days = new Set<string>();
  for (const T of trips) for (const e of T.expenses) {
    const d = e.at ? ymd(e.at) : T.startDate;
    if (!d || (r.from && d < r.from) || (r.to && d > r.to)) continue;
    const v = pesos(T, e, m);
    if (!v) continue;
    const key = by === 'category' ? e.category : by === 'trip' ? T.id : by === 'country' ? (T.countryCode || '??') : d.slice(0, 7);
    const label = by === 'category' ? categoryOf(e.category).label : by === 'trip' ? T.name : by === 'country' ? key : key;
    const row = rows.get(key) ?? { key, label, php: 0, count: 0 };
    row.php += v; row.count++; rows.set(key, row);
    total += v; count++; days.add(d);
  }
  const list = [...rows.values()].map(x => ({ ...x, php: Math.round(x.php * 100) / 100 }));
  list.sort(by === 'month' ? (a, b) => a.key.localeCompare(b.key) : (a, b) => b.php - a.php);
  return { rows: list, total: Math.round(total * 100) / 100, count, days: days.size };
}
