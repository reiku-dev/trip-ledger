import { describe, expect, it } from 'vitest';
import { balances, presentOn, conv, expShares, fundStats, myStats, normalize, settle, weighted, type Trip } from '../lib/ledger';
import { parseReceipt } from '../lib/receipt-parse';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const trip = (t: any): Trip => normalize({ name: 'T', countryCode: 'TW', cur: 'TWD', rate: 1.94, view: 'PHP', me: 'Rey', payments: [], ...t });
const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);

describe('splitting', () => {
  it('splits equally and puts the leftover cents on someone', () => {
    const T = trip({ members: ['A', 'B', 'C'], cur: 'PHP', countryCode: 'PH', expenses: [{ id: 'e', desc: 'x', amt: 100, cur: 'PHP', paid: 'A', split: ['A', 'B', 'C'] }] });
    const s = expShares(T, T.expenses[0]);
    expect(sum(s)).toBe(10000);
    expect(Object.values(s).sort()).toEqual([3333, 3333, 3334]);
  });
  it('weighted never loses or invents a cent', () => {
    for (const total of [1, 99, 10001, 123457]) {
      const w = weighted(total, { a: 1, b: 2, c: 0.5, d: 3.3 });
      expect(sum(w)).toBe(total);
    }
  });
  it('shares: a kid counts half', () => {
    const T = trip({ members: ['A', 'B', 'Kid'], cur: 'PHP', countryCode: 'PH', expenses: [{ id: 'e', desc: 'x', amt: 500, cur: 'PHP', paid: 'A', split: ['A', 'B', 'Kid'], mode: 'shares', vals: { A: 1, B: 1, Kid: 0.5 } }] });
    expect(expShares(T, T.expenses[0])).toEqual({ A: 20000, B: 20000, Kid: 10000 });
  });
  it('exact amounts and percentages', () => {
    const T = trip({ members: ['A', 'B'], cur: 'PHP', countryCode: 'PH', expenses: [
      { id: 'e1', desc: 'x', amt: 500, cur: 'PHP', paid: 'A', split: ['A', 'B'], mode: 'exact', vals: { A: 200, B: 300 } },
      { id: 'e2', desc: 'y', amt: 1000, cur: 'PHP', paid: 'A', split: ['A', 'B'], mode: 'percent', vals: { A: 70, B: 30 } }] });
    expect(expShares(T, T.expenses[0])).toEqual({ A: 20000, B: 30000 });
    expect(expShares(T, T.expenses[1])).toEqual({ A: 70000, B: 30000 });
  });
  it('by item, with the service charge shared by what each person ordered', () => {
    const T = trip({ members: ['Rey', 'Ronna', 'Jed'], cur: 'PHP', countryCode: 'PH', expenses: [{ id: 'e', desc: 'Dinner', amt: 880, cur: 'PHP', paid: 'Ronna', split: ['Rey', 'Ronna', 'Jed'], mode: 'items', extra: 80,
      items: [{ name: 'Sinigang', amt: 400, who: ['Rey'] }, { name: 'Adobo', amt: 300, who: ['Ronna'] }, { name: 'Rice', amt: 100, who: [] }] }] });
    const s = expShares(T, T.expenses[0]);
    expect(sum(s)).toBe(88000);
    expect(Math.abs(s.Rey - 47667)).toBeLessThanOrEqual(1);
    expect(Math.abs(s.Jed - 3667)).toBeLessThanOrEqual(1);
  });
});

describe('currency', () => {
  it('converts both ways', () => {
    const T = trip({ members: ['A'], expenses: [] });
    expect(conv(T, 100, 'TWD', 'PHP')).toBeCloseTo(194);
    expect(conv(T, 194, 'PHP', 'TWD')).toBeCloseTo(100);
  });
  it('mixed-currency expenses still balance to zero', () => {
    const T = trip({ members: ['A', 'B', 'C'], expenses: [
      { id: 'a', desc: 'Hotel', amt: 3000, cur: 'TWD', paid: 'A', split: ['A', 'B', 'C'] },
      { id: 'b', desc: 'Food', amt: 777, cur: 'PHP', paid: 'B', split: ['A', 'B', 'C'] },
      { id: 'c', desc: 'Taxi', amt: 333, cur: 'TWD', paid: 'C', split: ['A', 'C'] }] });
    expect(sum(balances(T).b)).toBe(0);
  });
});

describe('settling up', () => {
  const T = trip({ members: ['Rey', 'Ronna', 'Jed', 'Kid'], cur: 'PHP', countryCode: 'PH', expenses: [
    { id: 'a', desc: 'Hotel', amt: 4000, cur: 'PHP', paid: 'Rey', split: ['Rey', 'Ronna', 'Jed', 'Kid'], mode: 'shares', vals: { Rey: 1, Ronna: 1, Jed: 1, Kid: 0.5 } },
    { id: 'b', desc: 'Dinner', amt: 900, cur: 'PHP', paid: 'Ronna', split: ['Rey', 'Ronna', 'Jed'] }] });
  it('transfers clear every balance', () => {
    const b = { ...balances(T).b };
    for (const [f, t, c] of settle(T)) { b[f] += c; b[t] -= c; }
    expect(Object.values(b).every(v => v === 0)).toBe(true);
  });
  it('a confirmed payment counts, a pending one does not', () => {
    const owed = settle(T).find(x => x[0] === 'Jed' && x[1] === 'Rey')![2];
    const pend = normalize({ ...T, payments: [{ id: 'p', from: 'Jed', to: 'Rey', amt: owed / 100, cur: 'PHP', pending: true }] });
    expect(settle(pend).find(x => x[0] === 'Jed' && x[1] === 'Rey')?.[2]).toBe(owed);
    const done = normalize({ ...T, payments: [{ id: 'p', from: 'Jed', to: 'Rey', amt: owed / 100, cur: 'PHP', pending: false }] });
    expect(settle(done).find(x => x[0] === 'Jed' && x[1] === 'Rey')).toBeUndefined();
  });
  it('my share adds up', () => {
    const m = myStats(T, 'Rey');
    expect(m.own + m.grp).toBe(expShares(T, T.expenses[0]).Rey + expShares(T, T.expenses[1]).Rey);
  });
});

describe('common fund', () => {
  it('tracks collected, spent and left, and returns the leftover in settle-up', () => {
    const T = trip({ members: ['Rey', 'Jed', 'Rex'], cur: 'PHP', countryCode: 'PH', fund: { holder: 'Rey', target: 2000, cur: 'PHP' },
      payments: [{ id: '1', from: 'Jed', to: 'Rey', amt: 2000, cur: 'PHP', fund: true }, { id: '2', from: 'Rex', to: 'Rey', amt: 2000, cur: 'PHP', fund: true }],
      expenses: [{ id: 'e', desc: 'Gas', amt: 3000, cur: 'PHP', paid: 'Rey', split: ['Rey', 'Jed', 'Rex'], fromFund: true }] });
    const f = fundStats(T)!;
    expect([f.collected, f.spent, f.left]).toEqual([400000, 300000, 100000]);
    expect(sum(balances(T).b)).toBe(0);
    expect(settle(T)).toEqual(expect.arrayContaining([['Rey', 'Jed', 100000], ['Rey', 'Rex', 100000]]));
  });
});

describe('receipts', () => {
  it('finds the total, items and service charge', () => {
    const r = parseReceipt('MANG INASAL\nOFFICIAL RECEIPT\n2 Paa Large 398.00\n1 Pecho 219.00\nHalo-Halo Special 129.00\nSUBTOTAL 746.00\nService Charge 74.60\nTOTAL AMOUNT DUE 820.60\nCASH 1,000.00\nCHANGE 179.40');
    expect(r.merchant).toBe('MANG INASAL');
    expect(r.total).toBe(820.6);
    expect(r.items.map(i => i.amt)).toEqual([398, 219, 129]);
    expect(r.service).toBe(74.6);
  });
  it('falls back to the largest amount when there is no TOTAL line', () => {
    expect(parseReceipt('Shop\nItem A 50.00\nItem B 1,250.00').total).toBe(1250);
  });
});

describe('trips with more than one country', () => {
  const T = trip({ countryCode: 'JP', cur: 'JPY', rate: 0.38, more: [{ code: 'KR', cur: 'KRW', rate: 0.042 }], members: ['A', 'B'], expenses: [
    { id: 'a', desc: 'Ramen', amt: 2000, cur: 'JPY', paid: 'A', split: ['A', 'B'] },
    { id: 'b', desc: 'BBQ', amt: 60000, cur: 'KRW', paid: 'B', split: ['A', 'B'] },
    { id: 'c', desc: 'Pasalubong', amt: 500, cur: 'PHP', paid: 'A', split: ['A', 'B'] }] });
  it('keeps each expense in its own currency', () => {
    expect(T.expenses.map(e => e.cur)).toEqual(['JPY', 'KRW', 'PHP']);
  });
  it('converts between the two foreign currencies through pesos', () => {
    expect(conv(T, 60000, 'KRW', 'PHP')).toBeCloseTo(2520);
    expect(conv(T, 1000, 'JPY', 'KRW')).toBeCloseTo((1000 * 0.38) / 0.042);
  });
  it('balances to zero and settles up in pesos', () => {
    expect(sum(balances(T).b)).toBe(0);
    // A paid 760 + 500, B paid 2520; each owes half of 3780 = 1890. A owes B 630.
    expect(settle(T)).toEqual([['A', 'B', 63000]]);
  });
  it('an unknown currency falls back to pesos instead of breaking', () => {
    const X = trip({ countryCode: 'JP', cur: 'JPY', rate: 0.38, members: ['A'], expenses: [{ id: 'z', desc: 'x', amt: 10, cur: 'EUR', paid: 'A', split: ['A'] }] });
    expect(X.expenses[0].cur).toBe('PHP');
  });
});

describe('several payers and who is there', () => {
  it('each person owes the payers in proportion to what they paid', () => {
    const T = trip({ members: ['Rey', 'Jed', 'Ana'], cur: 'PHP', countryCode: 'PH',
      expenses: [{ id: 'e', desc: 'Dinner', amt: 3000, cur: 'PHP', paid: 'Rey', payers: { Rey: 2000, Jed: 1000 }, split: ['Rey', 'Jed', 'Ana'] }] });
    const { b, paid } = balances(T);
    expect(paid).toEqual({ Rey: 200000, Jed: 100000, Ana: 0 });
    expect(b).toEqual({ Rey: 100000, Jed: 0, Ana: -100000 });
    // Ana's ₱1,000 goes ₱667 to Rey, ₱333 to Jed; Jed owes Rey ₱667 and is owed ₱333 by... netting stays exact
    const total = settle(T).reduce((s, [, , c]) => s + c, 0);
    expect(settle(T).filter(([f]) => f === 'Ana').reduce((s, [, , c]) => s + c, 0)).toBe(100000);
    expect(total).toBeGreaterThan(0);
    const net: Record<string, number> = { Rey: 0, Jed: 0, Ana: 0 };
    for (const [f, t, c] of settle(T)) { net[f] -= c; net[t] += c; }
    expect(net).toEqual({ Rey: 100000, Jed: 0, Ana: -100000 });
  });
  it('drops a payers list with only one person', () => {
    const T = trip({ members: ['Rey', 'Jed'], expenses: [{ id: 'e', desc: 'x', amt: 10, cur: 'PHP', paid: 'Rey', payers: { Rey: 10 }, split: ['Rey', 'Jed'] }] });
    expect(T.expenses[0].payers).toEqual({});
  });
  it('knows who is there on a day', () => {
    const T = trip({ members: ['Rey', 'Jed', 'Ana'], startDate: '2027-04-10', endDate: '2027-04-13', presence: { Jed: { from: '2027-04-11', to: '' }, Ana: { from: '', to: '2027-04-12' }, Ghost: { from: '2027-04-11' } } });
    expect(Object.keys(T.presence)).toEqual(['Jed', 'Ana']);
    expect(presentOn(T, '2027-04-10')).toEqual(['Rey', 'Ana']);
    expect(presentOn(T, '2027-04-13')).toEqual(['Rey', 'Jed']);
  });
});
