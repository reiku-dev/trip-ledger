import { describe, expect, it } from 'vitest';
import { normalize } from '../lib/ledger';
import { analyze, rangeOf } from '../lib/analytics';

const at = (d: string) => new Date(d + 'T12:00:00').getTime();
const A = normalize({ id: 'a', name: 'Tokyo', countryCode: 'JP', members: ['Rey', 'Ronna'], me: 'Rey', cur: 'JPY', rate: 0.4, view: 'PHP', startDate: '2026-11-01',
  expenses: [{ id: '1', desc: 'Ramen', amt: 1000, cur: 'JPY', paid: 'Rey', split: ['Rey', 'Ronna'], at: at('2026-11-01'), category: 'food' },
             { id: '2', desc: 'Hotel', amt: 10000, cur: 'JPY', paid: 'Ronna', split: ['Rey', 'Ronna'], at: at('2026-11-02'), category: 'lodging' }] } as never);
const B = normalize({ id: 'b', name: 'Boracay', countryCode: 'PH', members: ['Rey', 'Jed'], me: 'Rey', startDate: '2026-06-10',
  expenses: [{ id: '3', desc: 'Boat', amt: 900, cur: 'PHP', paid: 'Jed', split: ['Rey', 'Jed', ], at: at('2026-06-10'), category: 'transport' }] } as never);

describe('spending analytics', () => {
  it('group totals by category, across trips, in pesos', () => {
    const r = analyze([A, B], { from: '', to: '' }, 'category', 'group');
    expect(r.total).toBe(5300);
    expect(r.rows.map(x => [x.key, x.php])).toEqual([['lodging', 4000], ['transport', 900], ['food', 400]]);
  });
  it('my share only', () => {
    expect(analyze([A, B], { from: '', to: '' }, 'trip', 'mine').rows.map(x => [x.label, x.php])).toEqual([['Tokyo', 2200], ['Boracay', 450]]);
  });
  it('date ranges and months', () => {
    expect(analyze([A, B], rangeOf('last30', '2026-11-20'), 'country', 'group').rows.map(x => x.key)).toEqual(['JP']);
    expect(analyze([A, B], rangeOf('thisYear', '2026-11-20'), 'month', 'group').rows.map(x => x.key)).toEqual(['2026-06', '2026-11']);
    expect(analyze([A, B], rangeOf('lastYear', '2026-11-20'), 'category', 'group').total).toBe(0);
  });
});
