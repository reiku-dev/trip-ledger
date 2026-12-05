'use client';

import { instRows, money, settle, todayYmd, toConfirm, ymdToMs, type Trip } from '@/lib/ledger';
import { useInstPay, type PayReq } from './Installments';

type Update = (fn: (t: Trip) => void) => void;
const day = (d: string) => new Date(ymdToMs(d)).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });
const inDays = (d: string) => Math.round((ymdToMs(d) - ymdToMs(todayYmd())) / 864e5);

/** Top of a trip's Overview: the few things you need to act on, each with its button. Hidden when there's nothing. */
export function AttentionCard({ T, update, onPay, onSettle }: { T: Trip; update: Update; onPay: (p: PayReq) => void; onSettle: () => void }) {
  const pay = useInstPay(T, update, onPay);
  const me = T.me;
  if (!me) return null;
  const items: { key: string; late?: boolean; title: string; sub: string; amt?: string; act: React.ReactNode }[] = [];

  // Installments you need to pay soon (or are late on)
  for (const e of T.expenses.filter(x => x.inst)) {
    const r = instRows(T, e).find(x => x.who === me);
    if (!r?.next || r.waiting > 0 || r.settled) continue;
    const n = inDays(r.next.due);
    if (n > 7) continue;
    items.push({
      key: 'i' + e.id, late: n < 0, title: `${e.desc} · payment ${r.next.k + 1} of ${r.parts.length}`,
      sub: `To ${e.paid} · ${n < 0 ? `was due ${day(r.next.due)}` : n === 0 ? 'due today' : n === 1 ? 'due tomorrow' : `due ${day(r.next.due)}`}`,
      amt: money(T, r.next.amt / 100, e.cur),
      act: <button type="button" className="btn sm" onClick={() => pay(e, r, 'pay')}>Pay</button>,
    });
  }
  // Payments others say they sent you
  const conf = toConfirm(T);
  if (conf.length) {
    const total = conf.reduce((s, p) => s + p.amt, 0);
    const from = [...new Set(conf.map(p => p.from))];
    items.push({
      key: 'c', title: conf.length === 1 ? `${from[0]} says they paid you` : `${conf.length} payments to confirm`,
      sub: conf.length === 1 ? 'Check that it arrived, then confirm' : `From ${from.join(', ')}`,
      amt: conf.every(p => p.cur === conf[0].cur) ? money(T, total, conf[0].cur) : undefined,
      act: <button type="button" className="btn sm" onClick={onSettle}>Review</button>,
    });
  }
  // After the trip: what you still owe
  const ended = !!T.endDate && T.endDate < todayYmd();
  if (ended) {
    for (const [f, t, c] of settle(T)) {
      if (f !== me || T.expenses.some(e => e.inst && e.paid === t)) continue;
      items.push({ key: 'o' + t, title: `You owe ${t}`, sub: 'The trip is over. Settle up when you can', amt: money(T, c / 100, T.view),
        act: <button type="button" className="btn sm" onClick={onSettle}>Settle</button> });
    }
  }
  if (!items.length) return null;
  return (
    <section className="card attn">
      <h2>Needs your attention</h2>
      <ul>
        {items.map(i => (
          <li key={i.key}>
            <span className="attn-t"><b>{i.late && <i className="dot-late" aria-label="Late" />}{i.title}</b><small className={i.late ? 'neg' : ''}>{i.sub}</small></span>
            {i.amt && <span className="attn-v num">{i.amt}</span>}
            {i.act}
          </li>
        ))}
      </ul>
    </section>
  );
}
