'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useApp, useRequireUser } from '../providers';
import {
  balances, conv, fmtD, rateOf, tripCountries, tripCurs, fundStats, isLocal, money, settle, symOf, tripDates, tripDayList, ymd, type Trip,
  nights, paidByText, statementOf,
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
    rows.push([e.at ? ymd(e.at) : '', e.desc, categoryOf(e.category).label, paidByText(e), e.split.join('; '), e.amt.toFixed(2), e.cur,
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

/** One person's statement: what they paid, their share of each expense, payments, and what's left. */
function StatementView({ T, person }: { T: Trip; person: string }) {
  const V = T.view, L = isLocal(T);
  const st = statementOf(T, person), t = st.totals;
  const m = (c: number) => money(T, c / 100, V);
  return (
    <article className="report">
      <header className="r-head">
        <div className="r-kicker">Trip Ledger · Statement</div>
        <h1>{person}</h1>
        <p>{tripCountries(T).map(flag).join('')} {T.name} · {tripDates(T)}</p>
      </header>
      <section className="r-sum">
        <div><span>Paid</span><b>{m(t.paid)}</b></div>
        <div><span>Share of costs</span><b>{m(t.share)}</b></div>
        <div><span>{t.balance > 0 ? 'Gets back' : t.balance < 0 ? 'Still owes' : 'Balance'}</span><b>{t.balance === 0 ? 'Settled' : m(Math.abs(t.balance))}</b></div>
      </section>

      <h2>What&apos;s left</h2>
      {st.pays.length || st.gets.length ? (
        <table><tbody>
          {st.pays.map(([, to, c]) => <tr key={'p' + to}><td>{person} pays {to}</td><td className="n">{m(c)}</td></tr>)}
          {st.gets.map(([from, , c]) => <tr key={'g' + from}><td>{from} pays {person}</td><td className="n">{m(c)}</td></tr>)}
        </tbody></table>
      ) : <p>{person} is settled with everyone.</p>}

      <h2>Expenses</h2>
      {st.lines.length ? (
        <table className="r-exp">
          <thead><tr><th>Date</th><th>What for</th><th className="n">Total</th><th className="n">Paid</th><th className="n">Share</th></tr></thead>
          <tbody>
            {st.lines.map(({ e, paid, share }) => (
              <tr key={e.id}>
                <td className="nw">{e.at ? fmtD(e.at) : ''}</td>
                <td>{e.desc}<small>{categoryOf(e.category).label} · split {e.split.length === T.members.length ? 'with everyone' : `between ${e.split.join(', ')}`}</small></td>
                <td className="n">{money(T, e.amt, e.cur)}{!L && e.cur !== V && <small>{money(T, conv(T, e.amt, e.cur, V), V)}</small>}</td>
                <td className="n">{paid ? m(paid) : ''}</td>
                <td className="n">{share ? m(share) : ''}</td>
              </tr>
            ))}
            <tr className="r-total"><td /><td><b>Total</b></td><td /><td className="n"><b>{m(t.paid)}</b></td><td className="n"><b>{m(t.share)}</b></td></tr>
          </tbody>
        </table>
      ) : <p>No expenses with {person}.</p>}

      {(st.sent.length > 0 || st.received.length > 0 || st.waiting.length > 0) && (<>
        <h2>Payments</h2>
        <table><tbody>
          {[...st.sent, ...st.received, ...st.waiting].sort((a, b) => (a.at || 0) - (b.at || 0)).map(p => (
            <tr key={p.id}><td className="nw">{p.at ? fmtD(p.at) : ''}</td>
              <td>{p.from === person ? `Sent to ${p.fund ? 'the common fund' : p.to}` : `Received from ${p.from}`}{p.pending && ' (not confirmed yet, not counted)'}{p.ref && <small>Ref {p.ref}</small>}</td>
              <td className="n">{money(T, p.amt, p.cur)}</td></tr>
          ))}
        </tbody></table>
      </>)}

      <h2>How it adds up</h2>
      <table><tbody>
        <tr><td>Paid for the group</td><td className="n">{m(t.paid)}</td></tr>
        <tr><td>Minus share of costs</td><td className="n">−{m(t.share)}</td></tr>
        {t.sent > 0 && <tr><td>Plus payments sent</td><td className="n">{m(t.sent)}</td></tr>}
        {t.received > 0 && <tr><td>Minus payments received</td><td className="n">−{m(t.received)}</td></tr>}
        <tr className="r-total"><td><b>{t.balance > 0 ? 'Gets back' : t.balance < 0 ? 'Still owes' : 'Settled'}</b></td><td className="n"><b>{t.balance ? m(Math.abs(t.balance)) : ''}</b></td></tr>
      </tbody></table>
      {!L && <p className="hint">Amounts in {V}{tripCurs(T).filter(c => c !== V).length ? ` at ${tripCurs(T).filter(c => c !== 'PHP').map(c => `${symOf(T, c).trim()}1 = ₱${rateOf(T, c)}`).join(', ')}` : ''}.</p>}
      <footer className="r-foot">Made with Trip Ledger · mytrip-ledger.vercel.app · {fmtD(Date.now(), true)}</footer>
    </article>
  );
}

function Report() {
  const params = useSearchParams();
  const router = useRouter();
  const id = params.get('id') || '';
  const person = params.get('person') || '';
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

  async function downloadXlsx() {
    const { tripWorkbook } = await import('@/lib/trip-xlsx'); // only loaded when someone taps it
    const bytes = tripWorkbook(T);
    const blob = new Blob([bytes as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${T.name.replace(/[^\w\- ]+/g, '').trim() || 'trip'} - Trip Ledger.xlsx`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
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
        <div className="field" style={{ flexBasis: '100%' }}>
          <label className="label" htmlFor="rWho">Show</label>
          <select id="rWho" value={T.members.includes(person) ? person : ''} onChange={e => {
            const q = new URLSearchParams({ id: T.id, ...(e.target.value ? { person: e.target.value } : {}) });
            router.replace(`/report?${q}`);
          }}>
            <option value="">Whole trip</option>
            {T.members.map(m => <option key={m} value={m}>Statement for {m}</option>)}
          </select>
        </div>
        <button type="button" className="btn mango" onClick={() => window.print()}>Save as PDF</button>
        <button type="button" className="btn soft" onClick={() => void downloadXlsx()}>Download Excel</button>
        <button type="button" className="btn ghost" onClick={download}>CSV</button>
        <p className="hint">“Save as PDF” opens print. Choose <b>Save as PDF</b> as the printer. The Excel file has a summary, every expense and payment, and a statement for each person; it also opens in Google Sheets and Numbers.</p>
      </div>

      {T.members.includes(person) ? <StatementView T={T} person={person} /> : (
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

        {T.stays.length > 0 && (<>
          <h2>Stays</h2>
          <table><tbody>{T.stays.map(st => (
            <tr key={st.id}>
              <td className="nw">{st.checkIn ? fmtD(new Date(st.checkIn + 'T12:00:00').getTime()) : ''}{st.checkOut && <small>to {fmtD(new Date(st.checkOut + 'T12:00:00').getTime())}</small>}</td>
              <td><b>{st.name}</b>{st.address && <small>{st.address}</small>}{st.note && <small>{st.note}</small>}</td>
              <td className="nw">{nights(st) ? `${nights(st)} night${nights(st) === 1 ? '' : 's'}` : ''}{st.ref && <small>Ref {st.ref}</small>}</td>
            </tr>
          ))}</tbody></table>
        </>)}

        <h2>Per person</h2>
        <table>
          <thead><tr><th>Person</th><th className="n">Paid</th><th className="n">Share</th><th className="n">Balance</th></tr></thead>
          <tbody>{T.members.map(m => (
            <tr key={m}><td><Link href={`/report?id=${encodeURIComponent(T.id)}&person=${encodeURIComponent(m)}`}>{m}</Link></td><td className="n">{money(T, paid[m] / 100, V)}</td><td className="n">{money(T, owed[m] / 100, V)}</td>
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
              <td>{paidByText(e)}</td>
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
                {items.length > 0 && <ul>{items.map(p => <li key={p.id}>{p.time && <b>{p.time} </b>}{p.title}{p.place && ` · ${p.place}`}{p.ref && ` · Ref ${p.ref}`}</li>)}</ul>}
                {j?.note && <p className="r-note">{j.note}</p>}
              </div>
            );
          })}
        </>)}

        <footer className="r-foot">Made with Trip Ledger · mytrip-ledger.vercel.app · {fmtD(Date.now(), true)}</footer>
      </article>
      )}
    </>
  );
}

export default function ReportPage() {
  return <Suspense fallback={<p className="empty center">Loading…</p>}><Report /></Suspense>;
}
