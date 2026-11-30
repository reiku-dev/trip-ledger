'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useApp } from '@/app/providers';
import {
  alt, altP, backupText, balances, conv, curName, fmtD, grandTotal, isLocal, money, myStats, newId, otherCur,
  settle, summaryText, symOf, type Trip,
} from '@/lib/ledger';

const SYNC_TEXT: Record<string, string> = {
  idle: '',
  saving: 'Saving…',
  saved: 'Saved',
  offline: 'Offline · saved on this phone, syncs later',
  error: 'Not saved',
};

export default function TripLedger({ trip }: { trip: Trip }) {
  const { store, snap, toast } = useApp();
  const router = useRouter();
  const T = trip;
  const L = isLocal(T);
  const V = T.view;
  const fx = symOf(T, T.cur).trim();

  const update = (fn: (t: Trip) => void) => {
    if (!store) return;
    const t = structuredClone(T);
    fn(t);
    t.updatedAt = Date.now();
    store.save(t);
  };

  /* ----- exchange rate + converter ----- */
  const [rateStr, setRateStr] = useState(String(T.rate));
  const rateFocused = useRef(false);
  useEffect(() => { if (!rateFocused.current) setRateStr(String(T.rate)); }, [T.rate]);
  const [cvF, setCvF] = useState('100');
  const [cvP, setCvP] = useState('');
  const [cvLast, setCvLast] = useState<'F' | 'P'>('F');
  useEffect(() => {
    if (L) return;
    const r = (n: number) => String(Math.round(n * 100) / 100);
    if (cvLast === 'F') { const v = parseFloat(cvF); setCvP(v >= 0 ? r(v * T.rate) : ''); }
    else { const v = parseFloat(cvP); setCvF(v >= 0 ? r(v / T.rate) : ''); }
  }, [cvF, cvP, cvLast, T.rate, L]);

  /* ----- people ----- */
  const [memName, setMemName] = useState('');

  /* ----- expense form ----- */
  const [desc, setDesc] = useState('');
  const [amt, setAmt] = useState('');
  const [eCur, setECur] = useState(L ? 'PHP' : T.lastCur);
  const [paid, setPaid] = useState(T.members.includes(T.me) ? T.me : T.members[0] || '');
  const [split, setSplit] = useState<string[]>(T.members);
  const [editing, setEditing] = useState<string | null>(null);
  const [eErr, setEErr] = useState('');
  const prevMembers = useRef(T.members);
  const formRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const added = T.members.filter(m => !prevMembers.current.includes(m));
    prevMembers.current = T.members;
    setSplit(s => [...s.filter(m => T.members.includes(m)), ...added.filter(m => !s.includes(m))]);
    setPaid(p => (T.members.includes(p) ? p : T.members.includes(T.me) ? T.me : T.members[0] || ''));
  }, [T.members, T.me]);

  const a = parseFloat(amt);
  const perHead = split.length && a > 0
    ? `${money(T, a / split.length, eCur)} each${altP(T, a / split.length, eCur)}, split between ${split.length} ${split.length === 1 ? 'person' : 'people'}`
    : split.length ? `${split.length} ${split.length === 1 ? 'person' : 'people'} splitting` : 'Pick at least one person.';

  function resetForm() {
    setEditing(null); setDesc(''); setAmt(''); setEErr(''); setSplit(T.members); setECur(L ? 'PHP' : T.lastCur);
  }
  function submitExpense(e: React.FormEvent) {
    e.preventDefault();
    const amount = Math.round(parseFloat(amt) * 100) / 100;
    if (!T.members.length) return setEErr('Add people first.');
    if (!(amount > 0)) return setEErr('Enter an amount greater than 0.');
    if (!split.length) return setEErr('Pick at least one person to split with.');
    const c = L ? 'PHP' : eCur;
    const d = desc.trim() || 'Expense';
    const ordered = T.members.filter(m => split.includes(m));
    const wasEditing = editing;
    update(t => {
      if (wasEditing) {
        const x = t.expenses.find(v => v.id === wasEditing);
        if (x) Object.assign(x, { desc: d, amt: amount, cur: c, paid, split: ordered });
      } else {
        t.expenses.push({ id: newId(), desc: d, amt: amount, cur: c, paid, split: ordered, at: Date.now() });
      }
      t.lastCur = c;
    });
    resetForm();
    toast(wasEditing ? 'Expense updated.' : 'Expense added.');
  }
  function startEdit(id: string) {
    const x = T.expenses.find(v => v.id === id);
    if (!x) return;
    setEditing(id); setDesc(x.desc); setAmt(String(x.amt)); setPaid(x.paid); setECur(x.cur); setSplit(x.split); setEErr('');
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function removeExpense(id: string) {
    update(t => { t.expenses = t.expenses.filter(x => x.id !== id); });
    if (editing === id) resetForm();
  }

  /* ----- settle + payments ----- */
  const transfers = settle(T);
  const { b, paid: paidBy, owed, sent, recv } = balances(T);
  const [pFrom, setPFrom] = useState(T.members[0] || '');
  const [pTo, setPTo] = useState(T.members[1] || T.members[0] || '');
  const [pAmt, setPAmt] = useState('');
  const [pCur, setPCur] = useState(V);
  const [pErr, setPErr] = useState('');
  const effFrom = T.members.includes(pFrom) ? pFrom : T.members[0] || '';
  const effTo = T.members.includes(pTo) ? pTo : T.members.find(m => m !== effFrom) || '';
  function recordPayment(e: React.FormEvent) {
    e.preventDefault();
    const amount = Math.round(parseFloat(pAmt) * 100) / 100;
    const from = effFrom, to = effTo;
    if (!from || !to) return setPErr('Pick who paid and who received.');
    if (from === to) return setPErr('Pick two different people.');
    if (!(amount > 0)) return setPErr('Enter an amount greater than 0.');
    setPErr('');
    update(t => { t.payments.push({ id: newId(), from, to, amt: amount, cur: L ? 'PHP' : pCur, at: Date.now() }); });
    setPAmt('');
  }

  /* ----- share, backup, delete ----- */
  const [copyFallback, setCopyFallback] = useState('');
  const [confirmDel, setConfirmDel] = useState(false);
  async function copy(text: string, ok: string) {
    try { await navigator.clipboard.writeText(text); toast(ok); setCopyFallback(''); }
    catch { setCopyFallback(text); }
  }
  function deleteTrip() {
    store?.remove(T.id);
    toast('Trip deleted.');
    router.replace('/');
  }

  const me = T.members.includes(T.me) ? T.me : T.members[0] || '';
  const mine = me ? myStats(T, me) : null;
  const total = grandTotal(T);

  return (
    <>
      <header className="topbar">
        <Link className="back" href="/">‹ My trips</Link>
        <span className="sync hint" aria-live="polite">{SYNC_TEXT[snap.sync]}</span>
      </header>

      <header>
        <div className="trip">
          <input type="text" id="tripName" aria-label="Trip name" value={T.name}
            onChange={e => update(t => { t.name = e.target.value; })}
            onBlur={e => { if (!e.target.value.trim()) update(t => { t.name = 'Untitled trip'; }); }} />
        </div>
        <p className="sub">{[T.country, L ? 'Local trip · pesos only' : `${T.cur} · ${fx}1 = ₱${T.rate}`].filter(Boolean).join(' · ')}</p>
        <div className="total">
          <span>Total spent <b>{money(T, total, V)}</b> <small>{T.expenses.length ? alt(T, total, V) : ''}</small></span>
          <span>Expenses <b>{T.expenses.length}</b></span>
        </div>
      </header>

      {!L && (
        <section aria-labelledby="h-fx">
          <h2 id="h-fx">Exchange rate</h2>
          <div className="fx">
            <div className="field">
              <label className="label" htmlFor="rate">Rate</label>
              <div className="ratebox"><span>{fx}1 = ₱</span>
                <input type="number" id="rate" min="0" step="any" inputMode="decimal" value={rateStr}
                  onFocus={() => { rateFocused.current = true; }}
                  onBlur={() => { rateFocused.current = false; setRateStr(String(T.rate)); }}
                  onChange={e => { setRateStr(e.target.value); const v = parseFloat(e.target.value); if (v > 0) update(t => { t.rate = v; }); }} />
              </div>
              <span className="hint">₱1 = {fx}{(1 / T.rate).toLocaleString('en-PH', { maximumFractionDigits: 4 })}</span>
            </div>
            <div className="field">
              <span className="label">Quick converter</span>
              <div className="conv">
                <span className="cur">{fx}</span>
                <input type="number" inputMode="decimal" aria-label={`Amount in ${T.cur}`} value={cvF} onChange={e => { setCvLast('F'); setCvF(e.target.value); }} />
                <span className="eq">=</span><span className="cur">₱</span>
                <input type="number" inputMode="decimal" aria-label="Amount in pesos" value={cvP} onChange={e => { setCvLast('P'); setCvP(e.target.value); }} />
              </div>
            </div>
          </div>
          <div className="headrow">
            <span className="label">Show totals and payments in</span>
            <span className="seg" role="radiogroup" aria-label="Currency for totals and payments">
              {['PHP', T.cur].map(c => (
                <label key={c} htmlFor={`v-${c}`}>
                  <input type="radio" name="view" id={`v-${c}`} value={c} checked={V === c} onChange={() => { update(t => { t.view = c; }); setPCur(c); }} />
                  {c === 'PHP' ? '₱ Peso' : fx}
                </label>
              ))}
            </span>
          </div>
        </section>
      )}

      <section aria-labelledby="h-mem">
        <h2 id="h-mem">People</h2>
        <div className="chips">
          {T.members.length ? T.members.map(m => (
            <span className="chip" key={m}>{m}
              <button type="button" aria-label={`Remove ${m}`} onClick={() => {
                if (T.expenses.some(x => x.paid === m || x.split.includes(m)) || T.payments.some(p => p.from === m || p.to === m)) {
                  setEErr(`Can't remove ${m} because they're part of an expense or payment. Edit or remove those first.`);
                  return;
                }
                update(t => { t.members = t.members.filter(x => x !== m); });
              }}>×</button>
            </span>
          )) : <span className="empty">No one added yet. Add names first.</span>}
        </div>
        <form className="row" onSubmit={e => {
          e.preventDefault();
          const n = memName.trim();
          setMemName('');
          if (!n || T.members.some(m => m.toLowerCase() === n.toLowerCase())) return;
          update(t => { t.members.push(n); });
        }}>
          <input type="text" placeholder="Name (e.g. Jessa)" aria-label="New person's name" value={memName} onChange={e => setMemName(e.target.value)} />
          <button className="btn ghost" type="submit" style={{ flex: '0 0 auto' }}>Add</button>
        </form>
      </section>

      <section aria-labelledby="h-add" ref={formRef}>
        <h2 id="h-add">{editing ? 'Edit expense' : 'New expense'}</h2>
        <form className="stack" onSubmit={submitExpense}>
          <div className="row">
            <div className="field" style={{ flex: '2 1 220px' }}>
              <label className="label" htmlFor="eDesc">What for</label>
              <input type="text" id="eDesc" placeholder="e.g. Dinner, tickets, Grab" value={desc} onChange={e => setDesc(e.target.value)} />
            </div>
            <div className="field" style={{ flex: '1 1 240px' }}>
              <label className="label" htmlFor="eAmt">Amount</label>
              <div className="amtrow">
                {!L && (
                  <span className="seg" role="radiogroup" aria-label="Expense currency">
                    {[T.cur, 'PHP'].map(c => (
                      <label key={c} htmlFor={`c-${c}`}>
                        <input type="radio" name="eCur" id={`c-${c}`} value={c} checked={eCur === c} onChange={() => setECur(c)} />
                        {c === 'PHP' ? '₱' : fx}
                      </label>
                    ))}
                  </span>
                )}
                <input type="number" id="eAmt" min="0" step="0.01" inputMode="decimal" placeholder="0" value={amt} onChange={e => setAmt(e.target.value)} />
              </div>
            </div>
          </div>
          <div className="field" style={{ maxWidth: 320 }}>
            <label className="label" htmlFor="ePaid">Paid by</label>
            <select id="ePaid" value={paid} onChange={e => setPaid(e.target.value)}>
              {T.members.map(m => <option key={m}>{m}</option>)}
            </select>
          </div>
          <div className="field">
            <div className="headrow">
              <span className="label">Split between</span>
              <span style={{ display: 'flex', gap: 4 }}>
                <button type="button" className="icon" onClick={() => setSplit([paid])}>Just the payer</button>
                <button type="button" className="icon" onClick={() => setSplit(T.members)}>Everyone</button>
                <button type="button" className="icon" onClick={() => setSplit([])}>None</button>
              </span>
            </div>
            <div className="split">
              {T.members.map((m, i) => (
                <label key={m} htmlFor={`sp${i}`}>
                  <input type="checkbox" id={`sp${i}`} checked={split.includes(m)}
                    onChange={e => setSplit(s => (e.target.checked ? [...s, m] : s.filter(x => x !== m)))} />
                  {m}
                </label>
              ))}
            </div>
            <span className="hint">{perHead}</span>
          </div>
          <p className="err" role="alert">{eErr}</p>
          <div className="foot">
            <button className="btn mango" type="submit">{editing ? 'Save changes' : 'Add expense'}</button>
            {editing && <button className="btn ghost" type="button" onClick={resetForm}>Cancel</button>}
          </div>
        </form>
      </section>

      <section aria-labelledby="h-list">
        <h2 id="h-list">Expenses</h2>
        <div className="list">
          {T.expenses.length ? [...T.expenses].reverse().map(e => {
            const all = e.split.length === T.members.length && T.members.every(m => e.split.includes(m));
            const personal = e.split.length === 1 && e.split[0] === e.paid;
            return (
              <div className="exp" key={e.id}>
                <div className="what">{e.desc}
                  {personal ? <span className="tag self">personal</span> : !all && <span className="tag">{e.split.length} only</span>}
                </div>
                <div className="amt">{money(T, e.amt, e.cur)}<small>{alt(T, e.amt, e.cur)}</small></div>
                <div className="act">
                  <button type="button" className="icon" onClick={() => startEdit(e.id)}>Edit</button>
                  <button type="button" className="icon" onClick={() => removeExpense(e.id)}>Remove</button>
                </div>
                <div className="meta">
                  {e.at ? `${fmtD(e.at)} · ` : ''}Paid by {e.paid} · split: {all ? 'everyone' : e.split.join(', ')} ({money(T, e.amt / e.split.length, e.cur)} each)
                </div>
              </div>
            );
          }) : <p className="empty">No expenses yet. Use the form above to add one.</p>}
        </div>
      </section>

      <section aria-labelledby="h-bal">
        <h2 id="h-bal">Balances</h2>
        <div className="bal">
          {T.members.length ? T.members.map(m => {
            const v = b[m] / 100;
            const cls = v > 0.004 ? 'pos' : v < -0.004 ? 'neg' : '';
            return (
              <div className="b" key={m}>
                <span className="n">{m}</span>
                <span className={`v ${cls}`}>{v > 0.004 ? '+' : ''}{money(T, v, V)}<small>{alt(T, v, V)}</small></span>
                <span className="s">{v > 0.004 ? 'gets money back' : v < -0.004 ? 'owes' : 'settled'}</span>
                <span className="s">Paid {money(T, paidBy[m] / 100, V)} · Share {money(T, owed[m] / 100, V)}</span>
                {(sent[m] || recv[m]) ? <span className="s">Sent {money(T, sent[m] / 100, V)} · Received {money(T, recv[m] / 100, V)}</span> : null}
              </div>
            );
          }) : <p className="empty">No people yet.</p>}
        </div>
      </section>

      <section aria-labelledby="h-me">
        <div className="headrow">
          <h2 id="h-me">My spending</h2>
          <span className="mesel">
            <label className="label" htmlFor="meSel">I am</label>
            <select id="meSel" value={me} onChange={e => { const v = e.target.value; update(t => { t.me = v; }); setPaid(v); }}>
              {T.members.map(m => <option key={m}>{m}</option>)}
            </select>
          </span>
        </div>
        <p className="hint" style={{ margin: 0 }}>Everything you spent on this trip: your personal expenses plus your share of split ones.</p>
        {mine ? (
          <>
            <div className="mestats">
              {([['My total spending', mine.own + mine.grp, 'main'], ['Personal', mine.own, ''], ['Share of splits', mine.grp, ''], ['Today', mine.td, '']] as const).map(([k, v, cls]) => (
                <div className={`stat ${cls}`} key={k}><span className="k">{k}</span><span className="v">{money(T, v / 100, V)}</span><small>{alt(T, v / 100, V)}</small></div>
              ))}
            </div>
            <div className="list">
              {mine.rows.length ? mine.rows.map(({ e, mine: m, solo }) => (
                <div className="mrow" key={e.id}>
                  <div className="what">{e.desc}{solo && <span className="tag self">personal</span>}</div>
                  <div className="amt">{money(T, m / 100, V)}<small>{alt(T, m / 100, V)}</small></div>
                  <div className="meta">{[e.at ? fmtD(e.at) : '', solo ? money(T, e.amt, e.cur) : `my share of ${money(T, e.amt, e.cur)}, split ${e.split.length} ways`].filter(Boolean).join(' · ')}</div>
                </div>
              )) : <p className="empty">No expenses for {me} yet.</p>}
            </div>
          </>
        ) : <p className="empty">Add people first.</p>}
      </section>

      <section aria-labelledby="h-set">
        <h2 id="h-set">Settle up</h2>
        <p className="hint" style={{ margin: 0 }}>
          Each person pays only the people they owe.{!L && ` Shown in ${curName(T, V)}, with the ${curName(T, otherCur(T, V))} equivalent.`}
        </p>
        <div className="settle">
          {transfers.length ? transfers.map(([f, to, c]) => (
            <div className="pay" key={f + '>' + to}>
              <span className="who">{f}</span><span className="arrow">pays</span><span className="who">{to}</span>
              <span className="v">{money(T, c / 100, V)}<small>{alt(T, c / 100, V)}</small></span>
              <button type="button" className="btn ghost sm" onClick={() => {
                update(t => { t.payments.push({ id: newId(), from: f, to, amt: c / 100, cur: V, at: Date.now() }); });
                toast(`Recorded: ${f} paid ${to}.`);
              }}>Mark paid</button>
            </div>
          )) : <p className="empty">{T.expenses.length ? 'Everyone is settled. No payments needed.' : 'Add expenses to see who owes whom.'}</p>}
        </div>
        <div className="field" style={{ marginTop: 6 }}>
          <span className="label">Payments made</span>
          <div className="list">
            {T.payments.length ? [...T.payments].reverse().map(p => (
              <div className="mrow" key={p.id}>
                <div className="what">{p.from} → {p.to}</div>
                <div className="amt">{money(T, p.amt, p.cur)}<small>{alt(T, p.amt, p.cur)}</small></div>
                <div className="meta">{p.at ? `${fmtD(p.at)} · ` : ''}
                  <button type="button" className="icon" style={{ padding: '0 4px' }} onClick={() => update(t => { t.payments = t.payments.filter(x => x.id !== p.id); })}>Undo</button>
                </div>
              </div>
            )) : <p className="empty">No payments recorded yet.</p>}
          </div>
        </div>
        <form className="row" onSubmit={recordPayment} aria-label="Record a payment">
          <div className="field"><label className="label" htmlFor="pFrom">From</label>
            <select id="pFrom" value={effFrom} onChange={e => setPFrom(e.target.value)}>{T.members.map(m => <option key={m}>{m}</option>)}</select></div>
          <div className="field"><label className="label" htmlFor="pTo">To</label>
            <select id="pTo" value={effTo} onChange={e => setPTo(e.target.value)}>{T.members.map(m => <option key={m}>{m}</option>)}</select></div>
          <div className="field"><label className="label" htmlFor="pAmt">Amount</label>
            <div className="amtrow">
              {!L && (
                <select aria-label="Payment currency" value={pCur} onChange={e => setPCur(e.target.value)}>
                  <option value="PHP">₱</option><option value={T.cur}>{fx}</option>
                </select>
              )}
              <input type="number" id="pAmt" min="0" step="0.01" inputMode="decimal" placeholder="0" value={pAmt} onChange={e => setPAmt(e.target.value)} />
            </div>
          </div>
          <button className="btn ghost" type="submit" style={{ flex: '0 0 auto' }}>Record payment</button>
        </form>
        <p className="err" role="alert">{pErr}</p>
      </section>

      <section aria-labelledby="h-opt">
        <h2 id="h-opt">Share and back up</h2>
        <div className="foot">
          <button className="btn ghost" type="button" onClick={() => copy(summaryText(T), 'Summary copied. Paste it in your group chat.')}>Copy summary</button>
          <button className="btn ghost" type="button" onClick={() => copy(backupText(T), 'Backup data copied.')}>Copy backup data</button>
        </div>
        {copyFallback && (
          <div className="field">
            <span className="hint">Select and copy the text below:</span>
            <textarea rows={6} readOnly value={copyFallback} onFocus={e => e.target.select()} />
          </div>
        )}
        {confirmDel ? (
          <div className="confirm">
            <span>Delete &quot;{T.name}&quot; and all its expenses? This can&apos;t be undone.</span>
            <button className="btn danger" type="button" onClick={deleteTrip}>Yes, delete trip</button>
            <button className="btn ghost" type="button" onClick={() => setConfirmDel(false)}>Cancel</button>
          </div>
        ) : (
          <button className="link" style={{ color: 'var(--owe)', alignSelf: 'flex-start' }} type="button" onClick={() => setConfirmDel(true)}>Delete this trip</button>
        )}
      </section>
    </>
  );
}
