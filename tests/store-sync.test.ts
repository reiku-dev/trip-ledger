// The offline queue: server functions for renames/fund changes, and what happens when the server refuses a change.
import { beforeEach, describe, expect, it } from 'vitest';
import { normalize, type Trip } from '../lib/ledger';
import { TripStore, refused, refusalNotice } from '../lib/store';

// localStorage for node
const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: k => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, String(v)), removeItem: k => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};

type Call = { table?: string; fn?: string; op: string; args: unknown[] };
type Err = { code?: string; message: string } | null;

/** A fake Supabase client: records writes; `fail` decides the error for each write. */
function fakeSb(fail: (c: Call) => Err = () => null) {
  const calls: Call[] = [];
  const builder = (table: string) => {
    let call: Call | null = null;
    const b: Record<string, unknown> = {};
    for (const m of ['insert', 'update', 'upsert', 'delete']) b[m] = (...args: unknown[]) => { call = { table, op: m, args }; calls.push(call); return b; };
    for (const m of ['select', 'eq', 'in', 'order', 'range', 'limit', 'maybeSingle']) b[m] = () => b;
    b.then = (res: (v: unknown) => unknown) => res({ data: [], error: call ? fail(call) : null });
    return b;
  };
  const sb = {
    from: builder,
    rpc: (fn: string, args: unknown) => { const c = { fn, op: 'rpc', args: [args] }; calls.push(c); return Promise.resolve({ data: 1, error: fail(c) }); },
    channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel() {},
  };
  return { sb, calls };
}

const UID = 'u-rey';
const base = (): Trip => normalize({
  id: 't1', name: 'Taiwan', members: ['Rey', 'Kim'], me: 'Rey', ownerId: UID, accounts: [{ userId: UID, memberName: 'Rey', displayName: 'Rey', role: 'owner' }],
  expenses: [{ id: 'e1', desc: 'Taxi', amt: 100, cur: 'PHP', paid: 'Kim', split: ['Rey', 'Kim'], by: 'Kim', at: 1 }],
  payments: [{ id: 'p1', from: 'Kim', to: 'Rey', amt: 50, cur: 'PHP', at: 1, by: 'Kim' }],
} as never);

function storeWith(fail?: (c: Call) => Err) {
  const { sb, calls } = fakeSb(fail);
  const st = new TripStore(sb as never, UID, 'Rey');
  // Pretend the trip is already saved on the server.
  (st as unknown as { trips: Record<string, Trip> }).trips = { t1: base() };
  return { st, calls };
}
// Activity-feed entries (kind 'log') are new rows of your own; leave them out to see the edits.
const writes = (calls: Call[]) => calls.filter(c => c.op !== 'select' && (c.args[0] as { kind?: string })?.kind !== 'log').map(c => c.fn ? `rpc:${c.fn}` : `${c.table}.${c.op}`);
const rename = (t: Trip) => {
  const r = (x: string) => (x === 'Kim' ? 'Kimmy' : x);
  t.members = t.members.map(r);
  t.expenses.forEach(x => { x.paid = r(x.paid); x.split = x.split.map(r); x.by = r(x.by); });
  t.payments.forEach(p => { p.from = r(p.from); p.by = r(p.by); });
};

beforeEach(() => mem.clear());

describe('renames and fund changes go through one server call', () => {
  it('sends the trip details, then rename_member; no per-item writes', async () => {
    const { st, calls } = storeWith();
    const t = structuredClone(base()); rename(t);
    st.save(t, { server: { fn: 'rename_member', args: { old_name: 'Kim', new_name: 'Kimmy' } } });
    await st.flushNow();
    expect(writes(calls)).toEqual(['rpc:rename_member', 'rpc:patch_trip']); // the rename first (0015 roster guard)
    expect(calls.find(c => c.fn === 'rename_member')!.args[0]).toEqual({ t: 't1', old_name: 'Kim', new_name: 'Kimmy' });
    expect(st.getSnapshot().trips.t1?.expenses[0].paid ?? 'Kimmy').toBe('Kimmy');
  });
  it('falls back to saving each item while 0011 isn\'t run yet', async () => {
    const { st, calls } = storeWith(c => (c.fn === 'rename_member' ? { code: 'PGRST202', message: 'Could not find the function public.rename_member' } : null));
    const t = structuredClone(base()); rename(t);
    st.save(t, { server: { fn: 'rename_member', args: { old_name: 'Kim', new_name: 'Kimmy' } } });
    await st.flushNow();
    expect(writes(calls)).toEqual(['rpc:rename_member', 'trip_items.upsert', 'trip_items.upsert', 'rpc:patch_trip']);
  });
  it('new items in the same save are still added normally', async () => {
    const { st, calls } = storeWith();
    const t = structuredClone(base()); rename(t);
    t.expenses.push({ ...t.expenses[0], id: 'e2', by: 'Rey' });
    st.save(t, { server: { fn: 'rename_member', args: { old_name: 'Kim', new_name: 'Kimmy' } } });
    await st.flushNow();
    expect(writes(calls).filter(w => w === 'trip_items.upsert')).toHaveLength(1);
  });
});

describe('when the server refuses a change', () => {
  it('drops it with a notice and keeps syncing the rest', async () => {
    const { st, calls } = storeWith(c => (c.table === 'trip_items' && (c.args[0] as { id: string }).id === 'e1'
      ? { code: '42501', message: 'new row violates row-level security policy (USING expression) for table "trip_items"' } : null));
    const t = structuredClone(base());
    t.expenses[0].amt = 1; // someone else's expense
    t.payments[0].amt = 60;
    st.save(t);
    await st.flushNow();
    expect(writes(calls).filter(w => w.startsWith('trip_items'))).toEqual(['trip_items.upsert', 'trip_items.upsert']);
    expect(st.getSnapshot().notice).toMatch(/Only the trip owner, whoever added it/);
    expect(st.getSnapshot().sync).not.toBe('error');
    expect(JSON.parse(mem.get(`tripledger:${UID}`)!).order).toEqual([]);
  });
  it('keeps changes made offline, to retry later', async () => {
    const { st } = storeWith(() => ({ message: 'TypeError: Failed to fetch' }));
    const t = structuredClone(base()); t.name = 'Offline edit';
    st.save(t);
    await st.flushNow();
    expect(st.getSnapshot().sync).toBe('offline');
    expect(JSON.parse(mem.get(`tripledger:${UID}`)!).order.length).toBeGreaterThan(0);
  });
});

describe('refusal messages', () => {
  it('recognises refusals', () => {
    expect(refused({ code: '42501', message: 'x' })).toBe(true);
    expect(refused({ code: '22023', message: 'invalid: bad patch' })).toBe(true);
    expect(refused({ message: 'owner_only: only the trip owner can remove people' })).toBe(true);
    expect(refused({ message: 'TypeError: Failed to fetch' })).toBe(false);
    expect(refused({ code: '57014', message: 'canceling statement due to statement timeout' })).toBe(false);
  });
  it('turns them into plain sentences', () => {
    expect(refusalNotice({ message: 'owner_only: only the trip owner can remove people' })).toBe('Only the trip owner can remove people.');
    expect(refusalNotice({ message: 'denied: someone else on this trip already uses the name Rey' })).toBe('Someone else on this trip already uses the name Rey.');
    expect(refusalNotice({ message: 'invalid: this trip is too big to save' })).toBe('Couldn’t save: This trip is too big to save.');
  });
});

describe('loading', () => {
  it('loads every item, even past the server\'s 1000-row pages', async () => {
    const { fakeAdmin } = await import('./fake-admin');
    const items = Array.from({ length: 2500 }, (_, i) => ({ trip_id: 't1', id: `e${String(i).padStart(4, '0')}`, kind: 'expense',
      data: { id: `e${i}`, desc: 'x', amt: 1, cur: 'PHP', paid: 'Rey', split: ['Rey'], at: i } }));
    const sb = { ...fakeAdmin({ trips: [{ id: 't1', data: { name: 'Big', members: ['Rey'] }, user_id: UID, invite_code: null }], trip_items: items,
      trip_members: [{ trip_id: 't1', user_id: UID, member_name: 'Rey', role: 'owner' }] }, { maxRows: 1000 }), channel: () => ({ on() { return this; }, subscribe() { return this; } }) };
    const st = new TripStore(sb as never, UID, 'Rey');
    await st.refresh();
    expect(st.getSnapshot().trips.t1.expenses).toHaveLength(2500);
  });
});

describe('joining (0012)', () => {
  it('a wrong or expired code says so, instead of joining a trip called "null"', async () => {
    const sb = { rpc: async () => ({ data: null, error: null }), from: () => ({}), channel: () => ({ on() { return this; }, subscribe() { return this; } }) };
    const st = new TripStore(sb as never, UID, 'Rey');
    await expect(st.join('nope', 'Rey')).rejects.toThrow(/expired or isn’t right/);
  });
  it('too many tries: a plain message', async () => {
    const sb = { rpc: async () => ({ data: null, error: { code: '42501', message: 'denied: too many wrong invite codes. Try again in an hour' } }), channel: () => ({ on() { return this; }, subscribe() { return this; } }) };
    const st = new TripStore(sb as never, UID, 'Rey');
    await expect(st.preview('x')).rejects.toThrow('Too many wrong invite codes. Try again in an hour.');
  });
});
