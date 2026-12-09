'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useApp, useRequireUser } from '../providers';
import { peso, todayYmd } from '@/lib/ledger';
import { categoryOf } from '@/lib/categories';
import { countryName, flag } from '@/lib/countries';
import { analyze, rangeOf, type Breakdown, type Measure } from '@/lib/analytics';
import { Donut } from '@/components/Charts';
import { CatIcon } from '@/components/ui';

const PRESETS = [['last30', 'Last 30 days'], ['last6m', 'Last 6 months'], ['thisYear', 'This year'], ['lastYear', 'Last year'], ['all', 'All time']] as const;
const BY = [['category', 'Categories'], ['trip', 'Trips'], ['country', 'Countries'], ['month', 'Months']] as const;
// Colors for trips, countries and months (categories have their own).
const HUES = ['var(--c-lodging)', 'var(--c-food)', 'var(--c-transport)', 'var(--c-activities)', 'var(--c-shopping)', '#7c3aed', '#65a30d', '#0f766e', 'var(--c-other)'];

export default function SpendingPage() {
  const user = useRequireUser();
  const { snap } = useApp();
  const [preset, setPreset] = useState<(typeof PRESETS)[number][0]>('thisYear');
  const [by, setBy] = useState<Breakdown>('category');
  const [measure, setMeasure] = useState<Measure>('group');
  if (!user) return <p className="empty center">Loading…</p>;

  const trips = Object.values(snap.trips);
  const range = rangeOf(preset, todayYmd());
  const { rows, total, count, days } = analyze(trips, range, by, measure);
  const color = (k: string, i: number) => (by === 'category' ? categoryOf(k).color : HUES[i % HUES.length]);
  const label = (k: string, l: string) => (by === 'country' ? `${flag(k)} ${countryName(k) || k}` : by === 'month' ? new Date(k + '-01T12:00:00').toLocaleDateString('en-PH', { month: 'long', year: 'numeric' }) : l);
  const fmtR = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
  const max = Math.max(1, ...rows.map(r => r.php));

  return (
    <>
      <header className="topbar"><Link className="back" href="/">‹ Trips</Link></header>
      <h1 style={{ margin: '0 0 4px' }}>Spending</h1>
      <div className="row">
        <div className="field"><label className="label" htmlFor="spBy">Breakdown</label>
          <select id="spBy" value={by} onChange={e => setBy(e.target.value as Breakdown)}>{BY.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
        <div className="field"><label className="label" htmlFor="spRange">Date range</label>
          <select id="spRange" value={preset} onChange={e => setPreset(e.target.value as typeof preset)}>{PRESETS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
      </div>
      <div className="seg" role="radiogroup" aria-label="Whose spending">
        <label><input type="radio" name="spM" checked={measure === 'group'} onChange={() => setMeasure('group')} />Group total</label>
        <label><input type="radio" name="spM" checked={measure === 'mine'} onChange={() => setMeasure('mine')} />My share</label>
      </div>

      <section className="card">
        <span className="label">{measure === 'mine' ? 'Your share' : 'Total expenses'}</span>
        <b className="num" style={{ fontSize: 'var(--fs-xl)' }}>{peso(total)}</b>
        <span className="hint">{range.from ? `${fmtR(range.from)} – ${fmtR(range.to)}` : 'All time'} · {count} expense{count === 1 ? '' : 's'}{days ? ` · about ${peso(Math.round(total / days))} per travel day` : ''}</span>
        {rows.length > 0 ? (<>
          {by !== 'month' ? (
            <div className="donut-wrap">
              <Donut size={180} thick={24} slices={rows.map((r, i) => ({ key: r.key, value: r.php, color: color(r.key, i), label: r.label }))}
                center={peso(total).replace(/\.\d\d$/, '')} sub={BY.find(b => b[0] === by)![1].toLowerCase()}
                label={`Spending by ${by}: ${rows.map(r => `${label(r.key, r.label)} ${Math.round((r.php / total) * 100)}%`).join(', ')}`} />
            </div>
          ) : (
            <div className="monthchart" role="img" aria-label={`Spending per month: ${rows.map(r => `${label(r.key, r.label)} ${peso(r.php)}`).join(', ')}`}>
              {rows.map(r => (
                <div className="mc-col" key={r.key} title={`${label(r.key, r.label)}: ${peso(r.php)}`}>
                  <div className="mc-bar" style={{ height: `${(r.php / max) * 100}%` }} />
                  <small aria-hidden="true">{new Date(r.key + '-01T12:00:00').toLocaleDateString('en-PH', { month: 'short' })}</small>
                </div>
              ))}
            </div>
          )}
          <div className="list">
            {rows.map((r, i) => (
              <div className="item" key={r.key}>
                <span className="lead">{by === 'category' ? <CatIcon id={r.key} color={color(r.key, i)} /> : <span className="dot" style={{ background: by === 'month' ? 'var(--ink)' : color(r.key, i) }} />}</span>
                <span className="t">{label(r.key, r.label)}</span>
                <span className="s">{Math.round((r.php / total) * 100)}% · {r.count} expense{r.count === 1 ? '' : 's'}</span>
                <span className="v">{peso(r.php)}</span>
              </div>
            ))}
          </div>
        </>) : <p className="empty">No expenses in this range.</p>}
      </section>
      <p className="hint">In pesos at each trip&apos;s rate. {measure === 'mine' ? 'Only trips where you picked your name count.' : 'Everything the group spent.'}</p>
    </>
  );
}
