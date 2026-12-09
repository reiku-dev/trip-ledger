// /api/push: who may trigger which notification, input checks, and rate limits.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeAdmin } from './fake-admin';
import { parseBody, allowPush, SAME } from '../lib/push-limit';
import { fetchAll } from '../lib/paginate';

let admin: ReturnType<typeof fakeAdmin>;
const sendTo = vi.fn(async (_a: unknown, ids: string[]) => ids.length);
vi.mock('@/lib/push-server', () => ({
  pushConfig: () => ({ admin }),
  sendTo: (...a: unknown[]) => sendTo(...(a as [unknown, string[]])),
  sendReport: async (_a: unknown, ids: string[]) => ({ sent: ids.length, found: ids.length, dbError: '', errors: [] }),
  amount: (a: number, c: string) => `${c} ${a}`,
}));

const REY = '11111111-1111-1111-1111-111111111111', RONNA = '22222222-2222-2222-2222-222222222222', OUT = '44444444-4444-4444-4444-444444444444';
const tables = () => ({
  trips: [{ id: 't1', data: { name: 'Taiwan', members: ['Rey', 'Ronna'] } }],
  trip_members: [{ trip_id: 't1', user_id: REY, member_name: 'Rey' }, { trip_id: 't1', user_id: RONNA, member_name: 'Ronna' }],
  trip_items: [
    { trip_id: 't1', id: 'e1', kind: 'expense', created_by: REY, data: { desc: 'Taxi', amt: 100, cur: 'PHP', by: 'Rey', paid: 'Rey', split: ['Rey', 'Ronna'] } },
    { trip_id: 't1', id: 'p1', kind: 'payment', created_by: RONNA, data: { from: 'Ronna', to: 'Rey', amt: 50, cur: 'PHP', pending: true, by: 'Ronna' } },
  ],
  push_events: [] as Record<string, unknown>[],
});
const call = async (token: string | null, body: unknown, raw?: string) => {
  const { POST } = await import('../app/api/push/route');
  return POST(new Request('https://app.test/api/push', {
    method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: raw ?? JSON.stringify(body),
  }));
};

beforeEach(() => { admin = fakeAdmin(tables(), { users: { 'tok-rey': REY, 'tok-ronna': RONNA, 'tok-out': OUT } }); sendTo.mockClear(); });

describe('auth and membership', () => {
  it('401 without a valid sign-in', async () => {
    expect((await call(null, { event: 'test' })).status).toBe(401);
    expect((await call('forged', { event: 'test' })).status).toBe(401);
  });
  it('403 for people not on the trip', async () => {
    expect((await call('tok-out', { event: 'expense', tripId: 't1', itemId: 'e1' })).status).toBe(403);
    expect(sendTo).not.toHaveBeenCalled();
  });
  it('"X added …" only from whoever added it', async () => {
    expect((await call('tok-ronna', { event: 'expense', tripId: 't1', itemId: 'e1' })).status).toBe(403);
    const r = await call('tok-rey', { event: 'expense', tripId: 't1', itemId: 'e1' });
    expect(r.status).toBe(200);
    expect(sendTo).toHaveBeenCalledWith(admin, [RONNA], expect.objectContaining({ body: expect.stringContaining('Rey added Taxi') }));
  });
  it('"says they paid you" only from the payer', async () => {
    expect((await call('tok-rey', { event: 'payment-pending', tripId: 't1', itemId: 'p1' })).status).toBe(403);
    expect((await call('tok-ronna', { event: 'payment-pending', tripId: 't1', itemId: 'p1' })).status).toBe(200);
    expect(sendTo).toHaveBeenLastCalledWith(admin, [REY], expect.anything());
  });
  it('a reminder only goes to someone who really owes you', async () => {
    const r = await call('tok-rey', { event: 'remind', tripId: 't1', member: 'Ronna' });
    expect(r.status).toBe(200);
    expect(sendTo).toHaveBeenCalledWith(admin, [RONNA], expect.objectContaining({ title: 'Payment reminder' }));
    sendTo.mockClear();
    await call('tok-ronna', { event: 'remind', tripId: 't1', member: 'Rey' }); // Rey owes Ronna nothing
    expect(sendTo).not.toHaveBeenCalled();
  });
});

describe('input checks', () => {
  it('400 for unknown events, missing or oversized fields', async () => {
    for (const b of [{ event: 'hack', tripId: 't1' }, { event: 'expense', tripId: 't1' }, { event: 'expense', tripId: 'x'.repeat(65), itemId: 'e1' },
      { event: 'buddy-added', tripId: 't1', userId: 'not-a-uuid' }, { event: 'remind', tripId: 't1', member: 'x'.repeat(41) }, null, []]) {
      expect((await call('tok-rey', b)).status).toBe(400);
    }
    expect((await call('tok-rey', null, '{not json')).status).toBe(400);
    // Too big: 413 when the size header says so, 400 when the body itself is checked.
    expect([400, 413]).toContain((await call('tok-rey', null, JSON.stringify({ event: 'test', pad: 'x'.repeat(3000) }))).status);
  });
  it('parseBody keeps only known fields', () => {
    expect(parseBody(JSON.stringify({ event: 'expense', tripId: 't1', itemId: 'e1', userId: 'zzz', extra: 1 }))).toEqual({ event: 'expense', tripId: 't1', itemId: 'e1' });
  });
});

describe('rate limits', () => {
  it('the same notification can\'t be sent twice in its window', async () => {
    expect((await call('tok-rey', { event: 'remind', tripId: 't1', member: 'Ronna' })).status).toBe(200);
    expect((await call('tok-rey', { event: 'remind', tripId: 't1', member: 'Ronna' })).status).toBe(429);
    expect(sendTo).toHaveBeenCalledTimes(1);
  });
  it('at most 3 test notifications per 10 minutes', async () => {
    const st = [];
    for (let i = 0; i < 4; i++) st.push((await call('tok-rey', { event: 'test' })).status);
    expect(st).toEqual([200, 200, 200, 429]);
  });
  it('at most 30 notifications per account per 10 minutes', async () => {
    const now = Date.now();
    for (let i = 0; i < 30; i++) admin.from('push_events').insert({ user_id: REY, event: 'expense', key: `x${i}`, at: new Date(now - 1000).toISOString() }).then(() => null);
    expect(await allowPush(admin as never, { userId: REY, tripId: 't1', event: 'expense', key: 'new' }, now)).toMatchObject({ ok: false, status: 429 });
    expect(await allowPush(admin as never, { userId: RONNA, tripId: 't1', event: 'expense', key: 'new' }, now)).toMatchObject({ ok: true });
  });
  it('windows expire', async () => {
    const now = Date.now();
    await allowPush(admin as never, { userId: REY, tripId: 't1', event: 'remind', key: 'Ronna' }, now - SAME.remind.windowMs - 1000);
    expect(await allowPush(admin as never, { userId: REY, tripId: 't1', event: 'remind', key: 'Ronna' }, now)).toMatchObject({ ok: true });
  });
  it('keeps working before 0011 is run (no push_events table)', async () => {
    admin = fakeAdmin(tables(), { users: { 'tok-rey': REY }, missing: ['push_events'] });
    expect((await call('tok-rey', { event: 'test' })).status).toBe(200);
  });
});

describe('fetchAll', () => {
  it('gets every row even when the server caps pages', async () => {
    const rows = Array.from({ length: 2345 }, (_, i) => ({ id: i }));
    const a = fakeAdmin({ t: rows }, { maxRows: 500 });
    const got = await fetchAll<{ id: number }>((x, y) => a.from('t').select('id').range(x, y) as never);
    expect(got).toHaveLength(2345);
  });
});
