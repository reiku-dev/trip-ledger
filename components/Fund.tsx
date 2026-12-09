'use client';

import { useState } from 'react';
import { canManageFund, conv, isOwnerOf, needsConfirm, tripCurs, fundStats, isLocal, money, newId, symOf, type Trip } from '@/lib/ledger';
import { useApp } from '@/app/providers';
import type { SaveOpts } from '@/lib/store';
import { Sheet } from './ui';

type Update = (fn: (t: Trip) => void, opts?: SaveOpts) => void;

/** Common fund on the Overview: how much was collected, spent and is left, and who has chipped in. */
export function FundCard({ T, update, onSetup }: { T: Trip; update: Update; onSetup: () => void }) {
  const [adding, setAdding] = useState<string | null>(null);
  const f = fundStats(T);
  if (!T.fund || !f) return null;
  const V = T.view;
  const pct = f.collected ? Math.min(100, Math.round((f.spent / f.collected) * 100)) : 0;
  return (
    <section className="card fund">
      <div className="between"><h2>Common fund</h2><button type="button" className="btn soft sm" onClick={onSetup}>Edit</button></div>
      <p className="hint" style={{ marginTop: -4 }}>Held by <b>{T.fund.holder}</b>{f.target ? ` · ${money(T, f.target / 100, V)} each` : ''}</p>
      <div className="fund-nums">
        <div><span className="k">Left</span><b className={`num ${f.left < 0 ? 'neg' : ''}`}>{money(T, f.left / 100, V)}</b></div>
        <div><span className="k">Collected</span><span className="num">{money(T, f.collected / 100, V)}</span></div>
        <div><span className="k">Spent</span><span className="num">{money(T, f.spent / 100, V)}</span></div>
      </div>
      <div className="meter"><i style={{ width: `${pct}%` }} className={f.left < 0 ? 'over' : ''} /></div>
      {f.left < 0 && <p className="hint">The fund is short by {money(T, -f.left / 100, V)}. Ask everyone to add a little more.</p>}
      <div className="fund-people">
        {T.members.map(m => {
          const g = f.given[m] || 0;
          const ok = f.target ? g >= f.target : g > 0;
          return (
            <button type="button" key={m} className={ok ? 'ok' : ''} onClick={() => setAdding(m)} aria-label={`Add money from ${m}`}>
              <span>{m}</span><b className="num">{g ? money(T, g / 100, V) : '—'}</b>{ok && <span className="chk">✓</span>}
            </button>
          );
        })}
      </div>
      <div className="row" style={{ gap: 8 }}>
        <button type="button" className="btn mango sm" style={{ flex: 1 }} onClick={() => setAdding(T.me || T.members[0])}>+ Add money to fund</button>
      </div>
      <p className="hint">To pay from the fund, pick “Common fund” under Paid by. Leftover money is paid back in Settle up.</p>
      {adding !== null && <FundAddSheet T={T} who={adding} update={update} onClose={() => setAdding(null)} />}
    </section>
  );
}

function FundAddSheet({ T, who, update, onClose }: { T: Trip; who: string; update: Update; onClose: () => void }) {
  const fund = T.fund!;
  const f = fundStats(T)!;
  const [from, setFrom] = useState(who);
  const [cur, setCur] = useState(fund.cur);
  const dueFor = (m: string) => {
    if (!fund.target) return '';
    const left = fund.target - conv(T, (f.given[m] || 0) / 100, T.view, fund.cur);
    return left > 0.004 ? String(Math.round(left * 100) / 100) : '';
  };
  const [amt, setAmt] = useState(dueFor(who));
  const [err, setErr] = useState('');
  function save(e: React.FormEvent) {
    e.preventDefault();
    const a = Math.round(parseFloat(amt) * 100) / 100;
    if (!(a > 0)) return setErr('Enter an amount greater than 0.');
    update(t => { t.payments.push({ id: newId(), from, to: fund.holder, amt: a, cur: isLocal(T) ? 'PHP' : cur, at: Date.now(), fund: true, pending: needsConfirm(T, fund.holder), ref: '', proof: '', by: T.me, for: '' }); });
    onClose();
  }
  return (
    <Sheet title="Add money to the fund" onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <div className="field"><label className="label" htmlFor="fFrom">From</label>
          <select id="fFrom" value={from} onChange={e => { setFrom(e.target.value); setCur(fund.cur); setAmt(dueFor(e.target.value)); }}>{T.members.map(m => <option key={m}>{m}</option>)}</select></div>
        <div className="amtrow">
          {!isLocal(T) && (
            <div className="seg inline" role="radiogroup" aria-label="Currency">
              {[...tripCurs(T).filter(c => c !== 'PHP'), 'PHP'].map(c => <label key={c}><input type="radio" name="fCur" checked={cur === c} onChange={() => setCur(c)} />{c === 'PHP' ? '₱' : symOf(T, c).trim()}</label>)}
            </div>
          )}
          <input type="number" min="0" step="0.01" inputMode="decimal" placeholder="0" aria-label="Amount" value={amt} onChange={e => { setAmt(e.target.value); setErr(''); }} autoFocus />
        </div>
        <p className="hint">{from === fund.holder ? `${from} holds the fund, so this is their own share going in.` : `${from} gives this to ${fund.holder}, who holds the fund.`}</p>
        <p className="err" role="alert">{err}</p>
        <button className="btn block" type="submit">Add to fund</button>
      </form>
    </Sheet>
  );
}

/** Turn the fund on, change who holds it and how much each person puts in, or turn it off. */
export function FundSetupSheet({ T, update, onClose }: { T: Trip; update: Update; onClose: () => void }) {
  const { user } = useApp();
  const owner = isOwnerOf(T, user?.id);
  const locked = !!T.fund && !canManageFund(T, user?.id);
  const [holder, setHolder] = useState(T.fund?.holder ?? (T.members.includes(T.me) ? T.me : T.members[0] || ''));
  const [target, setTarget] = useState(T.fund?.target ? String(T.fund.target) : '');
  const [cur, setCur] = useState(T.fund?.cur ?? (isLocal(T) ? 'PHP' : 'PHP'));
  const used = T.payments.some(p => p.fund) || T.expenses.some(e => e.fromFund);
  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!holder) return;
    const tg = Math.max(0, Math.round((parseFloat(target) || 0) * 100) / 100);
    const was = T.fund?.holder || '';
    update(t => {
      const old = t.fund?.holder;
      t.fund = { holder, target: tg, cur: isLocal(T) ? 'PHP' : cur };
      // A new holder takes over the money already in the fund and what was paid from it.
      if (old && old !== holder) {
        t.payments.forEach(p => { if (p.fund && p.to === old) p.to = holder; });
        t.expenses.forEach(x => { if (x.fromFund && x.paid === old) x.paid = holder; });
      }
    }, was && was !== holder ? { server: { fn: 'sync_fund_items', args: { old_holder: was } } } : undefined);
    onClose();
  }
  return (
    <Sheet title="Common fund" onClose={onClose}>
      {locked ? (
        <p className="note">Only the trip owner can change the common fund on this trip. {T.fund!.holder} holds the money.</p>
      ) : (
      <form className="stack" onSubmit={save}>
        <p className="hint">Everyone chips in to one pool, one person holds it, and shared costs are paid from it. Settle up still works out who owes what, including returning any leftover.</p>
        <div className="field"><label className="label" htmlFor="fHolder">Who holds the money</label>
          <select id="fHolder" value={holder} onChange={e => setHolder(e.target.value)}>{T.members.map(m => <option key={m}>{m}</option>)}</select></div>
        <div className="field"><label className="label" htmlFor="fTarget">Each person puts in (optional)</label>
          <div className="amtrow">
            {!isLocal(T) && (
              <div className="seg inline" role="radiogroup" aria-label="Currency">
                {[...tripCurs(T).filter(c => c !== 'PHP'), 'PHP'].map(c => <label key={c}><input type="radio" name="fsCur" checked={cur === c} onChange={() => setCur(c)} />{c === 'PHP' ? '₱' : symOf(T, c).trim()}</label>)}
              </div>
            )}
            <input id="fTarget" type="number" min="0" step="0.01" inputMode="decimal" placeholder="e.g. 2000" value={target} onChange={e => setTarget(e.target.value)} />
          </div></div>
        <button className="btn block" type="submit">{T.fund ? 'Save' : 'Start common fund'}</button>
        {T.fund && (
          <button type="button" className="btn ghost block" onClick={() => {
            update(t => { t.fund = null; t.payments.forEach(p => { p.fund = false; }); t.expenses.forEach(x => { x.fromFund = false; }); },
              { server: { fn: 'sync_fund_items', args: { old_holder: T.fund?.holder || '' } } });
            onClose();
          }}>Turn off common fund</button>
        )}
        {T.fund && used && <p className="hint">Turning it off keeps every amount. Money put in becomes a payment to {T.fund.holder}, and costs paid from the fund count as paid by {T.fund.holder}.</p>}
        {owner && T.accounts.length > 1 && (
          <label className="checkline">
            <input type="checkbox" checked={!!T.fundOwnerOnly} onChange={e => { const on = e.target.checked; update(t => { t.fundOwnerOnly = on; }); }} />
            {' '}Only I can change or turn off the fund
          </label>
        )}
      </form>
      )}
    </Sheet>
  );
}
