import { describe, expect, it } from 'vitest';
import { instDue, instParts, instRows, normalize, settle, type Trip } from '../lib/ledger';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const trip = (t: any): Trip => normalize({ name: 'Boracay', countryCode: 'PH', cur: 'PHP', view: 'PHP', me: 'Rey', members: ['Rey', 'Ronna', 'Jed', 'Noel'], payments: [], ...t });
const booking = { id: 'b', desc: 'Resort', amt: 24000, cur: 'PHP', paid: 'Rey', split: ['Rey', 'Ronna', 'Jed', 'Noel'], inst: { n: 4, every: 'month', first: '2026-01-31' } };
const pay = (from: string, amt: number, extra = {}) => ({ id: 'p' + Math.random(), from, to: 'Rey', amt, cur: 'PHP', for: 'b', ...extra });

describe('installments', () => {
  it('monthly due dates keep the day, or use the last day of a short month', () => {
    const i = { n: 4, every: 'month' as const, first: '2026-01-31' };
    expect([0, 1, 2, 3].map(k => instDue(i, k))).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
    expect(instDue({ n: 3, every: '2weeks', first: '2026-12-25' }, 1)).toBe('2027-01-08');
    expect(instDue({ n: 3, every: 'week', first: '2026-12-29' }, 1)).toBe('2027-01-05');
  });
  it('splits a share into payments without losing a cent', () => {
    expect(instParts(100000, 3)).toEqual([33334, 33333, 33333]);
  });
  it('drops bad schedules', () => {
    expect(trip({ expenses: [{ ...booking, inst: { n: 1, every: 'month', first: '2026-01-01' } }] }).expenses[0].inst).toBeNull();
    expect(trip({ expenses: [{ ...booking, inst: { n: 3, every: 'daily', first: '2026-01-01' } }] }).expenses[0].inst).toBeNull();
  });
  it('tracks who paid what and what is next', () => {
    const T = trip({ expenses: [booking], payments: [pay('Ronna', 1500), pay('Ronna', 1500), pay('Jed', 1000), pay('Noel', 1500, { pending: true })] });
    const rows = Object.fromEntries(instRows(T, T.expenses[0], '2026-03-05').map(r => [r.who, r]));
    expect(Object.keys(rows)).toEqual(['Ronna', 'Jed', 'Noel']); // the payer doesn't pay themselves
    expect(rows.Ronna).toMatchObject({ share: 600000, paid: 300000, done: 2, late: false, next: { k: 2, due: '2026-03-31', amt: 150000 } });
    expect(rows.Jed).toMatchObject({ paid: 100000, done: 0, late: true, next: { k: 0, amt: 50000 } }); // part of payment 1 still missing
    expect(rows.Noel).toMatchObject({ paid: 0, waiting: 150000 }); // pending payments don't count yet
  });
  it('installment payments reduce the normal balance too', () => {
    const T = trip({ expenses: [booking], payments: [pay('Ronna', 6000)] });
    expect(settle(T).find(([f]) => f === 'Ronna')).toBeUndefined();
    expect(instRows(T, T.expenses[0])[0]).toMatchObject({ who: 'Ronna', settled: true });
  });
  it('a plain "Mark paid" for everything also counts as fully paid', () => {
    const T = trip({ expenses: [booking], payments: [{ id: 'x', from: 'Jed', to: 'Rey', amt: 6000, cur: 'PHP' }] });
    expect(instRows(T, T.expenses[0]).find(r => r.who === 'Jed')).toMatchObject({ settled: true, paid: 600000, next: null });
  });
  it('owing nothing only because the payer owes you more elsewhere is not "paid"', () => {
    const T = trip({ expenses: [booking, { id: 'f', desc: 'Ferry', amt: 40000, cur: 'PHP', paid: 'Ronna', split: ['Rey', 'Ronna', 'Jed', 'Noel'] }] });
    expect(settle(T).find(([f, t]) => f === 'Ronna' && t === 'Rey')).toBeUndefined();
    expect(instRows(T, T.expenses[0]).find(r => r.who === 'Ronna')).toMatchObject({ settled: false, paid: 0 });
  });
});
