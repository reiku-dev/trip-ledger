'use client';

import { money, newId, weighted, weightsOf, type BillItem, type SplitMode, type Trip } from '@/lib/ledger';

export interface SplitState { mode: SplitMode; split: string[]; vals: Record<string, number>; items: BillItem[]; extra: number }

const MODES: [SplitMode, string][] = [['equal', 'Equally'], ['exact', 'Amounts'], ['percent', '%'], ['shares', 'Shares'], ['items', 'By item']];
const r2 = (n: number) => Math.round(n * 100) / 100;
export const itemsTotal = (s: Pick<SplitState, 'items' | 'extra'>) => r2(s.items.reduce((a, i) => a + i.amt, 0) + s.extra);

/** What's wrong with this split, or '' if it adds up. */
export function splitProblem(s: SplitState, amt: number, cur: string, T: Trip) {
  if (!s.split.length) return 'Pick at least one person.';
  if (s.mode === 'exact') {
    const sum = r2(s.split.reduce((a, m) => a + (s.vals[m] || 0), 0));
    if (Math.abs(sum - amt) > 0.009) return `The amounts add up to ${money(T, sum, cur)}, not ${money(T, amt, cur)}.`;
  }
  if (s.mode === 'percent') {
    const sum = r2(s.split.reduce((a, m) => a + (s.vals[m] || 0), 0));
    if (Math.abs(sum - 100) > 0.01) return `The percentages add up to ${sum}%, not 100%.`;
  }
  if (s.mode === 'shares' && !s.split.some(m => (s.vals[m] || 0) > 0)) return 'Give at least one person a share.';
  if (s.mode === 'items') {
    if (!s.items.some(i => i.amt > 0)) return 'Add at least one item with a price.';
    if (s.items.some(i => i.amt > 0 && i.who.length === 0) && !s.split.length) return 'Pick who had each item.';
  }
  return '';
}

/** Each person's part, for showing under the form (expense currency). */
function preview(s: SplitState, amt: number) {
  if (!(amt > 0) || !s.split.length) return {};
  const c = weighted(Math.round(amt * 100), weightsOf({ split: s.split, mode: s.mode, vals: s.vals, items: s.items }));
  return Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v / 100]));
}

export function SplitEditor({ T, s, set, amt, cur, payer }: { T: Trip; s: SplitState; set: (s: SplitState) => void; amt: number; cur: string; payer: string }) {
  const up = (p: Partial<SplitState>) => set({ ...s, ...p });
  const toggle = (m: string) => up({ split: s.split.includes(m) ? s.split.filter(y => y !== m) : T.members.filter(y => y === m || s.split.includes(y)) });
  const pv = preview(s, s.mode === 'items' ? itemsTotal(s) : amt);
  const sym = cur === 'PHP' ? '₱' : '';
  const chips = (
    <div className="chips">
      {T.members.map(m => <button key={m} type="button" className="pick" aria-pressed={s.split.includes(m)} onClick={() => toggle(m)}>{m}</button>)}
    </div>
  );
  const setVal = (m: string, v: string) => up({ vals: { ...s.vals, [m]: v === '' ? 0 : Math.max(0, parseFloat(v) || 0) } });
  const assigned = r2(s.split.reduce((a, m) => a + (s.vals[m] || 0), 0));

  return (
    <div className="field split">
      <div className="between"><span className="label">Split</span>
        {s.mode !== 'items' && <span className="foot" style={{ gap: 2 }}>
          <button type="button" className="link" onClick={() => up({ split: [payer] })}>Just payer</button>
          <span className="muted">·</span>
          <button type="button" className="link" onClick={() => up({ split: T.members })}>Everyone</button>
        </span>}
      </div>
      <div className="seg split-modes" role="radiogroup" aria-label="How to split">
        {MODES.map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={s.mode === k} onClick={() => {
          const n: Partial<SplitState> = { mode: k };
          if (k === 'shares') n.vals = Object.fromEntries(s.split.map(m => [m, s.vals[m] && s.mode === 'shares' ? s.vals[m] : 1]));
          if (k === 'percent' && s.mode !== 'percent') n.vals = Object.fromEntries(s.split.map((m, i) => [m, i === 0 ? r2(100 - r2(100 / s.split.length) * (s.split.length - 1)) : r2(100 / s.split.length)]));
          if (k === 'exact' && s.mode !== 'exact' && amt > 0) { const e = weighted(Math.round(amt * 100), Object.fromEntries(s.split.map(m => [m, 1]))); n.vals = Object.fromEntries(Object.entries(e).map(([m, v]) => [m, v / 100])); }
          if (k === 'items' && !s.items.length) n.items = [{ id: newId(), name: '', amt: 0, who: [] }];
          up(n);
        }}>{l}</button>)}
      </div>

      {s.mode === 'equal' && (<>
        {chips}
        <span className="hint">{s.split.length && amt > 0 ? `${money(T, amt / s.split.length, cur)} each, split between ${s.split.length}` : s.split.length ? `${s.split.length} ${s.split.length === 1 ? 'person' : 'people'}` : 'Pick at least one person.'}</span>
      </>)}

      {(s.mode === 'exact' || s.mode === 'percent' || s.mode === 'shares') && (<>
        {chips}
        <div className="split-rows">
          {s.split.map(m => (
            <label key={m} className="split-row">
              <span className="nm">{m}</span>
              <span className="inp">{s.mode === 'exact' && <i>{sym || cur}</i>}
                <input type="number" min="0" step={s.mode === 'shares' ? '0.5' : '0.01'} inputMode="decimal" aria-label={`${m}: ${s.mode === 'exact' ? 'amount' : s.mode === 'percent' ? 'percent' : 'shares'}`}
                  value={s.vals[m] ?? ''} onChange={e => setVal(m, e.target.value)} />
                {s.mode === 'percent' && <i>%</i>}{s.mode === 'shares' && <i>×</i>}</span>
              {s.mode !== 'exact' && <span className="pv num">{pv[m] != null ? money(T, pv[m], cur) : ''}</span>}
            </label>
          ))}
        </div>
        <span className={`hint ${(s.mode === 'exact' && Math.abs(assigned - amt) > 0.009) || (s.mode === 'percent' && Math.abs(assigned - 100) > 0.01) ? 'warn' : ''}`}>
          {s.mode === 'exact' && (amt > 0 ? (Math.abs(assigned - amt) < 0.01 ? '✓ Adds up' : `${money(T, assigned, cur)} of ${money(T, amt, cur)} · ${money(T, r2(amt - assigned), cur)} left`) : 'Enter the total first.')}
          {s.mode === 'percent' && (Math.abs(assigned - 100) < 0.01 ? '✓ 100%' : `${assigned}% of 100%`)}
          {s.mode === 'shares' && 'e.g. 1 for adults, 0.5 for a kid, 2 for a couple'}
        </span>
      </>)}

      {s.mode === 'items' && (
        <div className="bill">
          <span className="hint">Add what was ordered and tick who had it. Nobody ticked means everyone on the bill shares it.</span>
          <div className="bill-on"><span className="small">On this bill:</span>{chips}</div>
          {s.items.map((it, i) => (
            <div key={it.id} className="bill-item">
              <div className="row">
                <input type="text" placeholder={`Item ${i + 1}`} aria-label={`Item ${i + 1} name`} value={it.name} maxLength={60}
                  onChange={e => up({ items: s.items.map(x => (x.id === it.id ? { ...x, name: e.target.value } : x)) })} />
                <input type="number" min="0" step="0.01" inputMode="decimal" placeholder="0" aria-label={`Item ${i + 1} price`} className="price" value={it.amt || ''}
                  onChange={e => up({ items: s.items.map(x => (x.id === it.id ? { ...x, amt: Math.max(0, parseFloat(e.target.value) || 0) } : x)) })} />
                <button type="button" className="icon-btn" aria-label={`Remove item ${i + 1}`} onClick={() => up({ items: s.items.filter(x => x.id !== it.id) })}>×</button>
              </div>
              <div className="chips who">
                {s.split.map(m => <button key={m} type="button" className="pick sm" aria-pressed={it.who.includes(m)}
                  onClick={() => up({ items: s.items.map(x => (x.id === it.id ? { ...x, who: x.who.includes(m) ? x.who.filter(y => y !== m) : s.split.filter(y => y === m || x.who.includes(y)) } : x)) })}>{m}</button>)}
              </div>
            </div>
          ))}
          <button type="button" className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => up({ items: [...s.items, { id: newId(), name: '', amt: 0, who: [] }] })}>+ Add item</button>
          <div className="bill-extra">
            <label className="label" htmlFor="bExtra">Service charge, tax or tip</label>
            <div className="row">
              <input id="bExtra" type="number" min="0" step="0.01" inputMode="decimal" placeholder="0" value={s.extra || ''} onChange={e => up({ extra: Math.max(0, parseFloat(e.target.value) || 0) })} />
              <button type="button" className="btn soft sm" onClick={() => up({ extra: r2(s.items.reduce((a, x) => a + x.amt, 0) * 0.1) })}>10%</button>
              <button type="button" className="btn soft sm" onClick={() => up({ extra: r2(s.items.reduce((a, x) => a + x.amt, 0) * 0.12) })}>12%</button>
            </div>
            <span className="hint">Shared by how much each person ordered.</span>
          </div>
          <div className="bill-sum">
            {s.split.filter(m => pv[m]).map(m => <span key={m}><b>{m}</b><span className="num">{money(T, pv[m], cur)}</span></span>)}
            <span className="tot"><b>Total</b><span className="num">{money(T, itemsTotal(s), cur)}</span></span>
          </div>
        </div>
      )}
    </div>
  );
}
