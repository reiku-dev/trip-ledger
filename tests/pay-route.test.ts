// /api/pay: payment details only for the people you owe, only on your trips.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeAdmin } from './fake-admin';
import { payeesOf } from '../lib/pay-server';
import { normalize } from '../lib/ledger';

let admin: ReturnType<typeof fakeAdmin> & { storage?: unknown };
vi.mock('@/lib/push-server', () => ({ pushConfig: () => ({ admin }) }));

const REY = '11111111-1111-1111-1111-111111111111', RONNA = '22222222-2222-2222-2222-222222222222', JED = '33333333-3333-3333-3333-333333333333', OUT = '44444444-4444-4444-4444-444444444444';
const PAY = (n: string, qr = '') => ({ provider: 'GCash', name: n, number: '09' + n.length, qr });
beforeEach(() => {
  admin = fakeAdmin({
    trips: [{ id: 't1', data: { name: 'Taiwan', members: ['Rey', 'Ronna', 'Jed'] } }],
    trip_members: [
      { trip_id: 't1', user_id: REY, member_name: 'Rey', pay: PAY('REY', `users/${REY}/qr.jpg`) },
      { trip_id: 't1', user_id: RONNA, member_name: 'Ronna', pay: PAY('RONNA') },
      { trip_id: 't1', user_id: JED, member_name: 'Jed', pay: PAY('JED') },
    ],
    trip_items: [ // Rey paid 300 for all three: Ronna and Jed each owe Rey 100. Nobody owes Ronna or Jed.
      { trip_id: 't1', id: 'e1', kind: 'expense', data: { id: 'e1', desc: 'Taxi', amt: 300, cur: 'PHP', paid: 'Rey', split: ['Rey', 'Ronna', 'Jed'], at: 1 } },
    ],
  }, { users: { 'tok-rey': REY, 'tok-ronna': RONNA, 'tok-out': OUT } });
  admin.storage = { from: () => ({ createSignedUrl: async (p: string) => ({ data: { signedUrl: `https://x.supabase.co/sign/${p}?token=t` }, error: null }) }) };
});
const call = async (token: string | null, body: unknown) => {
  const { POST } = await import('../app/api/pay/route');
  return POST(new Request('https://app.test/api/pay', { method: 'POST', headers: token ? { authorization: `Bearer ${token}` } : {}, body: JSON.stringify(body) }));
};

describe('/api/pay', () => {
  it('gives you the details of the people you owe, with a short-lived QR link', async () => {
    const r = await call('tok-ronna', { tripIds: ['t1'] });
    expect(r.status).toBe(200);
    const { pays } = await r.json();
    expect(Object.keys(pays.t1)).toEqual(['Rey']);
    expect(pays.t1.Rey.qr).toMatch(/^https:\/\/.*token=/);
  });
  it('nothing about people who owe you, or who you don\'t owe', async () => {
    const { pays } = await (await call('tok-rey', { tripIds: ['t1'] })).json();
    expect(pays.t1).toEqual({});
  });
  it('nothing for trips you\'re not on', async () => {
    const { pays } = await (await call('tok-out', { tripIds: ['t1'] })).json();
    expect(pays).toEqual({});
  });
  it('401 without sign-in, 400 for bad input', async () => {
    expect((await call(null, { tripIds: ['t1'] })).status).toBe(401);
    expect((await call('tok-ronna', { tripIds: 't1' })).status).toBe(400);
    expect((await call('tok-ronna', { tripIds: Array.from({ length: 101 }, (_, i) => `t${i}`) })).status).toBe(400);
    const { POST } = await import('../app/api/pay/route');
    const big = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new TextEncoder().encode('{"tripIds":["' + 'x'.repeat(9000) + '"]}')); c.close(); } });
    expect((await POST(new Request('https://app.test/api/pay', { method: 'POST', headers: { authorization: 'Bearer tok-ronna' }, body: big, duplex: 'half' } as RequestInit))).status).toBe(413);
  });
});

describe('payeesOf', () => {
  it('includes people you pay back in installments', () => {
    const T = normalize({ id: 't', members: ['A', 'B'], expenses: [{ id: 'e', desc: 'Hotel', amt: 1000, cur: 'PHP', paid: 'A', split: ['A', 'B'], at: 1,
      inst: { n: 2, every: 'month', start: '2026-12-01' } }] } as never);
    expect([...payeesOf(T, 'B')]).toEqual(['A']);
    expect([...payeesOf(T, 'A')]).toEqual([]);
  });
});
