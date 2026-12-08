'use client';

import { instRows, money, settle, todayYmd, toConfirm, tripCountries, ymdToMs, type Trip } from '@/lib/ledger';
import { useInstPay, type PayReq } from './Installments';
import { useApp } from '@/app/providers';
import { isAbroad, passportForTrip, visaFor } from '@/lib/visa';
import { formsFor } from '@/lib/arrival';
import { countryName } from '@/lib/countries';

type Update = (fn: (t: Trip) => void) => void;
const day = (d: string) => new Date(ymdToMs(d)).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });
const andList = (xs: string[]) => (xs.length < 3 ? xs.join(' and ') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const inDays = (d: string) => Math.round((ymdToMs(d) - ymdToMs(todayYmd())) / 864e5);

/** Top of a trip's Overview: the few things you need to act on, each with its button. Hidden when there's nothing. */
export function AttentionCard({ T, update, onPay, onSettle }: { T: Trip; update: Update; onPay: (p: PayReq) => void; onSettle: () => void }) {
  const pay = useInstPay(T, update, onPay);
  const { profile } = useApp();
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
  // Before a trip abroad: passport too close to expiry, or a visa still to get (within 2 months of leaving)
  const start = T.startDate, untilStart = start ? inDays(start) : null;
  if (isAbroad(T, profile) && untilStart !== null && untilStart >= 0) {
    const pp = passportForTrip(T, profile);
    if (pp.state === 'short' || pp.state === 'expired')
      items.push({ key: 'pp', late: true, title: 'Renew your passport', sub: pp.state === 'expired' ? 'It expires before the trip ends' : 'Less than 6 months left after the trip', act: <a className="btn sm soft" href="https://passport.gov.ph" target="_blank" rel="noopener noreferrer">DFA</a> });
    if (untilStart <= 60) for (const v of visaFor(T, profile).filter(x => x.status === 'needed'))
      items.push({ key: 'v' + v.code, title: `Visa for ${countryName(v.code)}`, sub: `Trip starts in ${untilStart} days. Got it? Save it in Profile`, act: <a className="btn sm soft" href="/profile">I have it</a> });
  }
  // 3 days before flying out: the online forms (eTravel and the arrival card)
  if (isAbroad(T, profile) && untilStart !== null && untilStart >= 0 && untilStart <= 3) {
    const forms = formsFor(tripCountries(T), profile.nationality).filter(f => !f.optional);
    if (forms.length) items.push({ key: 'forms', title: `Fill in ${andList(forms.map(f => f.name.replace(/ \(.*\)$/, '')))}`, sub: untilStart === 0 ? 'You fly today' : `You fly in ${untilStart} day${untilStart > 1 ? 's' : ''}. Links are in Travel documents`,
      act: <a className="btn sm" href={forms[0].url} target="_blank" rel="noopener noreferrer">Open</a> });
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
