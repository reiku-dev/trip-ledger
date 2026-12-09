'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useApp } from '@/app/providers';
import {
  alt, backupText, conv, balances, categoryTotals, curName, expensesByDay, grandTotal, isLocal, money, myStats, newId, otherCur,
  settle, needsConfirm, toConfirm, canEditExpense, canEditPayment, isOwnerOf, summaryText, symOf, todayYmd, tripCountries, tripCurs, rateOf, tripDates, tripDayList, tripDays, ymd, ymdToMs, type Expense, type Installments, type Trip, paidByText, presentOn,
  inviteLive,
} from '@/lib/ledger';
import { CATEGORIES, categoryOf, guessCategory, type CategoryId } from '@/lib/categories';
import { countryName, flag, provinceName } from '@/lib/countries';
import { CatIcon, Icon, ProvincePicker, Sheet } from './ui';
import TripMap from './TripMap';
import { DaysTab } from './TripDays';
import { FundCard, FundSetupSheet } from './Fund';
import { BuddyAdd } from './Buddies';
import { FlightsCard } from './Flights';
import { CountriesField } from './Rates';
import { ConfirmCard } from './Confirm';
import { ping } from '@/lib/push';
import { mediaPath, uploadImage } from '@/lib/media';
import { ActivityButton, ActivitySheet, Comments } from './Activity';
import { SplitEditor, itemsTotal, splitProblem, type SplitState } from './Split';
import { BudgetCard, BudgetSheet, ChecklistCard, Confetti, CoverField, PaySheet, PlacesField, ReceiptField, useCoverUrl } from './TripExtras';
import { ADD_EVENT } from './BottomNav';
import { AwayNote, ManyPayers, PresenceField } from './Presence';
import { AttentionCard } from './Attention';
import { TravelDocsCard } from './TravelDocs';
import { InstallmentFields, InstallmentsCard, InstNote, type PayReq } from './Installments';
import type { SaveOpts } from '@/lib/store';
import { Donut } from './Charts';
import { DailyOverview } from './DailyOverview';

const SYNC_TEXT: Record<string, string> = { idle: '', saving: 'Saving…', saved: 'Saved', offline: 'Offline · will sync', error: 'Not saved' };
type Tab = 'overview' | 'days' | 'expenses' | 'settle' | 'me';

export default function TripLedger({ trip }: { trip: Trip }) {
  const { store, snap, toast, sb } = useApp();
  const T = trip;
  const L = isLocal(T);
  const V = T.view;
  const [tab, setTab] = useState<Tab>('overview');
  const [sheet, setSheet] = useState<'' | 'expense' | 'settings' | 'payment' | 'budget' | 'fund' | 'activity'>('');
  const [paying, setPaying] = useState<PayReq | null>(null);
  const [fire, setFire] = useState(0);
  const coverUrl = useCoverUrl(trip);
  const [editId, setEditId] = useState<string | null>(null);

  const update = (fn: (t: Trip) => void, opts?: SaveOpts) => {
    if (!store) return;
    const t = structuredClone(T);
    fn(t);
    t.updatedAt = Date.now();
    store.save(t, opts);
  };

  const total = grandTotal(T);
  const me = T.members.includes(T.me) ? T.me : T.members[0] || '';
  const mine = me ? myStats(T, me) : null;
  const days = tripDays(T);
  const transfers = settle(T);
  // Confetti when the last payment settles everyone.
  const prevOpen = useRef(transfers.length);
  useEffect(() => {
    if (prevOpen.current > 0 && transfers.length === 0 && T.expenses.length) setFire(Date.now());
    prevOpen.current = transfers.length;
  }, [transfers.length, T.expenses.length]);
  const place = L ? (T.provinces.length ? T.provinces.map(provinceName).slice(0, 3).join(', ') + (T.provinces.length > 3 ? ` +${T.provinces.length - 3}` : '') : 'Philippines') : [tripCountries(T).map(countryName).join(' & ') || T.country, ...T.places.slice(0, 2)].filter(Boolean).join(', ') + (T.places.length > 2 ? ` +${T.places.length - 2}` : '');

  useEffect(() => {
    const add = () => { setEditId(null); setSheet('expense'); };
    window.addEventListener(ADD_EVENT, add);
    return () => window.removeEventListener(ADD_EVENT, add);
  }, []);

  return (
    <>
      <header className="topbar">
        <Link className="back" href="/"><Icon.back />Trips</Link>
        <span className="sync" aria-live="polite">{SYNC_TEXT[snap.sync]}</span>
        <span className="topbar-acts">
          {(T.log.length > 0 || T.comments.length > 0 || T.accounts.length > 1) && <ActivityButton T={T} onOpen={() => setSheet('activity')} />}
          <Link className="icon-btn" href={`/report?id=${encodeURIComponent(T.id)}`} aria-label="Report, statements and Excel" title="Report">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /><path d="M9 13h6M9 17h4" /></svg>
          </Link>
          <button className="icon-btn" type="button" aria-label="Trip settings" onClick={() => setSheet('settings')}><Icon.gear /></button>
        </span>
      </header>

      <section className={`hero ${coverUrl ? 'has-cover' : ''} ${tab !== 'overview' ? 'compact' : ''}`}>
        {coverUrl && <div className="hero-photo"><img src={coverUrl} alt="" /></div>}
        <div>
          <p className="meta">{tripCountries(T).map(flag).join(' ')} {place} · {tripDates(T)}{T.accounts.length > 1 ? ` · shared with ${T.accounts.length - 1}` : ''}</p>
          <h1 className="name" style={{ marginTop: 4 }}>{T.name}</h1>
        </div>
        <div>
          <div className="big">{money(T, total, V)}</div>
          {!L && <div className="sub2">{alt(T, total, V)} · {tripCurs(T).filter(c => c !== 'PHP').map(c => `${symOf(T, c).trim()}1 = ₱${rateOf(T, c)}`).join(' · ')}</div>}
        </div>
        <div className="hero-stats">
          <div><div className="k">Your share</div><div className="v">{mine ? money(T, (mine.own + mine.grp) / 100, V) : '—'}</div></div>
          {(() => { const myB = T.me && T.members.includes(T.me) ? balances(T).b[T.me] / 100 : 0; return (
            <div><div className="k">{myB < -0.004 ? 'You owe' : myB > 0.004 ? "You're owed" : 'Your balance'}</div>
              <div className={`v ${myB < -0.004 ? 'neg' : myB > 0.004 ? 'pos' : ''}`}>{Math.abs(myB) > 0.004 ? money(T, Math.abs(myB), V) : 'Settled'}</div></div>); })()}
          <div><div className="k">Per day</div><div className="v">{days ? money(T, total / days, V) : '—'}</div></div>
        </div>
      </section>

      <div className="tabs">
        <div className="seg tabs5" role="tablist" aria-label="Trip sections">
          {([['overview', 'Overview'], ['days', 'Days'], ['expenses', 'Expenses'], ['settle', 'Settle'], ['me', 'Mine']] as const).map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => { setTab(k); window.scrollTo({ top: 0 }); }}>
              {l}{k === 'settle' && transfers.length ? ` (${transfers.length})` : ''}{k === 'settle' && toConfirm(T).length > 0 && <span className="dot-new" aria-label="payments to confirm" />}
            </button>
          ))}
        </div>
      </div>

      {tab === 'overview' && (
        <div className="ov-grid">
          <AttentionCard T={T} update={update} onPay={setPaying} onSettle={() => { setTab('settle'); window.scrollTo({ top: 0 }); }} />
          <DailyOverview T={T} onOpen={id => { setEditId(id); setSheet('expense'); }} />
          <TravelDocsCard T={T} />
          <FlightsCard T={T} update={update} quiet={isLocal(T)} />
          <BudgetCard T={T} onEdit={() => setSheet('budget')} />
          <FundCard T={T} update={update} onSetup={() => setSheet('fund')} />
          <ChecklistCard T={T} update={update} />
          <TripMap T={T} onEdit={() => setSheet('settings')} />
          <Overview T={T} />
          {(T.expenses.length > 0 || T.cover) && (
            <Link href={`/recap?id=${encodeURIComponent(T.id)}`} className="recap-cta">
              <span><b>Trip recap</b><br /><small>One image of this trip to share or keep</small></span><span className="go">Make recap</span></Link>
          )}
        </div>
      )}
      {tab === 'days' && <div className="days-grid"><DaysTab T={T} update={update} onSettings={() => setSheet('settings')} /></div>}
      {tab === 'expenses' && <Expenses T={T} onOpen={id => { setEditId(id); setSheet('expense'); }} />}
      {tab === 'settle' && <div className="two-grid"><InstallmentsCard T={T} update={update} onPay={setPaying} onOpen={id => { setEditId(id); setSheet('expense'); }} /><Settle T={T} update={update} onRecord={() => setSheet('payment')} onPay={setPaying} /></div>}
      {tab === 'me' && <div className="two-grid"><Mine T={T} me={me} update={update} /></div>}

      <button className="fab" type="button" onClick={() => { setEditId(null); setSheet('expense'); }}><Icon.plus />Add expense</button>

      {sheet === 'expense' && <ExpenseSheet T={T} editId={editId} update={update} onClose={() => setSheet('')} toast={toast} />}
      {sheet === 'payment' && <PaymentSheet T={T} update={update} onClose={() => setSheet('')} />}
      {sheet === 'settings' && <SettingsSheet T={T} update={update} onClose={() => setSheet('')} onBudget={() => setSheet('budget')} onFund={() => setSheet('fund')} />}
      {sheet === 'budget' && <BudgetSheet T={T} update={update} onClose={() => setSheet('')} />}
      {sheet === 'fund' && <FundSetupSheet T={T} update={update} onClose={() => setSheet('')} />}
      {sheet === 'activity' && <ActivitySheet T={T} social={snap.social} onClose={() => setSheet('')} onOpenExpense={id => { setEditId(id); setSheet('expense'); }} />}
      {paying && <PaySheet T={T} {...paying} onClose={() => setPaying(null)} onPaid={({ id, ref, proof }) => {
        const { from, to, cents, cur, forId } = paying;
        const pending = needsConfirm(T, to);
        update(x => { x.payments.push({ id, from, to, amt: cents / 100, cur: cur ?? V, at: Date.now(), fund: false, pending, ref, proof, by: T.me, for: forId ?? '' }); });
        if (pending) void ping(sb, store ? () => store.flushNow() : undefined, { event: 'payment-pending', tripId: T.id, itemId: id });
        toast(pending ? `Sent to ${to} to confirm.` : `Recorded: ${from} paid ${to}.`);
      }} />}
      <Confetti fire={fire} />
    </>
  );
}

/* ---------- Overview ---------- */
function Overview({ T }: { T: Trip }) {
  const V = T.view;
  const cats = categoryTotals(T);
  const sum = cats.reduce((s, [, v]) => s + v, 0);
  const { b, paid, owed, sent, recv } = balances(T);
  return (
    <>
      <section className="card">
        <h2>Spending</h2>
        {sum ? (
          <>
            <div className="donut-wrap">
              <Donut slices={cats.map(([id, v]) => ({ key: id, value: v, color: categoryOf(id).color, label: categoryOf(id).label }))}
                center={money(T, sum / 100, V).replace(/\.\d\d$/, '')} sub={`${T.expenses.length} expense${T.expenses.length === 1 ? '' : 's'}`}
                label={`Spending by category: ${cats.map(([id, v]) => `${categoryOf(id).label} ${Math.round((v / sum) * 100)}%`).join(', ')}`} />
            </div>
            <div className="list">
              {cats.map(([id, v]) => (
                <div className="item" key={id}>
                  <span className="lead"><span className="dot" style={{ background: categoryOf(id).color }} /></span>
                  <span className="t">{categoryOf(id).label}</span>
                  <span className="s">{Math.round((v / sum) * 100)}% · {(n => `${n} expense${n === 1 ? '' : 's'}`)(T.expenses.filter(e => e.category === id).length)}</span>
                  <span className="v">{money(T, v / 100, V)}<small>{alt(T, v / 100, V)}</small></span>
                </div>
              ))}
            </div>
          </>
        ) : <p className="empty">No expenses yet. Tap “Add expense” to log the first one.</p>}
      </section>

      <section className="card">
        <h2>Split with</h2>
        <ul className="bal-list">
          {T.members.map(m => {
            const v = b[m] / 100;
            const cls = v > 0.004 ? 'pos' : v < -0.004 ? 'neg' : '';
            const moved = sent[m] - recv[m];
            return (
              <li key={m}>
                <span className="bal-av" aria-hidden="true">{m.slice(0, 1).toUpperCase()}</span>
                <span className="bal-who"><b>{m}{m === T.me && <span className="tag soft">you</span>}</b>
                  <small>Paid {money(T, paid[m] / 100, V)} · share {money(T, owed[m] / 100, V)}{moved ? ` · ${moved > 0 ? 'sent' : 'got'} ${money(T, Math.abs(moved) / 100, V)}` : ''}</small></span>
                <span className={`bal-v ${cls}`}>
                  {cls ? <b className="num">{v > 0 ? '+' : ''}{money(T, v, V)}</b> : <b className="bal-ok">Settled</b>}
                  {cls && <small>{v > 0 ? 'gets back' : 'owes'}{alt(T, v, V) ? ` · ${alt(T, Math.abs(v), V)}` : ''}</small>}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
      {!isLocal(T) && <Converter T={T} />}
    </>
  );
}

function Converter({ T }: { T: Trip }) {
  const [cc, setCc] = useState(T.cur === 'PHP' ? tripCurs(T).find(c => c !== 'PHP') ?? 'PHP' : T.cur);
  const rate = rateOf(T, cc);
  const [f, setF] = useState('100');
  const [p, setP] = useState(String(Math.round(100 * rate * 100) / 100));
  const r = (n: number) => String(Math.round(n * 100) / 100);
  return (
    <section className="card">
      <h2>Quick converter</h2>
      {T.more.some(m => m.cur !== T.cur && m.cur !== 'PHP') && (
        <div className="seg inline" role="radiogroup" aria-label="Currency" style={{ alignSelf: 'flex-start' }}>
          {tripCurs(T).filter(c => c !== 'PHP').map(c => <label key={c}><input type="radio" name="cvCur" checked={cc === c} onChange={() => { setCc(c); setP(String(Math.round(parseFloat(f || '0') * rateOf(T, c) * 100) / 100)); }} />{symOf(T, c).trim()}</label>)}
        </div>
      )}
      <div className="conv">
        <span className="cur">{symOf(T, cc).trim()}</span>
        <input type="number" inputMode="decimal" aria-label={`Amount in ${cc}`} value={f} onChange={e => { setF(e.target.value); const v = parseFloat(e.target.value); setP(v >= 0 ? r(v * rate) : ''); }} />
        <span className="muted">=</span><span className="cur">₱</span>
        <input type="number" inputMode="decimal" aria-label="Amount in pesos" value={p} onChange={e => { setP(e.target.value); const v = parseFloat(e.target.value); setF(v >= 0 ? r(v / rate) : ''); }} />
      </div>
      <p className="credit">Uses the trip&apos;s rate. <Link href="/convert">More currencies and rate chart</Link> · <a href="https://www.exchangerate-api.com" target="_blank" rel="noopener noreferrer">Rates By Exchange Rate API</a></p>
    </section>
  );
}

/* ---------- Expenses ---------- */
function Expenses({ T, onOpen }: { T: Trip; onOpen: (id: string) => void }) {
  const V = T.view;
  const [cat, setCat] = useState<string>('all');
  const [q, setQ] = useState('');
  const plain = (x: string) => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const words = plain(q).split(/\s+/).filter(Boolean);
  const hit = (e: Expense) => {
    if (!words.length) return true;
    const hay = plain([e.desc, paidByText(e), e.split.join(' '), categoryOf(e.category).label, e.items.map(i => i.name).join(' '), e.amt.toFixed(2), String(e.amt),
      T.comments.filter(c => c.exp === e.id).map(c => c.text).join(' ')].join(' '));
    return words.every(w => hay.includes(w));
  };
  const shown = T.expenses.filter(e => (cat === 'all' || e.category === cat) && hit(e));
  const groups = expensesByDay({ ...T, expenses: shown });
  if (!T.expenses.length) return <div className="emptybox"><b>No expenses yet</b><span>Tap “Add expense” to log the first one.</span></div>;
  return (
    <section className="stack" style={{ gap: 4 }}>
      <div className="searchbox">
        <span aria-hidden="true">🔎</span>
        <input type="search" placeholder="Search expenses, people, amounts…" aria-label="Search expenses" value={q} onChange={e => setQ(e.target.value)} />
      </div>
      {words.length > 0 && <p className="hint" style={{ margin: '2px 4px 6px' }}>{shown.length ? `${shown.length} found · ${money(T, shown.reduce((a, e) => a + conv(T, e.amt, e.cur, V), 0), V)}` : `Nothing matches “${q}”.`}</p>}
      <div className="chips" style={{ flexWrap: 'nowrap', overflowX: 'auto', paddingBottom: 4 }}>
        <button type="button" className="pick" aria-pressed={cat === 'all'} onClick={() => setCat('all')}>All</button>
        {CATEGORIES.filter(c => T.expenses.some(e => e.category === c.id)).map(c => (
          <button key={c.id} type="button" className="pick" aria-pressed={cat === c.id} onClick={() => setCat(c.id)}>
            <span className="dot" style={{ background: c.color }} />{c.label}</button>
        ))}
      </div>
      {groups.map(g => (
        <div key={g.key}>
          <div className="daylabel"><span>{g.label}</span><span className="num">{money(T, g.total / 100, V)}</span></div>
          <div className="card" style={{ paddingBlock: 2 }}>
            <div className="list">
              {g.items.map(e => <ExpenseRow key={e.id} T={T} e={e} onOpen={onOpen} />)}
            </div>
          </div>
        </div>
      ))}
    </section>
  );
}

function ExpenseRow({ T, e, onOpen }: { T: Trip; e: Expense; onOpen: (id: string) => void }) {
  const all = e.split.length === T.members.length && T.members.every(m => e.split.includes(m));
  const personal = e.split.length === 1 && e.split[0] === e.paid;
  const c = categoryOf(e.category);
  return (
    <button type="button" className="item btnlike" onClick={() => onOpen(e.id)}>
      <span className="lead"><CatIcon id={c.id} color={c.color} /></span>
      <span className="t">{e.desc}{personal ? <span className="tag self">personal</span> : !all ? <span className="tag">{e.split.length} only</span> : null}{e.mode && e.mode !== 'equal' && !personal && <span className="tag soft">{e.mode === 'items' ? 'by item' : e.mode === 'percent' ? '% split' : e.mode === 'shares' ? 'by shares' : 'uneven'}</span>}{e.receipt && <span className="tag soft">receipt</span>}{T.comments.some(c => c.exp === e.id) && <span className="tag soft">💬 {T.comments.filter(c => c.exp === e.id).length}</span>}</span>
      <span className="s">{paidByText(e)} paid · {personal ? 'just them' : all ? 'everyone' : e.split.join(', ')}</span>
      <span className="v">{money(T, e.amt, e.cur)}<small>{alt(T, e.amt, e.cur)}</small></span>
    </button>
  );
}

/* ---------- Settle up ---------- */
function Settle({ T, update, onRecord, onPay }: { T: Trip; update: (fn: (t: Trip) => void) => void; onRecord: () => void; onPay: (p: PayReq) => void }) {
  const V = T.view;
  const { toast, sb, store, user } = useApp();
  const t = settle(T);
  const me = T.me;
  const pend = T.payments.filter(p => p.pending);
  return (
    <>
      {pend.length > 0 && <ConfirmCard T={T} list={pend} update={update} />}
      <section className="card">
        <div className="between"><h2>Who pays whom</h2><Link className="link" href={`/report?id=${encodeURIComponent(T.id)}${me ? `&person=${encodeURIComponent(me)}` : ''}`}>My statement</Link></div>
        <p className="hint">Each person pays only the people they owe.{!isLocal(T) && ` Shown in ${curName(T, V)}.`}</p>
        {t.length ? (
          <div className="stack" style={{ gap: 12 }}>
            {[...new Set(t.map(x => x[1]))]
              .map(to => ({ to, rows: t.filter(x => x[1] === to), sum: t.filter(x => x[1] === to).reduce((a, x) => a + x[2], 0) }))
              .sort((a, b) => b.sum - a.sum)
              .map(({ to, rows, sum }) => {
                const pay = T.accounts.find(a => a.memberName === to)?.pay;
                return (
                  <div className="sgroup" key={to}>
                    <div className="sg-head">
                      <span>{to === me ? <>Owed to <b>you</b></> : <>Pay <b>{to}</b></>}</span>
                      <span className="v">{money(T, sum / 100, V)}</span>
                    </div>
                    {pay?.number && <div className="sg-gcash">{pay.provider || 'GCash'} · {pay.name ? `${pay.name} · ` : ''}{pay.number}</div>}
                    {rows.map(([f, , c]) => (
                      <div className={`sg-row${f === me ? ' me' : ''}`} key={f}>
                        <div className="sg-line">
                          <span className="who">{f}{f === me && <span className="tag soft">you</span>}</span>
                          <span className="v">{money(T, c / 100, V)}{!isLocal(T) && <small>{alt(T, c / 100, V)}</small>}</span>
                        </div>
                        <InstNote T={T} from={f} to={to} />
                        {(() => { const pp = T.payments.filter(p => p.pending && p.from === f && p.to === to); return pp.length ? (
                          <div className="sg-wait">⏳ {money(T, pp.reduce((s2, p) => s2 + conv(T, p.amt, p.cur, V), 0), V)} sent · waiting for {to === me ? 'you' : to} to confirm</div>
                        ) : null; })()}
                        {!T.payments.some(p => p.pending && p.from === f && p.to === to) && <div className={`sg-acts${pay ? '' : ' one'}`}>
                          {pay && <button type="button" className="btn mango sm" onClick={() => onPay({ from: f, to, cents: c, pay })}>{pay.qr ? 'Pay with QR' : `Pay via ${pay.provider || 'GCash'}`}</button>}
                          <button type="button" className="btn soft sm" onClick={() => {
                            const pending = needsConfirm(T, to), pid = newId();
                            update(x => { x.payments.push({ id: pid, from: f, to, amt: c / 100, cur: V, at: Date.now(), fund: false, pending, ref: '', proof: '', by: T.me, for: '' }); });
                            if (pending) void ping(sb, store ? () => store.flushNow() : undefined, { event: 'payment-pending', tripId: T.id, itemId: pid });
                            toast(pending ? `Waiting for ${to} to confirm.` : `Recorded: ${f} paid ${to}.`);
                          }}>✓ Mark paid</button>
                          {to === me && f !== me && T.accounts.some(a => a.memberName === f) && <RemindButton T={T} member={f} />}
                        </div>}
                      </div>
                    ))}
                  </div>
                );
              })}
          </div>
        ) : <p className="empty">{T.expenses.length ? 'Everyone is settled. Nothing to pay.' : 'Add expenses to see who owes whom.'}</p>}
      </section>
      <section className="card">
        <div className="between"><h2>Payments made</h2><button type="button" className="btn soft sm" onClick={onRecord}>Record payment</button></div>
        <div className="list">
          {T.payments.some(p => !p.pending) ? [...T.payments].filter(p => !p.pending).reverse().map(p => (
            <div className="item" key={p.id}>
              <span className="lead" />
              <span className="t">{p.from} → {p.fund ? 'common fund' : p.to}{p.fund && <span className="tag soft">fund</span>}{p.ref && <span className="tag soft">ref {p.ref}</span>}</span>
              <span className="s">{p.at ? new Date(p.at).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' }) + ' · ' : ''}
                {canEditPayment(T, p, user?.id) && <button type="button" className="link" style={{ fontSize: 'var(--fs-s)' }} onClick={() => update(x => { x.payments = x.payments.filter(y => y.id !== p.id); })}>Undo</button>}</span>
              <span className="v">{money(T, p.amt, p.cur)}<small>{alt(T, p.amt, p.cur)}</small></span>
            </div>
          )) : <p className="empty">No payments recorded yet. Tap “Mark paid” when someone pays.</p>}
        </div>
      </section>
    </>
  );
}

/* ---------- Mine ---------- */
function Mine({ T, me, update }: { T: Trip; me: string; update: (fn: (t: Trip) => void) => void }) {
  const V = T.view;
  const [renaming, setRenaming] = useState('');
  const s = me ? myStats(T, me) : null;
  return (
    <>
      <section className="card">
        <div className="between">
          <h2>My spending</h2>
          <select aria-label="I am" value={me} style={{ width: 'auto' }} onChange={e => { const v = e.target.value; update(t => { t.me = v; }); }}>
            {T.members.map(m => <option key={m}>{m}</option>)}
          </select>
        </div>
        {me && <button type="button" className="link" style={{ alignSelf: 'flex-start', fontSize: 'var(--fs-s)' }} onClick={() => setRenaming(me)}>Change my name</button>}
        {s && (
          <div className="stats" style={{ gridTemplateColumns: 'repeat(2,1fr)' }}>
            {([['Total', s.own + s.grp, 'hl'], ['Today', s.td, ''], ['Personal', s.own, ''], ['Share of splits', s.grp, '']] as const).map(([k, v, cls]) => (
              <div className={`stat ${cls}`} key={k}><span className="k">{k}</span><span className="v sm">{money(T, v / 100, V)}</span><small>{alt(T, v / 100, V)}</small></div>
            ))}
          </div>
        )}
      </section>
      {renaming && <RenameSheet T={T} name={renaming} update={update} onClose={() => setRenaming('')} />}
      {s && s.rows.length > 0 && (
        <section className="card" style={{ paddingBlock: 4 }}>
          <div className="list">
            {s.rows.map(({ e, mine, solo }) => {
              const c = categoryOf(e.category);
              return (
                <div className="item" key={e.id}>
                  <span className="lead"><CatIcon id={c.id} color={c.color} /></span>
                  <span className="t">{e.desc}{solo && <span className="tag self">personal</span>}</span>
                  <span className="s">{[e.at ? new Date(e.at).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' }) : '', solo ? '' : e.mode && e.mode !== 'equal' ? `your part of ${money(T, e.amt, e.cur)}` : `share of ${money(T, e.amt, e.cur)} ÷ ${e.split.length}`].filter(Boolean).join(' · ')}</span>
                  <span className="v">{money(T, mine / 100, V)}<small>{alt(T, mine / 100, V)}</small></span>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}

/* ---------- Add / edit expense ---------- */
function ExpenseSheet({ T, editId, update, onClose, toast }: { T: Trip; editId: string | null; update: (fn: (t: Trip) => void) => void; onClose: () => void; toast: (m: string) => void }) {
  const L = isLocal(T);
  const { sb, store, snap, user } = useApp();
  const x = editId ? T.expenses.find(e => e.id === editId) : undefined;
  const ro = !!x && !canEditExpense(T, x, user?.id);
  const [desc, setDesc] = useState(x?.desc ?? '');
  const [amt, setAmt] = useState(x ? String(x.amt) : '');
  const [cur, setCur] = useState(x?.cur ?? (L ? 'PHP' : T.lastCur));
  const [paid, setPaid] = useState(x?.paid ?? (T.members.includes(T.me) ? T.me : T.members[0] || ''));
  const dayList = tripDayList(T);
  const [day, setDay] = useState(() => (x?.at ? ymd(x.at) : dayList.includes(todayYmd()) || !dayList.length ? todayYmd() : dayList[0]));
  // New expenses are split with whoever is on the trip that day (Trip settings → Who's there which days).
  const [sp, setSp] = useState<SplitState>(() => ({ mode: x?.mode ?? 'equal', split: x?.split ?? presentOn(T, day), vals: x?.vals ?? {}, items: x?.items ?? [], extra: x?.extra ?? 0 }));
  const [splitTouched, setSplitTouched] = useState(!!x);
  const [many, setMany] = useState<Record<string, string> | null>(() => (x && Object.keys(x.payers).length > 1 ? Object.fromEntries(Object.entries(x.payers).map(([m, v]) => [m, String(v)])) : null));
  const split = sp.split;
  const [cat, setCat] = useState<CategoryId>(x?.category ?? 'food');
  const [catTouched, setCatTouched] = useState(!!x);
  const [err, setErr] = useState('');
  const [confirmDel, setConfirmDel] = useState(false);
  const [expId] = useState(() => x?.id ?? newId());
  const [receipt, setReceipt] = useState(x?.receipt ?? '');
  const [fromFund, setFromFund] = useState(!!(x?.fromFund && T.fund));
  const [inst, setInst] = useState<Installments | null>(x?.inst ?? null);
  const amtRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!x) amtRef.current?.focus(); }, [x]);
  const [scan, setScan] = useState<{ p: number } | null>(null);
  const [found, setFound] = useState<{ items: { name: string; amt: number }[]; service: number } | null>(null);
  async function scanReceipt(f: File) {
    setScan({ p: 0 }); setErr(''); setFound(null);
    try {
      const { readReceipt } = await import('@/lib/ocr');
      const r = await readReceipt(f, p => setScan({ p }));
      if (r.total) { setAmt(String(r.total)); if (sp.mode === 'items') setSp(v => ({ ...v, mode: 'equal' })); }
      if (r.merchant && !desc.trim()) { setDesc(r.merchant); if (!catTouched) { const g = guessCategory(r.merchant); if (g !== 'other') setCat(g); } }
      if (r.items.length >= 2) setFound({ items: r.items, service: r.service });
      if (!r.total && !r.items.length) setErr('Couldn’t find a total on that receipt. Try a sharper, flatter photo, or type it in.');
      else toast(r.total ? `Read ${money(T, r.total, L ? 'PHP' : cur)} from the receipt. Check it before saving.` : 'Read the receipt. Check the amount.');
      if (sb && snap.media && !receipt) {
        try { setReceipt(await uploadImage(sb, mediaPath.receipt(T.id, expId), r.photo)); } catch { /* keep going without the photo */ }
      }
    } catch (e) { setErr((e as Error).message?.startsWith('Connect') ? (e as Error).message : 'Couldn’t read that receipt. Try again with good light, or type it in.'); }
    setScan(null);
  }

  const a = sp.mode === 'items' ? itemsTotal(sp) : parseFloat(amt);

  function save(e: React.FormEvent) {
    e.preventDefault();
    const amount = Math.round(a * 100) / 100;
    if (!T.members.length) return setErr('Add people first (trip settings).');
    if (!(amount > 0)) return setErr('Enter an amount greater than 0.');
    if (!split.length) return setErr('Pick at least one person to split with.');
    const c = L ? 'PHP' : cur;
    const prob = splitProblem(sp, amount, c, T);
    if (prob) return setErr(prob);
    const d = desc.trim() || categoryOf(cat).label;
    const ordered = T.members.filter(m => split.includes(m));
    const how = {
      mode: sp.mode,
      vals: sp.mode === 'exact' || sp.mode === 'percent' || sp.mode === 'shares' ? Object.fromEntries(ordered.map(m => [m, sp.vals[m] || 0])) : {},
      items: sp.mode === 'items' ? sp.items.filter(i => i.amt > 0).map(i => ({ ...i, who: i.who.filter(m => ordered.includes(m)) })) : [],
      extra: sp.mode === 'items' ? sp.extra : 0,
    };
    // Several payers: their amounts must add up to the bill.
    let payers: Record<string, number> = {};
    let main = paid;
    if (many && !fromFund) {
      const got = Object.entries(many).map(([m, v]) => [m, Math.round((parseFloat(v) || 0) * 100) / 100] as const).filter(([m, v]) => v > 0 && T.members.includes(m));
      const sum = Math.round(got.reduce((t, [, v]) => t + v, 0) * 100) / 100;
      if (!got.length) return setErr('Enter how much each person paid.');
      if (Math.abs(sum - amount) > 0.01) return setErr(`What people paid adds up to ${money(T, sum, c)}, but the bill is ${money(T, amount, c)}.`);
      main = [...got].sort((p, q) => q[1] - p[1])[0][0];
      if (got.length > 1) payers = Object.fromEntries(got);
    }
    const plan = fromFund || Object.keys(payers).length > 1 || !ordered.some(m => m !== main) ? null : inst;
    update(t => {
      const ff = fromFund && !!t.fund;
      const payer = ff ? t.fund!.holder : main;
      const at = day ? (x?.at && ymd(x.at) === day ? x.at : (day === todayYmd() && !x ? Date.now() : ymdToMs(day))) : x?.at ?? Date.now();
      if (x) { const y = t.expenses.find(v => v.id === x.id); if (y) Object.assign(y, { desc: d, amt: amount, cur: c, paid: payer, split: ordered, category: cat, receipt, at, fromFund: ff, inst: plan, payers: ff ? {} : payers, ...how }); }
      else t.expenses.push({ id: expId, desc: d, amt: amount, cur: c, paid: payer, split: ordered, at, category: cat, receipt, fromFund: ff, by: T.me, inst: plan, payers: ff ? {} : payers, ...how });
      t.lastCur = c;
    });
    if (!x && T.accounts.length > 1) void ping(sb, store ? () => store.flushNow() : undefined, { event: 'expense', tripId: T.id, itemId: expId });
    toast(x ? 'Expense updated.' : 'Expense added.');
    onClose();
  }

  return (
    <Sheet title={x ? 'Edit expense' : 'Add expense'} onClose={onClose}>
      <form className="stack" onSubmit={save}>
        {ro && <p className="note">Added by <b>{x?.by}</b>. Only {x?.by}{x?.paid && x.paid !== x.by ? `, ${x.paid}` : ''} or the trip owner can change it. You can still comment.</p>}
        <fieldset className="plain" disabled={ro}>
        {!ro && (
        <label className={`scanbtn${scan ? ' busy' : ''}`}>
          <input type="file" accept="image/*" capture="environment" disabled={!!scan} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void scanReceipt(f); }} />
          {scan ? <><span className="scan-bar"><i style={{ width: `${Math.round(scan.p * 100)}%` }} /></span><span>Reading receipt… {Math.round(scan.p * 100)}%</span></> : <>📷 <b>Scan receipt</b><small>fills in the amount for you</small></>}
        </label>
        )}
        {found && (
          <div className="found">
            <span>Found <b>{found.items.length} items</b>{found.service ? ' and a service charge' : ''}. Split by who had what?</span>
            <div className="row" style={{ gap: 6 }}>
              <button type="button" className="btn sm" onClick={() => { setSp(v => ({ ...v, mode: 'items', items: found.items.map(i => ({ id: newId(), name: i.name, amt: i.amt, who: [] })), extra: found.service })); setFound(null); }}>Split by item</button>
              <button type="button" className="btn ghost sm" onClick={() => setFound(null)}>No, keep it simple</button>
            </div>
          </div>
        )}
        <div className="amtrow big">
          {!L && (
            <div className="seg inline" role="radiogroup" aria-label="Currency">
              {[...tripCurs(T).filter(c => c !== 'PHP'), 'PHP'].map(c => (
                <label key={c}><input type="radio" name="eCur" value={c} checked={cur === c} onChange={() => setCur(c)} />{c === 'PHP' ? '₱' : symOf(T, c).trim()}</label>
              ))}
            </div>
          )}
          {sp.mode === 'items'
            ? <input type="text" readOnly aria-label="Amount (total of the items)" value={a ? a.toFixed(2) : ''} placeholder="from items" />
            : <input ref={amtRef} type="number" min="0" step="0.01" inputMode="decimal" placeholder="0" aria-label="Amount" value={amt} onChange={e => setAmt(e.target.value)} />}
        </div>
        {!L && a > 0 && <p className="hint" style={{ marginTop: -6 }}>{alt(T, a, cur)}</p>}
        <div className="field">
          <label className="label" htmlFor="eDesc">What for</label>
          <input type="text" id="eDesc" placeholder="e.g. Dinner, tickets, Grab" value={desc}
            onChange={e => { setDesc(e.target.value); if (!catTouched) { const g = guessCategory(e.target.value); if (g !== 'other') setCat(g); } }} />
        </div>
        <div className="field">
          <span className="label">Category</span>
          <div className="catgrid" role="radiogroup" aria-label="Category">
            {CATEGORIES.map(c => (
              <button key={c.id} type="button" role="radio" aria-checked={cat === c.id} onClick={() => { setCat(c.id); setCatTouched(true); }}>
                <CatIcon id={c.id} color={c.color} /><span>{c.label}</span></button>
            ))}
          </div>
        </div>
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div className="field" style={{ flex: '1 1 55%' }}>
            <label className="label" htmlFor="ePaid">Paid by</label>
            <select id="ePaid" value={fromFund ? '__fund__' : many ? '__many__' : paid} onChange={e => {
              const v = e.target.value;
              if (v === '__fund__') { setFromFund(true); setMany(null); }
              else if (v === '__many__') { setFromFund(false); setMany(m => m ?? { [paid]: a > 0 ? String(a) : '' }); }
              else { setFromFund(false); setMany(null); setPaid(v); }
            }}>
              {T.fund && <option value="__fund__">Common fund</option>}
              {T.members.map(m => <option key={m}>{m}</option>)}
              {T.members.length > 1 && <option value="__many__">Several people…</option>}
            </select>
          </div>
          <div className="field" style={{ flex: '1 1 45%' }}>
            <label className="label" htmlFor="eDay">{dayList.length > 1 ? 'Other date' : 'Date'}</label>
            <input id="eDay" type="date" value={day} onChange={e => { const d = e.target.value; setDay(d); if (!splitTouched && d) setSp(v => ({ ...v, split: presentOn(T, d) })); }} />
          </div>
        </div>
        {dayList.length > 1 && dayList.length <= 31 && (
          <div className="daystrip" role="radiogroup" aria-label="Day of the trip">
            {dayList.map(d => (
              <button key={d} type="button" role="radio" aria-checked={day === d} aria-pressed={day === d} className={d === todayYmd() ? 'today' : ''}
                onClick={() => { setDay(d); if (!splitTouched) setSp(v => ({ ...v, split: presentOn(T, d) })); }}>
                <small>{new Date(d + 'T12:00:00').toLocaleDateString('en-PH', { weekday: 'short' }).toUpperCase()}</small><b>{+d.slice(8)}</b>
              </button>
            ))}
          </div>
        )}
        {fromFund && T.fund && <p className="hint" style={{ marginTop: -6 }}>Paid from the common fund that {T.fund.holder} holds.</p>}
        {many && !fromFund && <ManyPayers T={T} value={many} onChange={setMany} amt={a > 0 ? a : 0} cur={L ? 'PHP' : cur} />}
        <AwayNote T={T} day={day} split={split} />
        <SplitEditor T={T} s={sp} set={v => { setSp(v); setErr(''); if (v.split !== sp.split) setSplitTouched(true); }} amt={a > 0 ? a : 0} cur={L ? 'PHP' : cur} payer={fromFund && T.fund ? T.fund.holder : paid} />
        {!fromFund && !many && <InstallmentFields T={T} value={inst} onChange={setInst} amt={a > 0 ? a : 0} cur={L ? 'PHP' : cur} payer={paid}
          draft={{ id: expId, desc, amt: a > 0 ? a : 0, cur: L ? 'PHP' : cur, paid, split: T.members.filter(m => split.includes(m)), at: null, category: cat, receipt: '', fromFund: false, by: '', inst, payers: {}, mode: sp.mode, vals: sp.vals, items: sp.items, extra: sp.extra }} />}
        <ReceiptField T={T} expenseId={expId} value={receipt} onChange={setReceipt} />
        <p className="err" role="alert">{err}</p>
        {!ro && <button className="btn mango block" type="submit">{x ? 'Save changes' : 'Add expense'}</button>}
        </fieldset>
        {x && <Comments T={T} expId={x.id} update={update} />}
        {x && !ro && (confirmDel ? (
          <div className="foot"><span className="small">Delete this expense?</span>
            <button type="button" className="btn danger sm" onClick={() => { update(t => { t.expenses = t.expenses.filter(e => e.id !== x.id); }); toast('Expense deleted.'); onClose(); }}>Delete</button>
            <button type="button" className="btn ghost sm" onClick={() => setConfirmDel(false)}>Cancel</button></div>
        ) : <button type="button" className="link" style={{ color: 'var(--owe)', alignSelf: 'center' }} onClick={() => setConfirmDel(true)}>Delete expense</button>)}
      </form>
    </Sheet>
  );
}

/* ---------- Record payment ---------- */
function PaymentSheet({ T, update, onClose }: { T: Trip; update: (fn: (t: Trip) => void) => void; onClose: () => void }) {
  const { sb, store } = useApp();
  const [from, setFrom] = useState(T.members[0] || '');
  const [to, setTo] = useState(T.members[1] || '');
  const [amt, setAmt] = useState('');
  const [cur, setCur] = useState(T.view);
  const [err, setErr] = useState('');
  function save(e: React.FormEvent) {
    e.preventDefault();
    const a = Math.round(parseFloat(amt) * 100) / 100;
    if (from === to) return setErr('Pick two different people.');
    if (!(a > 0)) return setErr('Enter an amount greater than 0.');
    const pid = newId(), pending = needsConfirm(T, to);
    update(t => { t.payments.push({ id: pid, from, to, amt: a, cur: isLocal(T) ? 'PHP' : cur, at: Date.now(), fund: false, pending, ref: '', proof: '', by: T.me, for: '' }); });
    if (pending) void ping(sb, store ? () => store.flushNow() : undefined, { event: 'payment-pending', tripId: T.id, itemId: pid });
    onClose();
  }
  return (
    <Sheet title="Record a payment" onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <p className="hint">For partial payments or payments in another currency. Full payments: use “Mark paid”.</p>
        <div className="row">
          <div className="field"><label className="label" htmlFor="pFrom">From</label><select id="pFrom" value={from} onChange={e => setFrom(e.target.value)}>{T.members.map(m => <option key={m}>{m}</option>)}</select></div>
          <div className="field"><label className="label" htmlFor="pTo">To</label><select id="pTo" value={to} onChange={e => setTo(e.target.value)}>{T.members.map(m => <option key={m}>{m}</option>)}</select></div>
        </div>
        <div className="amtrow">
          {!isLocal(T) && <select aria-label="Currency" value={cur} onChange={e => setCur(e.target.value)}>{tripCurs(T).map(c => <option key={c} value={c}>{c === 'PHP' ? '₱' : symOf(T, c).trim()}</option>)}</select>}
          <input type="number" min="0" step="0.01" inputMode="decimal" placeholder="0" aria-label="Amount" value={amt} onChange={e => setAmt(e.target.value)} />
        </div>
        <p className="err" role="alert">{err}</p>
        <button className="btn block" type="submit">Record payment</button>
      </form>
    </Sheet>
  );
}

/* ---------- Trip settings ---------- */
function SettingsSheet({ T, update, onClose, onBudget, onFund }: { T: Trip; update: (fn: (t: Trip) => void) => void; onClose: () => void; onBudget: () => void; onFund: () => void }) {
  const { store, toast, user } = useApp();
  const router = useRouter();
  const L = isLocal(T);
  const isOwner = isOwnerOf(T, user?.id);
  const [newMember, setNewMember] = useState('');
  const [memErr, setMemErr] = useState('');
  const [provOpen, setProvOpen] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [copyFallback, setCopyFallback] = useState('');
  const [renaming, setRenaming] = useState('');

  async function copy(text: string, ok: string) {
    try { await navigator.clipboard.writeText(text); toast(ok); setCopyFallback(''); } catch { setCopyFallback(text); }
  }
  return (
    <Sheet title="Trip settings" onClose={onClose}>
      <div className="field"><label className="label" htmlFor="sName">Trip name</label>
        <input type="text" id="sName" value={T.name} onChange={e => update(t => { t.name = e.target.value; })} onBlur={e => { if (!e.target.value.trim()) update(t => { t.name = 'Untitled trip'; }); }} /></div>
      <div className="row">
        <div className="field"><label className="label" htmlFor="sStart">Start</label><input type="date" id="sStart" value={T.startDate} onChange={e => update(t => { t.startDate = e.target.value; if (!t.endDate || t.endDate < t.startDate) t.endDate = t.startDate; })} /></div>
        <div className="field"><label className="label" htmlFor="sEnd">End</label><input type="date" id="sEnd" value={T.endDate} min={T.startDate || undefined} onChange={e => update(t => { t.endDate = e.target.value; })} /></div>
      </div>

      {L ? (
        <div className="field"><span className="label">Provinces visited</span>
          <div className="chips">
            {T.provinces.map(p => <span className="chip" key={p}>{provinceName(p)}<button type="button" aria-label={`Remove ${provinceName(p)}`} onClick={() => update(t => { t.provinces = t.provinces.filter(x => x !== p); })}>×</button></span>)}
            <button type="button" className="pick" onClick={() => setProvOpen(true)}>+ Add province</button>
          </div></div>
      ) : null}
      {L && <PlacesField code="PH" value={T.places} provinces={T.provinces} label="Places visited (optional)" onChange={v => update(t => { t.places = v; })} />}
      {L ? null : (<>
        <PlacesField code={T.countryCode} codes={tripCountries(T)} value={T.places} onChange={v => update(t => { t.places = v; })} />
      </>)}
      <CountriesField T={T} update={update} />

      <div className="field"><span className="label">People</span>
        <div className="chips">
          {T.members.map(m => (
            <span className="chip" key={m}><button type="button" style={{ font: 'inherit', fontSize: 'inherit', color: 'inherit', padding: 0, border: 0, background: 'none' }} aria-label={`Rename ${m}`} onClick={() => setRenaming(m)}>{m}</button>{T.accounts.some(a => a.memberName === m) && <span className="tag soft" title="Has joined with an account">joined</span>}
              {isOwner && <button type="button" aria-label={`Remove ${m}`} onClick={() => {
                if (T.fund?.holder === m) { setMemErr(`${m} holds the common fund. Pick someone else to hold it first.`); return; }
                if (T.accounts.some(a => a.memberName === m)) { setMemErr(`${m} has joined the trip with an account. Remove their account first.`); return; }
                if (T.expenses.some(x => x.paid === m || x.split.includes(m) || m in x.payers) || T.payments.some(p => p.from === m || p.to === m)) { setMemErr(`${m} is part of an expense or payment. Edit those first.`); return; }
                update(t => { t.members = t.members.filter(x => x !== m); t.flights.forEach(f => { f.who = f.who.filter(x => x !== m); }); delete t.presence[m]; });
              }}>×</button>}</span>
          ))}
        </div>
        <form className="row" style={{ alignItems: 'center' }} onSubmit={e => {
          e.preventDefault(); const n = newMember.trim(); setNewMember(''); setMemErr('');
          if (!n || T.members.some(m => m.toLowerCase() === n.toLowerCase())) return;
          update(t => { t.members.push(n); });
        }}>
          <input type="text" placeholder="Add a person" aria-label="New person's name" value={newMember} onChange={e => setNewMember(e.target.value)} />
          <button className="btn ghost" type="submit" style={{ flex: '0 0 auto' }}>Add</button>
        </form>
        <span className="hint">Tap a name to rename it.</span>
        <BuddyAdd T={T} update={update} />
        <p className="err">{memErr}</p>
      </div>
      <PresenceField T={T} update={update} />

      <CoverField T={T} update={update} />
      <div className="field"><span className="label">Budget</span>
        <div className="foot"><span>{T.budget ? money(T, T.budget, T.budgetCur) : 'No budget'}</span>
          <button type="button" className="btn soft sm" onClick={onBudget}>{T.budget ? 'Change' : 'Set budget'}</button></div></div>
      <div className="field"><span className="label">Common fund</span>
        <div className="foot"><span>{T.fund ? `Held by ${T.fund.holder}` : 'Not used'}</span>
          <button type="button" className="btn soft sm" onClick={onFund}>{T.fund ? 'Change' : 'Start a fund'}</button></div>
        {!T.fund && <span className="hint">Everyone chips in to one pool and shared costs are paid from it.</span>}</div>
      <div className="field"><span className="label">Report</span>
        <div className="foot"><span>PDF or spreadsheet of the whole trip</span>
          <Link className="btn soft sm" href={`/report?id=${encodeURIComponent(T.id)}`}>Export</Link></div></div>

      <ShareSection T={T} />

      <div className="field"><span className="label">Copy</span>
        <div className="foot">
          <button className="btn ghost sm" type="button" onClick={() => copy(summaryText(T), 'Summary copied. Paste it in your group chat.')}>Copy summary</button>
          <button className="btn ghost sm" type="button" onClick={() => copy(backupText(T), 'Backup data copied.')}>Copy backup data</button>
        </div>
        {copyFallback && <textarea rows={5} readOnly value={copyFallback} onFocus={e => e.target.select()} aria-label="Text to copy" />}
      </div>

      {confirmDel ? (
        <div className="alert bad"><span>{isOwner
            ? <><b>Delete “{T.name}”?</b>All its expenses and payments are removed{T.accounts.length > 1 ? ' for everyone on the trip' : ''}. This can&apos;t be undone.</>
            : <><b>Leave “{T.name}”?</b>It disappears from your trips. Others keep it, and you can rejoin with an invite link.</>}
          <span className="foot" style={{ marginTop: 8 }}>
            <button className="btn danger sm" type="button" onClick={() => { store?.remove(T.id); toast(isOwner ? 'Trip deleted.' : 'You left the trip.'); router.replace('/'); }}>{isOwner ? 'Delete trip' : 'Leave trip'}</button>
            <button className="btn ghost sm" type="button" onClick={() => setConfirmDel(false)}>Cancel</button></span></span></div>
      ) : <button className="link" type="button" style={{ color: 'var(--owe)', alignSelf: 'flex-start' }} onClick={() => setConfirmDel(true)}>{isOwner ? 'Delete this trip' : 'Leave this trip'}</button>}

      {renaming && <RenameSheet T={T} name={renaming} update={update} onClose={() => setRenaming('')} />}
      {provOpen && <ProvincePicker value={T.provinces} onClose={() => setProvOpen(false)} onToggle={p => update(t => { t.provinces = t.provinces.includes(p) ? t.provinces.filter(x => x !== p) : [...t.provinces, p]; })} />}
    </Sheet>
  );
}

/* ---------- Sharing: invite link and who has joined ---------- */
function ShareSection({ T }: { T: Trip }) {
  const { store, snap, toast, user } = useApp();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const isOwner = isOwnerOf(T, user?.id);
  const live = inviteLive(T);
  const link = live ? `${typeof location !== 'undefined' ? location.origin : ''}/join?code=${T.inviteCode}` : '';
  const until = T.inviteExpires ? new Date(T.inviteExpires).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' }) : '';
  if (!snap.sharing) return (
    <div className="field"><span className="label">Share with your group</span>
      <p className="note">To share trips, run <code>supabase/migrations/0003_shared_trips.sql</code> in Supabase once.</p></div>
  );
  const act = async (fn: () => Promise<unknown>) => { setBusy(true); setErr(''); try { await fn(); } catch (e) { setErr((e as Error).message); } setBusy(false); };
  return (
    <div className="field">
      <span className="label">Share with your group</span>
      <p className="hint">Send the invite link. Each person signs in, picks their name, and can see and add expenses.</p>
      {link ? (
        <>
          <div className="select-btn" style={{ cursor: 'text' }}><span className="num small" style={{ overflowWrap: 'anywhere', userSelect: 'all' }}>{link}</span></div>
          <div className="foot">
            <button className="btn sm" type="button" onClick={async () => {
              const text = `Join our trip “${T.name}” on Trip Ledger: ${link}`;
              if (navigator.share) { try { await navigator.share({ title: T.name, text, url: link }); return; } catch { /* cancelled */ } }
              try { await navigator.clipboard.writeText(link); toast('Invite link copied.'); } catch { setErr('Copy the link above.'); }
            }}>Share link</button>
            <button className="btn ghost sm" type="button" onClick={async () => { try { await navigator.clipboard.writeText(link); toast('Invite link copied.'); } catch { setErr('Copy the link above.'); } }}>Copy</button>
            {isOwner && <button className="btn ghost sm" type="button" disabled={busy} onClick={() => act(() => store!.stopInvite(T.id))}>Turn off link</button>}
          </div>
          {until && <p className="hint">The link works until {until}.{isOwner ? ' Make a new one any time.' : ''}</p>}
        </>
      ) : (
        isOwner ? (
          <>
            {T.inviteCode && <p className="hint">The last invite link has expired.</p>}
            <button className="btn soft" type="button" disabled={busy} onClick={() => act(() => store!.createInvite(T.id))}>{busy ? 'Creating…' : T.inviteCode ? 'Make a new invite link' : 'Create invite link'}</button>
          </>
        ) : <p className="hint">{T.inviteCode ? 'The invite link has expired. Ask the trip owner for a new one.' : 'Ask the trip owner to turn on the invite link.'}</p>
      )}
      {T.accounts.length > 0 && (
        <div className="list">
          {T.accounts.map(a => (
            <div className="item" key={a.userId}>
              <span className="lead" />
              <span className="t">{a.memberName || 'Not picked yet'}{a.userId === user?.id && <span className="tag soft">you</span>}{a.role === 'owner' && <span className="tag">owner</span>}</span>
              <span className="s">{a.displayName || 'Signed-in account'}</span>
              <span className="v" style={{ fontFamily: 'var(--f-body)', fontWeight: 500 }}>
                {isOwner && a.userId !== user?.id && <button type="button" className="link" style={{ fontSize: 'var(--fs-s)', color: 'var(--owe)' }} disabled={busy}
                  onClick={() => act(() => store!.removeAccount(T.id, a.userId))}>Remove</button>}
              </span>
            </div>
          ))}
        </div>
      )}
      <p className="err" role="alert">{err}</p>
    </div>
  );
}

/* ---------- Rename a person (updates every expense and payment) ---------- */
function RenameSheet({ T, name, update, onClose }: { T: Trip; name: string; update: (fn: (t: Trip) => void, opts?: SaveOpts) => void; onClose: () => void }) {
  const { user, toast } = useApp();
  const [v, setV] = useState(name);
  const [err, setErr] = useState('');
  const linked = T.accounts.find(a => a.memberName === name);
  // Someone else's account is linked to this name: only they can rename it.
  const blocked = !!linked && linked.userId !== user?.id;
  function save(e: React.FormEvent) {
    e.preventDefault();
    const nu = v.trim();
    if (!nu) return setErr('Enter a name.');
    if (nu === name) return onClose();
    if (T.members.some(m => m !== name && m.toLowerCase() === nu.toLowerCase())) return setErr(`There's already someone called ${nu} on this trip.`);
    const r = (x: string) => (x === name ? nu : x);
    update(t => {
      t.members = t.members.map(r);
      t.expenses.forEach(x => {
        x.paid = r(x.paid); x.split = x.split.map(r); x.payers = Object.fromEntries(Object.entries(x.payers).map(([k, v]) => [r(k), v]));
        x.vals = Object.fromEntries(Object.entries(x.vals).map(([k, v]) => [r(k), v]));
        x.items.forEach(i => { i.who = i.who.map(r); });
      });
      t.payments.forEach(p => { p.from = r(p.from); p.to = r(p.to); });
      // "Added by" follows the rename too, so people keep the right to edit what they added.
      t.expenses.forEach(x => { x.by = r(x.by); }); t.payments.forEach(x => { x.by = r(x.by); });
      t.comments.forEach(x => { x.by = r(x.by); }); t.log.forEach(x => { x.by = r(x.by); });
      if (t.fund) t.fund.holder = r(t.fund.holder);
      t.flights.forEach(f => { f.who = f.who.map(r); });
      if (t.presence[name]) { t.presence[nu] = t.presence[name]; delete t.presence[name]; }
      if (t.me === name) t.me = nu;
    }, { server: { fn: 'rename_member', args: { old_name: name, new_name: nu } } }); // one server call renames every item
    toast(`Renamed ${name} to ${nu}.`);
    onClose();
  }
  return (
    <Sheet title={`Rename ${name}`} onClose={onClose}>
      {blocked ? (
        <p className="note">{name} has joined this trip with their own account{linked?.displayName ? ` (${linked.displayName})` : ''}. Only they can change this name, from their phone.</p>
      ) : (
        <form className="stack" onSubmit={save}>
          <div className="field"><label className="label" htmlFor="rnName">Name</label>
            <input id="rnName" type="text" value={v} onChange={e => { setV(e.target.value); setErr(''); }} autoFocus /></div>
          <p className="hint">The new name shows on every expense and payment, for everyone on the trip.</p>
          <p className="err" role="alert">{err}</p>
          <button className="btn block" type="submit">Save name</button>
        </form>
      )}
    </Sheet>
  );
}

/** For the person who's owed: send a friendly payment reminder to someone's phone. Once every 12 hours at most. */
function RemindButton({ T, member }: { T: Trip; member: string }) {
  const { sb, store, toast } = useApp();
  const key = `tl.remind.${T.id}.${member}`;
  const last = (() => { try { return Number(localStorage.getItem(key)) || 0; } catch { return 0; } })();
  const [sent, setSent] = useState(Date.now() - last < 12 * 36e5);
  return (
    <button type="button" className="btn ghost sm" disabled={sent} onClick={() => {
      void ping(sb, store ? () => store.flushNow() : undefined, { event: 'remind', tripId: T.id, member });
      try { localStorage.setItem(key, String(Date.now())); } catch { /* ignore */ }
      setSent(true); toast(`Reminder sent to ${member}.`);
    }}>{sent ? 'Reminded' : '🔔 Remind'}</button>
  );
}
