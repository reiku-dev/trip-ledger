'use client';

// Trip screen extras: budget, before-you-go checklist, receipts, pay sheet (QR), cover photo, confetti.
import { useEffect, useRef, useState } from 'react';
import { useApp } from '@/app/providers';
import { alt, conv, dailySpending, daysLeft, defaultChecklist, grandTotal, tripDayList, isLocal, money, needsConfirm, newId, symOf, tripCurs, type PayInfo, type Trip } from '@/lib/ledger';
import { compressImage, mediaPath, removeImage, uploadImage, useSignedUrl } from '@/lib/media';
import { Sheet } from './ui';
import { Gauge } from './Charts';
import { CatIcon } from './ui';
import { CATEGORIES } from '@/lib/categories';
import { CITY_SUGGESTIONS, PH_SPOTS } from '@/lib/cities';

type Update = (fn: (t: Trip) => void) => void;

/* ---------- Budget ---------- */
export function BudgetCard({ T, onEdit }: { T: Trip; onEdit: () => void }) {
  if (!T.budget) return (
    <button type="button" className="card flat" style={{ font: 'inherit', textAlign: 'left', cursor: 'pointer', color: 'inherit' }} onClick={onEdit}>
      <span className="between"><b>Set a trip budget</b><span className="link" style={{ textDecoration: 'none' }}>+ Add</span></span>
      <span className="hint">Track spending against a limit and see how much you can still spend per day.</span>
    </button>
  );
  const spent = conv(T, grandTotal(T), T.view, T.budgetCur);
  const left = T.budget - spent;
  const pct = (spent / T.budget) * 100;
  const d = daysLeft(T);
  const over = left < 0;
  const { avg, todayTotal } = dailySpending(T);
  const avgB = conv(T, avg / 100, T.view, T.budgetCur), todayB = conv(T, todayTotal / 100, T.view, T.budgetCur);
  const perDay = d > 0 && !over ? left / d : 0;
  const days = tripDayList(T).length;
  // Will the daily average so far run past the budget by the end?
  const projected = days && avgB ? avgB * days : 0;
  return (
    <section className="card">
      <div className="between"><h2>Budget</h2><button type="button" className="btn soft sm" onClick={onEdit}>Edit</button></div>
      <Gauge pct={pct} center={money(T, spent, T.budgetCur)} sub={`of ${money(T, T.budget, T.budgetCur)} · ${Math.round(pct)}%`}
        label={`${money(T, spent, T.budgetCur)} spent of ${money(T, T.budget, T.budgetCur)}, ${Math.round(pct)} percent`} />
      {over ? <p className="alert bad" role="status"><span><b>Over budget by {money(T, -left, T.budgetCur)}</b></span></p>
        : pct >= 80 ? <p className="alert warn" role="status"><span><b>{Math.round(pct)}% of the budget is used.</b> {money(T, left, T.budgetCur)} left{d > 0 ? ` for ${d} day${d === 1 ? '' : 's'}` : ''}.</span></p>
        : projected > T.budget * 1.02 && d > 0 ? <p className="alert warn" role="status"><span>At this pace the trip will cost about <b>{money(T, projected, T.budgetCur)}</b>, over the budget.</span></p> : null}
      <div className="kpis">
        <div><b className={`num ${over ? 'neg' : 'pos'}`}>{money(T, Math.abs(left), T.budgetCur)}</b><small>{over ? 'over' : 'left'}</small></div>
        <div><b className="num">{avgB ? money(T, avgB, T.budgetCur) : '—'}</b><small>daily average</small></div>
        <div><b className="num">{perDay ? money(T, perDay, T.budgetCur) : d > 0 ? '—' : money(T, todayB, T.budgetCur)}</b><small>{perDay ? `per day for ${d} day${d === 1 ? '' : 's'}` : d > 0 ? 'per day left' : 'today'}</small></div>
      </div>
      {Object.keys(T.catBudgets).length > 0 && (
        <div className="catbars">
          {CATEGORIES.filter(c => T.catBudgets[c.id]).map(c => {
            const lim = T.catBudgets[c.id]!;
            const used = conv(T, T.expenses.filter(e => e.category === c.id).reduce((s, e) => s + conv(T, e.amt, e.cur, T.view), 0), T.view, T.budgetCur);
            const p = (used / lim) * 100;
            return (
              <div key={c.id} className="catbar-row">
                <CatIcon id={c.id} color={c.color} />
                <div><span className="between"><b>{c.label}</b><span className={`num ${p > 100 ? 'neg' : ''}`}>{money(T, used, T.budgetCur).replace(/\.\d\d$/, '')} / {money(T, lim, T.budgetCur).replace(/\.\d\d$/, '')}</span></span>
                  <span className="progress" role="img" aria-label={`${c.label}: ${Math.round(p)}% of its budget`}><span style={{ width: `${Math.min(100, p)}%`, background: p > 100 ? 'var(--owe)' : p >= 80 ? 'var(--warn)' : c.color }} /></span></div>
              </div>
            );
          })}
        </div>
      )}
      {!isLocal(T) && <p className="hint">{alt(T, T.budget, T.budgetCur)} budget.</p>}
    </section>
  );
}

export function BudgetSheet({ T, update, onClose }: { T: Trip; update: Update; onClose: () => void }) {
  const [amt, setAmt] = useState(T.budget ? String(T.budget) : '');
  const [cur, setCur] = useState(T.budgetCur);
  const [cats, setCats] = useState<Record<string, string>>(() => Object.fromEntries(CATEGORIES.map(c => [c.id, T.catBudgets[c.id] ? String(T.catBudgets[c.id]) : ''])));
  const sumCats = Object.values(cats).reduce((s, v) => s + (parseFloat(v) || 0), 0);
  function save() {
    const v = parseFloat(amt);
    const cb = Object.fromEntries(Object.entries(cats).map(([k, x]) => [k, Math.round((parseFloat(x) || 0) * 100) / 100]).filter(([, x]) => (x as number) > 0));
    update(t => { t.budget = v > 0 ? v : sumCats > 0 ? sumCats : 0; t.budgetCur = cur; t.catBudgets = cb; });
    onClose();
  }
  return (
    <Sheet title="Trip budget" onClose={onClose}>
      <p className="hint">The whole group&apos;s total for this trip. Each person&apos;s share shows under Mine.</p>
      <div className="amtrow">
        {!isLocal(T) && (
          <div className="seg inline" role="radiogroup" aria-label="Budget currency">
            {tripCurs(T).map(c => <label key={c}><input type="radio" name="bCur" checked={cur === c} onChange={() => setCur(c)} />{c === 'PHP' ? '₱' : symOf(T, c).trim()}</label>)}
          </div>
        )}
        <input type="number" min="0" inputMode="decimal" placeholder={sumCats ? String(sumCats) : '0'} aria-label="Budget amount" value={amt} onChange={e => setAmt(e.target.value)} autoFocus />
      </div>
      <details className="field" open={Object.keys(T.catBudgets).length > 0}>
        <summary className="label" style={{ cursor: 'pointer' }}>Per category (optional)</summary>
        <div className="stack" style={{ gap: 8, marginTop: 8 }}>
          {CATEGORIES.map(c => (
            <label key={c.id} className="catbud">
              <CatIcon id={c.id} color={c.color} /><span>{c.label}</span>
              <input type="number" min="0" inputMode="decimal" placeholder="No limit" aria-label={`${c.label} budget`} value={cats[c.id]} onChange={e => setCats(x => ({ ...x, [c.id]: e.target.value }))} />
            </label>
          ))}
          {sumCats > 0 && <p className="hint">Categories add up to {money(T, sumCats, cur)}{parseFloat(amt) > 0 && Math.abs(sumCats - parseFloat(amt)) > 0.5 ? `; the total budget is ${money(T, parseFloat(amt), cur)}` : ''}.</p>}
        </div>
      </details>
      <button className="btn block" type="button" onClick={save}>Save budget</button>
      {T.budget > 0 && <button className="link" type="button" style={{ alignSelf: 'center', color: 'var(--owe)' }} onClick={() => { update(t => { t.budget = 0; t.catBudgets = {}; }); onClose(); }}>Remove budget</button>}
    </Sheet>
  );
}

/* ---------- Before-you-go checklist ---------- */
export function ChecklistCard({ T, update }: { T: Trip; update: Update }) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const items = T.checklist;
  const done = items.filter(i => i.done).length;
  if (!items.length) return (
    <section className="card flat">
      <div className="between"><b>Before you go</b>
        <button type="button" className="btn soft sm" onClick={() => update(t => { t.checklist = defaultChecklist(t); })}>Add checklist</button></div>
      <span className="hint">{T.countryCode && T.countryCode !== 'PH' ? 'Passport, visa, eTravel, travel tax and packing, shared with your group.' : 'IDs, bookings and packing, shared with your group.'}</span>
    </section>
  );
  const shown = open ? items : items.filter(i => !i.done).slice(0, 4);
  return (
    <section className="card">
      <div className="between">
        <h2>Before you go</h2>
        <span className="hint num">{done}/{items.length} done</span>
      </div>
      <div className="progress"><span style={{ width: `${(done / items.length) * 100}%`, background: 'var(--mango)' }} /></div>
      <div className="list">
        {shown.map(i => (
          <label key={i.id} className="item" style={{ gridTemplateColumns: 'auto 1fr auto', cursor: 'pointer' }}>
            <input type="checkbox" checked={i.done} style={{ width: 20, height: 20, accentColor: 'var(--pine)' }}
              onChange={() => update(t => { const x = t.checklist.find(c => c.id === i.id); if (x) x.done = !x.done; })} />
            <span className="t" style={{ fontWeight: 500, textDecoration: i.done ? 'line-through' : 'none', color: i.done ? 'var(--muted)' : undefined }}>{i.text}</span>
            {open ? <button type="button" className="icon-btn" style={{ width: 30, height: 30 }} aria-label={`Remove ${i.text}`} onClick={e => { e.preventDefault(); update(t => { t.checklist = t.checklist.filter(c => c.id !== i.id); }); }}>×</button> : <span />}
          </label>
        ))}
        {!open && !shown.length && <p className="empty">All done. Have a great trip!</p>}
      </div>
      {open && (
        <form className="row" style={{ alignItems: 'center' }} onSubmit={e => { e.preventDefault(); const v = text.trim(); if (!v) return; update(t => { t.checklist.push({ id: newId(), text: v, done: false }); }); setText(''); }}>
          <input type="text" placeholder="Add an item" aria-label="New checklist item" value={text} onChange={e => setText(e.target.value)} />
          <button className="btn ghost" type="submit" style={{ flex: '0 0 auto' }}>Add</button>
        </form>
      )}
      <button type="button" className="link" style={{ alignSelf: 'flex-start' }} onClick={() => setOpen(o => !o)}>{open ? 'Done editing' : `Show all ${items.length} and edit`}</button>
    </section>
  );
}

/* ---------- Photo picker (receipts, cover) ---------- */
export function PhotoPicker({ label, onFile, busy, capture }: { label: string; onFile: (f: File) => void; busy?: boolean; capture?: boolean }) {
  return (
    <label className={`btn ghost sm ${busy ? 'is-busy' : ''}`} style={{ position: 'relative', overflow: 'hidden' }}>
      {busy ? 'Uploading…' : label}
      <input type="file" accept="image/*" {...(capture ? { capture: 'environment' } : {})} disabled={busy}
        style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }}
        onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
    </label>
  );
}

export function ReceiptField({ T, expenseId, value, onChange }: { T: Trip; expenseId: string; value: string; onChange: (path: string) => void }) {
  const { sb, snap } = useApp();
  const url = useSignedUrl(sb, value);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [view, setView] = useState(false);
  if (!snap.media) return null;
  async function pick(f: File) {
    if (!sb) return;
    setBusy(true); setErr('');
    try {
      const blob = await compressImage(f, { maxW: 1400, maxH: 1400, quality: 0.8 });
      const path = await uploadImage(sb, mediaPath.receipt(T.id, expenseId), blob);
      onChange(path);
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }
  return (
    <div className="field">
      <span className="label">Receipt</span>
      <div className="foot">
        {value && (url
          ? <button type="button" className="thumb" onClick={() => setView(true)} aria-label="View receipt"><img src={url} alt="Receipt" /></button>
          : <span className="thumb" />)}
        <PhotoPicker label={value ? 'Replace' : 'Add photo'} onFile={pick} busy={busy} capture />
        {value && <button type="button" className="link" style={{ color: 'var(--owe)' }} onClick={() => onChange('')}>Remove</button>}
      </div>
      <p className="err" role="alert">{err}</p>
      {view && url && <PhotoViewer url={url} onClose={() => setView(false)} />}
    </div>
  );
}

export function PhotoViewer({ url, onClose }: { url: string; onClose: () => void }) {
  return (
    <div className="viewer" role="dialog" aria-label="Photo" onClick={onClose}>
      <img src={url} alt="" />
      <button type="button" className="icon-btn" aria-label="Close" style={{ position: 'absolute', top: 'calc(10px + env(safe-area-inset-top, 0px))', right: 10, color: '#fff' }}>✕</button>
    </div>
  );
}

/* ---------- Cover photo ---------- */
export function useCoverUrl(T: Trip) {
  const { sb } = useApp();
  return useSignedUrl(sb, T.cover);
}

export function CoverField({ T, update }: { T: Trip; update: Update }) {
  const { sb, snap } = useApp();
  const url = useCoverUrl(T);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (!snap.media) return null;
  async function pick(f: File) {
    if (!sb) return;
    setBusy(true); setErr('');
    try {
      const blob = await compressImage(f, { maxW: 1600, maxH: 900, crop: true, quality: 0.82 });
      const old = T.cover;
      const path = await uploadImage(sb, mediaPath.cover(T.id), blob);
      update(t => { t.cover = path; });
      if (old) void removeImage(sb, old);
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }
  return (
    <div className="field">
      <span className="label">Cover photo</span>
      {url && <div className="cover-preview" style={{ backgroundImage: `url("${url}")` }} />}
      <div className="foot">
        <PhotoPicker label={T.cover ? 'Change photo' : 'Add a cover photo'} onFile={pick} busy={busy} />
        {T.cover && <button type="button" className="link" style={{ color: 'var(--owe)' }} onClick={() => { const old = T.cover; update(t => { t.cover = ''; }); if (sb && old) void removeImage(sb, old); }}>Remove</button>}
      </div>
      <p className="err" role="alert">{err}</p>
    </div>
  );
}

/* ---------- Pay sheet: their QR (any bank or e-wallet) ---------- */
export function PaySheet({ T, from, to, cents, pay, cur, onPaid, onClose }: {
  T: Trip; from: string; to: string; cents: number; pay: PayInfo; cur?: string; forId?: string; onPaid: (p: { id: string; ref: string; proof: string }) => void; onClose: () => void;
}) {
  const { sb, snap, toast } = useApp();
  const qr = useSignedUrl(sb, pay.qr);
  const V = cur ?? T.view;
  const pesos = conv(T, cents / 100, V, 'PHP');
  const confirm = needsConfirm(T, to);
  const [step, setStep] = useState<'pay' | 'proof'>('pay');
  const [id] = useState(() => newId());
  const [ref, setRef] = useState('');
  const [proof, setProof] = useState('');
  const proofUrl = useSignedUrl(sb, proof);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const copy = async (text: string, what: string) => { try { await navigator.clipboard.writeText(text); toast(`${what} copied.`); } catch { toast(text); } };
  async function pick(f: File) {
    if (!sb) return;
    setBusy(true); setErr('');
    try { setProof(await uploadImage(sb, mediaPath.proof(T.id, id), await compressImage(f, { maxW: 1200, maxH: 2000, quality: 0.8 }))); }
    catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }
  if (step === 'proof') return (
    <Sheet title={confirm ? `Send to ${to} to confirm` : 'Mark as paid'} onClose={onClose}>
      <p>{from} paid <b className="num">{money(T, pesos, 'PHP')}</b> to {to}.{confirm && ` ${to} will check their account and confirm. Until then it shows as pending.`}</p>
      <div className="field"><label className="label" htmlFor="pRef">Reference no. (optional)</label>
        <input id="pRef" type="text" inputMode="numeric" placeholder="e.g. 9012 345 678901" value={ref} maxLength={40} onChange={e => setRef(e.target.value)} /></div>
      {snap.media && (
        <div className="field"><span className="label">Screenshot of the receipt (optional)</span>
          <div className="foot">
            {proof && (proofUrl ? <img className="thumb" src={proofUrl} alt="Proof of payment" /> : <span className="thumb" />)}
            <PhotoPicker label={proof ? 'Replace' : 'Add screenshot'} onFile={pick} busy={busy} />
          </div>
          <p className="err" role="alert">{err}</p></div>
      )}
      <button type="button" className="btn mango block" disabled={busy} onClick={() => { onPaid({ id, ref: ref.trim(), proof }); onClose(); }}>
        {confirm ? `Send to ${to} to confirm` : 'Mark as paid'}</button>
      <button type="button" className="btn ghost block" onClick={() => setStep('pay')}>Back</button>
    </Sheet>
  );
  return (
    <Sheet title={`Pay ${to}`} onClose={onClose}>
      <div className="paycard">
        <div className="paycard-h">{pay.provider || 'GCash'}</div>
        {pay.qr ? (qr ? <img className="qr" src={qr} alt={`${to}'s ${pay.provider || 'payment'} QR code`} /> : <div className="qr" />) : null}
        <div className="paycard-name">{pay.name || to}</div>
        {pay.number && <button type="button" className="paycard-no" onClick={() => copy(pay.number.replace(/\s+/g, ''), 'Number')}>{pay.number} <span>Copy</span></button>}
      </div>
      <div className="between">
        <span><span className="hint">{from} sends</span><br /><b className="num" style={{ fontSize: 'var(--fs-2xl)' }}>{money(T, pesos, 'PHP')}</b>
          {V !== 'PHP' && <span className="hint num"> ({money(T, cents / 100, V)})</span>}</span>
        <button type="button" className="btn ghost sm" onClick={() => copy(pesos.toFixed(2), 'Amount')}>Copy amount</button>
      </div>
      <p className="hint">{pay.qr ? 'Scan the QR with any bank or e-wallet app (GCash, Maya, BPI, BDO and others all read QR Ph codes), and send the peso amount.' : `Send the peso amount to their ${pay.provider || 'GCash'} ${/^(GCash|Maya|ShopeePay)$/.test(pay.provider) ? 'number' : 'account'}.`} After paying, tap the button below.</p>
      <button type="button" className="btn mango block" onClick={() => setStep('proof')}>I&apos;ve paid</button>
    </Sheet>
  );
}

/* ---------- Confetti ---------- */
export function Confetti({ fire }: { fire: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!fire || !ref.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const c = ref.current, ctx = c.getContext('2d')!;
    const W = (c.width = window.innerWidth * devicePixelRatio), H = (c.height = window.innerHeight * devicePixelRatio);
    const colors = ['#ff6a4d', '#0f1b2d', '#ce1126', '#0038a8', '#c8f169', '#f07a55'];
    const parts = Array.from({ length: 140 }, () => ({
      x: W / 2 + (Math.random() - 0.5) * W * 0.3, y: H * 0.35, vx: (Math.random() - 0.5) * 18 * devicePixelRatio, vy: (-Math.random() * 16 - 6) * devicePixelRatio,
      r: (Math.random() * 6 + 4) * devicePixelRatio, a: Math.random() * Math.PI, va: (Math.random() - 0.5) * 0.3, col: colors[Math.floor(Math.random() * colors.length)],
    }));
    let raf = 0; const t0 = performance.now();
    const tick = (t: number) => {
      ctx.clearRect(0, 0, W, H);
      for (const p of parts) {
        p.vy += 0.45 * devicePixelRatio; p.x += p.vx; p.y += p.vy; p.vx *= 0.99; p.a += p.va;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.col; ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); ctx.restore();
      }
      if (t - t0 < 2800) raf = requestAnimationFrame(tick); else ctx.clearRect(0, 0, W, H);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [fire]);
  return <canvas ref={ref} className="confetti" aria-hidden="true" />;
}

/* ---------- Places visited (international trips) ---------- */
export function PlacesField({ code, codes, value, onChange, label = 'Places visited', provinces }: { code: string; codes?: string[]; value: string[]; onChange: (v: string[]) => void; label?: string; provinces?: string[] }) {
  const [txt, setTxt] = useState('');
  const has = (p: string) => value.some(v => v.toLowerCase() === p.toLowerCase());
  const add = (raw: string) => {
    const parts = raw.split(',').map(s => s.trim().replace(/\s+/g, ' ')).filter(Boolean).filter(p => !has(p));
    if (parts.length) onChange([...value, ...parts].slice(0, 40));
    setTxt('');
  };
  const pool = provinces ? provinces.flatMap(p => PH_SPOTS[p] || []) : (codes ?? [code]).flatMap(c => (CITY_SUGGESTIONS[c] || []).slice(0, codes && codes.length > 1 ? 6 : 10));
  const ideas = [...new Set(pool)].filter(p => !has(p)).slice(0, 10);
  return (
    <div className="field"><span className="label">{label}</span>
      {value.length > 0 && <div className="chips">
        {value.map(p => <span className="chip" key={p}>{p}<button type="button" aria-label={`Remove ${p}`} onClick={() => onChange(value.filter(x => x !== p))}>×</button></span>)}
      </div>}
      <div className="row" style={{ alignItems: 'stretch' }}>
        <input type="text" value={txt} placeholder="Add a city or place" aria-label="Add a city or place" enterKeyHint="done" maxLength={60}
          onChange={e => setTxt(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(txt); } }} />
        <button type="button" className="btn ghost" style={{ flex: '0 0 auto' }} disabled={!txt.trim()} onClick={() => add(txt)}>Add</button>
      </div>
      {ideas.length > 0 && <div className="chips ideas" aria-label="Suggestions">
        {ideas.map(p => <button type="button" className="pick" key={p} onClick={() => add(p)}>+ {p}</button>)}
      </div>}
    </div>
  );
}
