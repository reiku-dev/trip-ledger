'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useApp, useRequireUser } from '../providers';
import {
  balances, conv, fmtD, rateOf, tripCountries, tripCurs, fundStats, isLocal, money, settle, symOf, tripDates, tripDayList, ymd, type Trip,
} from '@/lib/ledger';
import { categoryOf } from '@/lib/categories';
import { countryName, flag, provinceName } from '@/lib/countries';
import { MOODS } from '@/components/TripDays';
import { airlineBy, airportName, flightCode } from '@/lib/flights';
import { fmtTime, sortFlights } from '@/components/Flights';

const dayLabel = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' });

function csvFor(T: Trip) {
  const q = (v: unknown) => { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const L = isLocal(T);
  const rows: unknown[][] = [[T.name], [tripDates(T)], []];
  rows.push(['Date', 'What for', 'Category', 'Paid by', 'Split between', 'Amount', 'Currency', ...(L ? [] : ['In pesos'])]);
  for (const e of [...T.expenses].sort((a, b) => (a.at || 0) - (b.at || 0))) {
    rows.push([e.at ? ymd(e.at) : '', e.desc, categoryOf(e.category).label, e.fromFund ? 'Common fund' : e.paid, e.split.join('; '), e.amt.toFixed(2), e.cur,
      ...(L ? [] : [conv(T, e.amt, e.cur, 'PHP').toFixed(2)])]);
  }
  const { b, owed, paid } = balances(T);
  const c = (n: number) => (n / 100).toFixed(2);
  rows.push([], [`Per person (${T.view})`], ['Person', 'Paid', 'Share', 'Balance after payments']);
  for (const m of T.members) rows.push([m, c(paid[m]), c(owed[m]), c(b[m])]);
  rows.push([], ['Who pays whom'], ['From', 'To', `Amount (${T.view})`]);
  for (const [f, t, n] of settle(T)) rows.push([f, t, c(n)]);
  if (T.payments.length) {
    rows.push([], ['Payments made'], ['Date', 'From', 'To', 'Amount', 'Currency', 'Status', 'Reference']);
    for (const p of T.payments) rows.push([p.at ? ymd(p.at) : '', p.from, p.fund ? 'Common fund' : p.to, p.amt.toFixed(2), p.cur, p.pending ? 'Not confirmed yet' : 'Confirmed', p.ref]);
  }
  return '﻿' + rows.map(r => r.map(q).join(',')).join('\r\n');
}

function Report() {
  const id = useSearchParams().get('id') || '';
  const user = useRequireUser();
  const { snap } = useApp();
  if (!user) return <p className="empty center">Loading…</p>;
  const T = snap.trips[id];
  if (!T) return snap.loaded ? <div className="emptybox"><b>Trip not found.</b><Link href="/">Back to my trips</Link></div> : <p className="empty center">Loading trip…</p>;

  const V = T.view, L = isLocal(T);
  const { b, owed, paid } = balances(T);
  const total = T.expenses.reduce((s, e) => s + conv(T, e.amt, e.cur, V), 0);
  const tr = settle(T);
  const f = fundStats(T);
  const where = L ? (T.provinces.map(provinceName).join(', ') || 'Philippines') : [...tripCountries(T).map(countryName), ...T.places].filter(Boolean).join(', ');
  const days = tripDayList(T).filter(d => T.plan.some(p => p.day === d) || T.journal[d]);
  const exps = [...T.expenses].sort((a, c) => (a.at || 0) - (c.at || 0));

  function download() {
    const blob = new Blob([csvFor(T)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${T.name.replace(/[^\w\- ]+/g, '').trim() || 'trip'} - Trip Ledger.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  return (
    <>
      <header className="topbar no-print"><Link className="back" href={`/trip?id=${encodeURIComponent(T.id)}`}>‹ {T.name}</Link></header>
      <div className="report-actions no-print">
        <button type="button" className="btn mango" onClick={() => window.print()}>Save as PDF</button>
        <button type="button" className="btn soft" onClick={download}>Download spreadsheet</button>
        <p className="hint">“Save as PDF” opens print. Choose <b>Save as PDF</b> as the printer. The spreadsheet opens in Excel or Google Sheets.</p>
      </div>

      <article className="report">
        <header className="r-head">
          <div className="r-kicker">Trip Ledger · Trip report</div>
          <h1>{tripCountries(T).map(flag).join('')} {T.name}</h1>
          <p>{where}</p>
          <p>{tripDates(T)} · {T.members.length} people{!L && ` · ${tripCurs(T).filter(c => c !== 'PHP').map(c => `${symOf(T, c).trim()}1 = ₱${rateOf(T, c)}`).join(', ')}`}</p>
        </header>

        <section className="r-sum">
          <div><span>Total spent</span><b>{money(T, total, V)}</b></div>
          <div><span>Per person (avg)</span><b>{money(T, T.members.length ? total / T.members.length : 0, V)}</b></div>
          <div><span>Expenses</span><b>{T.expenses.length}</b></div>
        </section>

        {T.flights.length > 0 && (<>
          <h2>Flights</h2>
          <table><tbody>{sortFlights(T.flights).map(f => (
            <tr key={f.id}>
              <td className="nw">{f.date ? fmtD(new Date(f.date + 'T12:00:00').getTime()) : ''}</td>
              <td><b>{flightCode(airlineBy(f.airline)?.code ?? '', f.number)}</b> {airlineBy(f.airline)?.name ?? f.airline}
                <small>{[f.from, f.to].map(c => airportName(c) ? `${c} ${airportName(c)}` : c).join(' → ')}</small></td>
              <td className="nw">{fmtTime(f.dep)}{f.arr && ` – ${fmtTime(f.arr)}${f.nextDay ? ' +1' : ''}`}<small>{[f.terminal && `Terminal ${f.terminal}`, f.ref && `Ref ${f.ref}`, f.status === 'diverted' ? `Diverted to ${f.landedAt}` : f.status === 'delayed' ? `Delayed${f.actDep ? `, left ${fmtTime(f.actDep)}` : ''}` : f.status === 'cancelled' ? 'Cancelled' : ''].filter(Boolean).join(' · ')}</small>{f.note && <small>{f.note}</small>}</td>
            </tr>
          ))}</tbody></table>
        </>)}

        <h2>Per person</h2>
        <table>
          <thead><tr><th>Person</th><th className="n">Paid</th><th className="n">Share</th><th className="n">Balance</th></tr></thead>
          <tbody>{T.members.map(m => (
            <tr key={m}><td>{m}</td><td className="n">{money(T, paid[m] / 100, V)}</td><td className="n">{money(T, owed[m] / 100, V)}</td>
              <td className={`n ${b[m] > 0 ? 'pos' : b[m] < 0 ? 'neg' : ''}`}>{b[m] === 0 ? 'Settled' : `${b[m] > 0 ? 'gets ' : 'owes '}${money(T, Math.abs(b[m]) / 100, V)}`}</td></tr>
          ))}</tbody>
        </table>

        <h2>Who pays whom</h2>
        {tr.length ? (
          <table><tbody>{tr.map(([a, c, n]) => <tr key={a + c}><td>{a} → {c}</td><td className="n">{money(T, n / 100, V)}</td></tr>)}</tbody></table>
        ) : <p>Everyone is settled.</p>}

        {T.fund && f && (<>
          <h2>Common fund</h2>
          <p>Held by {T.fund.holder}. Collected {money(T, f.collected / 100, V)}, spent {money(T, f.spent / 100, V)}, left {money(T, f.left / 100, V)}.</p>
        </>)}

        <h2>Expenses</h2>
        <table className="r-exp">
          <thead><tr><th>Date</th><th>What for</th><th>Paid by</th><th>Split</th><th className="n">Amount</th></tr></thead>
          <tbody>{exps.map(e => (
            <tr key={e.id}>
              <td className="nw">{e.at ? fmtD(e.at) : ''}</td>
              <td>{e.desc}<small>{categoryOf(e.category).label}</small></td>
              <td>{e.fromFund ? 'Common fund' : e.paid}</td>
              <td>{e.split.length === T.members.length ? 'Everyone' : e.split.join(', ')}</td>
              <td className="n">{money(T, e.amt, e.cur)}{!L && e.cur !== V && <small>{money(T, conv(T, e.amt, e.cur, V), V)}</small>}</td>
            </tr>
          ))}</tbody>
        </table>

        {T.payments.length > 0 && (<>
          <h2>Payments made</h2>
          <table><tbody>{T.payments.map(p => (
            <tr key={p.id}><td className="nw">{p.at ? fmtD(p.at) : ''}</td><td>{p.from} → {p.fund ? 'common fund' : p.to}{p.pending && ' (not confirmed yet)'}{p.ref && <small>Ref {p.ref}</small>}</td><td className="n">{money(T, p.amt, p.cur)}</td></tr>
          ))}</tbody></table>
        </>)}

        {days.length > 0 && (<>
          <h2>Days</h2>
          {days.map(d => {
            const j = T.journal[d];
            const items = T.plan.filter(p => p.day === d).sort((a, c) => (a.time || '99').localeCompare(c.time || '99'));
            return (
              <div className="r-day" key={d}>
                <h3>Day {tripDayList(T).indexOf(d) + 1} · {dayLabel(d)} {j?.mood && <span title={MOODS.find(m => m[0] === j.mood)?.[1]}>{j.mood}</span>}</h3>
                {items.length > 0 && <ul>{items.map(p => <li key={p.id}>{p.time && <b>{p.time} </b>}{p.title}{p.place && ` · ${p.place}`}</li>)}</ul>}
                {j?.note && <p className="r-note">{j.note}</p>}
              </div>
            );
          })}
        </>)}

        <footer className="r-foot">Made with Trip Ledger · mytrip-ledger.vercel.app · {fmtD(Date.now(), true)}</footer>
      </article>
    </>
  );
}

export default function ReportPage() {
  return <Suspense fallback={<p className="empty center">Loading…</p>}><Report /></Suspense>;
}
