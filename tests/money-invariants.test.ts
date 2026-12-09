// Property checks on the money math with many random trips: no cent is created or lost.
import { describe, expect, it } from 'vitest';
import { balances, expShares, normalize, payerCents, settle, statementOf, type Trip } from '../lib/ledger';

function rng(seed: number) { return () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31); }
const pick = <T,>(r: () => number, xs: T[]) => xs[Math.floor(r() * xs.length)];

function randomTrip(seed: number): Trip {
  const r = rng(seed);
  const members = ['Rey', 'Ronna', 'Jed', 'Kim', 'Ana', 'Bo'].slice(0, 2 + Math.floor(r() * 5));
  const sub = () => { const s = members.filter(() => r() < 0.7); return s.length ? s : [members[0]]; };
  const expenses = Array.from({ length: 1 + Math.floor(r() * 25) }, (_, i) => {
    const split = sub(), mode = pick(r, ['equal', 'exact', 'percent', 'shares', 'items']);
    const amt = Math.round(r() * 500000) / 100 + 0.01;
    const vals = Object.fromEntries(split.map(m => [m, Math.round(r() * 100)]));
    const items = mode === 'items' ? [{ id: 'a', name: 'A', amt: amt / 2, who: sub() }, { id: 'b', name: 'B', amt: amt / 2, who: [] }] : [];
    const multi = r() < 0.3 ? Object.fromEntries(sub().map(m => [m, Math.round(r() * amt * 100) / 100])) : {};
    return { id: `e${i}`, desc: 'x', amt, cur: pick(r, ['PHP', 'JPY']), paid: pick(r, members), split, mode, vals, items, payers: multi, at: i, by: '' };
  });
  const payments = Array.from({ length: Math.floor(r() * 6) }, (_, i) => ({ id: `p${i}`, from: pick(r, members), to: pick(r, members), amt: Math.round(r() * 100000) / 100, cur: 'PHP', at: i, pending: r() < 0.2, by: '' }));
  return normalize({ id: 't', name: 'T', members, cur: 'JPY', rate: 0.37, view: 'PHP', expenses, payments } as never);
}

describe('money invariants (500 random trips)', () => {
  it('each expense: shares and payers both add up to its amount', () => {
    for (let s = 1; s <= 500; s++) {
      const T = randomTrip(s);
      for (const e of T.expenses) {
        const total = Math.round((e.cur === 'PHP' ? e.amt : e.amt * T.rate) * 100);
        const sh = Object.values(expShares(T, e)).reduce((a, b) => a + b, 0);
        const pc = Object.values(payerCents(T, e)).reduce((a, b) => a + b, 0);
        expect(sh, `seed ${s} ${e.id} shares`).toBe(total);
        expect(pc, `seed ${s} ${e.id} payers`).toBe(total);
      }
    }
  });
  it('balances sum to zero, and paying the settle-up transfers leaves everyone even', () => {
    for (let s = 1; s <= 500; s++) {
      const T = randomTrip(s);
      const { b } = balances(T);
      expect(Object.values(b).reduce((x, y) => x + y, 0), `seed ${s}`).toBe(0);
      for (const [from, to, c] of settle(T)) { b[from] += c; b[to] -= c; }
      // settle() skips pairs whose net is a single cent, so at most 1 cent per other person can be left.
      for (const m of T.members) expect(Math.abs(b[m]), `seed ${s} ${m}`).toBeLessThanOrEqual(T.members.length - 1);
    }
  });
  it('each person\'s statement adds up to their balance', () => {
    for (let s = 1; s <= 500; s++) {
      const T = randomTrip(s);
      for (const m of T.members) {
        const st = statementOf(T, m), t = st.totals;
        expect(t.paid - t.share + t.sent - t.received, `seed ${s} ${m}`).toBe(t.balance);
      }
    }
  });
});
