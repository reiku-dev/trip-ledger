import { describe, expect, it } from 'vitest';
import { dailySpending, monthlySpendingPHP, normalize } from '../lib/ledger';

const at = (d: string) => new Date(d + 'T12:00:00').getTime();
const T = normalize({ id: 't', members: ['A', 'B'], cur: 'JPY', rate: 0.4, view: 'PHP', startDate: '2026-12-20', endDate: '2026-12-23',
  expenses: [
    { id: '1', desc: 'x', amt: 1000, cur: 'JPY', paid: 'A', split: ['A', 'B'], at: at('2026-12-20'), category: 'food' },
    { id: '2', desc: 'y', amt: 500, cur: 'PHP', paid: 'B', split: ['A', 'B'], at: at('2026-12-20'), category: 'transport' },
    { id: '3', desc: 'z', amt: 2000, cur: 'JPY', paid: 'A', split: ['A'], at: at('2026-12-22'), category: 'food' },
  ] } as never);

describe('spending trends', () => {
  it('per day, by category, with every trip day present', () => {
    const { days } = dailySpending(T, '2026-12-23');
    expect(days.map(d => [d.day, d.total])).toEqual([['2026-12-20', 90000], ['2026-12-21', 0], ['2026-12-22', 80000], ['2026-12-23', 0]]);
    expect(days[0].cats).toEqual({ food: 40000, transport: 50000 });
  });
  it('average counts only the days so far', () => {
    expect(dailySpending(T, '2026-12-21').avg).toBe(45000); // 900 over 2 days
    expect(dailySpending(T, '2026-12-30').avg).toBe(42500); // 1700 over 4 days
  });
  it('monthly totals in pesos', () => {
    const m = monthlySpendingPHP([T], 2026);
    expect(m[11]).toBe(1700);
    expect(m.reduce((a, b) => a + b, 0)).toBe(1700);
    expect(monthlySpendingPHP([T], 2025).every(x => x === 0)).toBe(true);
  });
});
