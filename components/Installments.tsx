'use client';

import { useState } from 'react';
import { useApp } from '@/app/providers';
import { ping } from '@/lib/push';
import {
  EVERY_LABEL, instDue, instRows, money, needsConfirm, newId, openInstallments, todayYmd, ymd, ymdToMs,
  type Expense, type InstEvery, type InstRow, type Installments, type PayInfo, type Trip,
} from '@/lib/ledger';

type Update = (fn: (t: Trip) => void) => void;
export type PayReq = { from: string; to: string; cents: number; pay: PayInfo; cur?: string; forId?: string };

const day = (d: string, year = false) => new Date(ymdToMs(d)).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}) });
const inDays = (d: string) => Math.round((ymdToMs(d) - ymdToMs(todayYmd())) / 864e5);
const whenText = (d: string) => { const n = inDays(d); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n < 0 ? `${-n} day${n === -1 ? '' : 's'} late` : n <= 7 ? `in ${n} days` : day(d); };

/** Default first due date: one month from today. */
export const firstDueDefault = () => { const d = new Date(); d.setMonth(d.getMonth() + 1); return ymd(d.getTime()); };

/** "Pay back in installments" in the expense form. */
export function InstallmentFields({ T, value, onChange, amt, cur, payer, draft }: {
  T: Trip; value: Installments | null; onChange: (v: Installments | null) => void; amt: number; cur: string; payer: string; draft: Expense;
}) {
  const others = draft.split.filter(m => m !== payer);
  if (!others.length) return null;
  const on = !!value;
  const v = value ?? { n: 3, every: 'month' as InstEvery, first: firstDueDefault() };
  const rows = on && amt > 0 ? instRows({ ...T, payments: [], expenses: [] }, { ...draft, inst: v }) : [];
  const same = rows.length > 0 && rows.every(r => r.parts[0].amt === rows[0].parts[0].amt);
  return (
    <div className={`instbox${on ? ' on' : ''}`}>
      <label className="instbox-toggle">
        <input type="checkbox" checked={on} onChange={e => onChange(e.target.checked ? v : null)} />
        <span><b>Pay back in installments</b><small>For bookings: everyone pays {payer || 'the payer'} back over a few months, with due dates and reminders.</small></span>
      </label>
      {on && (
        <>
          <div className="row">
            <div className="field" style={{ flex: '1 1 30%' }}>
              <label className="label" htmlFor="iN">Payments</label>
              <select id="iN" value={v.n} onChange={e => onChange({ ...v, n: Number(e.target.value) })}>
                {[2, 3, 4, 5, 6, 8, 10, 12, 18, 24].map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
            <div className="field" style={{ flex: '1 1 70%' }}>
              <label className="label" htmlFor="iFirst">First due</label>
              <input id="iFirst" type="date" value={v.first} onChange={e => e.target.value && onChange({ ...v, first: e.target.value })} />
            </div>
          </div>
          <div className="seg" role="radiogroup" aria-label="How often">
            {(Object.keys(EVERY_LABEL) as InstEvery[]).map(k => (
              <label key={k}><input type="radio" name="iEvery" checked={v.every === k} onChange={() => onChange({ ...v, every: k })} />{EVERY_LABEL[k]}</label>
            ))}
          </div>
          {rows.length > 0 && (
            <div className="inst-preview">
              <p>{same
                ? <>Each person pays <b className="num">{money(T, rows[0].parts[0].amt / 100, cur)}</b> × {v.n}</>
                : <>{rows.map(r => <span key={r.who}>{r.who} <b className="num">{money(T, r.parts[0].amt / 100, cur)}</b></span>).reduce<React.ReactNode[]>((a, x, i) => (i ? [...a, ' · ', x] : [x]), [])} each time, × {v.n}</>}
              </p>
              <p className="hint">Due {Array.from({ length: Math.min(v.n, 4) }, (_, k) => day(instDue(v, k))).join(', ')}{v.n > 4 ? ` … last on ${day(instDue(v, v.n - 1), true)}` : ''}</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Record (or start paying) the next installment of `r`. */
export function useInstPay(T: Trip, update: Update, onPay: (p: PayReq) => void) {
  const { sb, store, toast } = useApp();
  return (e: Expense, r: InstRow, how: 'pay' | 'got') => {
    if (!r.next) return;
    const amt = r.next.amt / 100, to = e.paid, from = r.who;
    const pay = T.accounts.find(a => a.memberName === to)?.pay;
    if (how === 'pay' && (pay?.number || pay?.qr)) return onPay({ from, to, cents: r.next.amt, pay, cur: e.cur, forId: e.id });
    const pending = how === 'got' ? false : needsConfirm(T, to), pid = newId();
    update(x => { x.payments.push({ id: pid, from, to, amt, cur: e.cur, at: Date.now(), fund: false, pending, ref: '', proof: '', by: T.me, for: e.id }); });
    if (pending) void ping(sb, store ? () => store.flushNow() : undefined, { event: 'payment-pending', tripId: T.id, itemId: pid });
    toast(pending ? `Sent to ${to} to confirm.` : `Recorded payment ${r.next.k + 1} of ${e.inst!.n}: ${from} paid ${to}.`);
  };
}

/** Bookings being paid back in installments: who has paid, what's next and when. */
export function InstallmentsCard({ T, update, onPay, onOpen }: { T: Trip; update: Update; onPay: (p: PayReq) => void; onOpen: (id: string) => void }) {
  const list = openInstallments(T);
  const pay = useInstPay(T, update, onPay);
  const [showDone, setShowDone] = useState(false);
  if (!list.length) return null;
  const me = T.me;
  const active = list.filter(x => x.rows.some(r => !r.settled));
  const shown = showDone ? list : active;
  return (
    <section className="card inst-card">
      <div className="between"><h2>Installments</h2>
        {list.length > active.length && <button type="button" className="link" onClick={() => setShowDone(v => !v)}>{showDone ? 'Hide paid' : `Paid (${list.length - active.length})`}</button>}</div>
      {!shown.length && <p className="empty">All installments are fully paid. 🎉</p>}
      {shown.map(({ e, rows }) => {
        const total = rows.reduce((a, r) => a + r.share, 0), got = rows.reduce((a, r) => a + r.paid, 0);
        const pct = total ? (got / total) * 100 : 100;
        return (
          <div className="inst" key={e.id}>
            <button type="button" className="inst-h" onClick={() => onOpen(e.id)}>
              <span><b>{e.desc}</b><small>{e.paid === me ? 'You' : e.paid} paid {money(T, e.amt, e.cur)} · {e.inst!.n} payments, {EVERY_LABEL[e.inst!.every].toLowerCase()}</small></span>
              <span className="num inst-sum">{money(T, got / 100, e.cur)}<small>of {money(T, total / 100, e.cur)}</small></span>
            </button>
            <div className="progress" role="img" aria-label={`${Math.round(pct)}% paid back`}><span style={{ width: `${pct}%` }} /></div>
            <div className="inst-rows">
              {rows.map(r => {
                const mine = r.who === me, toMe = e.paid === me;
                return (
                  <div className={`inst-row${mine ? ' me' : ''}${r.late ? ' late' : ''}`} key={r.who}>
                    <div className="inst-who">
                      <b>{r.who}{mine && <span className="tag soft">you</span>}</b>
                      <span className="inst-dots" aria-label={`${r.done} of ${r.parts.length} paid`}>
                        {r.parts.map((p, k) => <i key={k} className={k < r.done || r.settled ? 'on' : r.next?.k === k && r.late ? 'late' : ''} title={`${day(p.due)} · ${money(T, p.amt / 100, e.cur)}`} />)}
                      </span>
                    </div>
                    <div className="inst-next">
                      {r.settled ? <span className="pos">✓ Fully paid</span> : r.next && (
                        <span className={r.late ? 'neg' : ''}><b className="num">{money(T, r.next.amt / 100, e.cur)}</b> {r.late ? `was due ${day(r.next.due)}` : `due ${whenText(r.next.due)}`}<small> · {r.next.k + 1} of {r.parts.length}</small></span>
                      )}
                      {r.waiting > 0 && !r.settled && <span className="sg-wait">⏳ {money(T, r.waiting / 100, e.cur)} sent · waiting for {toMe ? 'you' : e.paid} to confirm</span>}
                    </div>
                    {!r.settled && r.next && r.waiting === 0 && (mine || toMe) && (
                      <div className="inst-acts">
                        {mine && <button type="button" className="btn mango sm" onClick={() => pay(e, r, 'pay')}>Pay {money(T, r.next.amt / 100, e.cur)}</button>}
                        {toMe && <button type="button" className="btn soft sm" onClick={() => pay(e, r, 'got')}>✓ Got payment {r.next.k + 1}</button>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </section>
  );
}

/** Under "Who pays whom": the installment part of what `from` owes `to`, if any. */
export function InstNote({ T, from, to }: { T: Trip; from: string; to: string }) {
  const notes = T.expenses.filter(e => e.inst && e.paid === to).map(e => ({ e, r: instRows(T, e).find(r => r.who === from) })).filter(x => x.r && !x.r.settled && x.r.next);
  if (!notes.length) return null;
  return <div className="inst-note">{notes.map(({ e, r }) => <span key={e.id}>🗓 {e.desc}: {money(T, r!.next!.amt / 100, e.cur)} {r!.late ? <b className="neg">was due {day(r!.next!.due)}</b> : <>due {whenText(r!.next!.due)}</>} ({r!.next!.k + 1} of {r!.parts.length}). See Installments.</span>)}</div>;
}

