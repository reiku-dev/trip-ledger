// What the app really sends must pass 0011's checks: a full trip's details (new trip, and the direct-update
// fallback), every kind of patch, and items made by normalize().
import { beforeAll, describe, expect, it } from 'vitest';
import { normalize, tripMeta } from '../../lib/ledger';
import { makePatch } from '../../lib/store';
import { Sim } from './supabase-sim';

const REY = '11111111-1111-1111-1111-111111111111';
const full = () => normalize({
  id: 'tx', name: 'Japan + Korea', country: 'Japan', countryCode: 'JP', places: ['Tokyo'], startDate: '2026-12-20', endDate: '2026-12-28',
  cur: 'JPY', sym: '¥', rate: 0.37, more: [{ code: 'KR', cur: 'KRW', sym: '₩', rate: 0.042, places: ['Seoul'] }], members: ['Rey', 'Ronna'], me: 'Rey',
  presence: { Ronna: { from: '2026-12-22', to: '' } }, budget: 50000, budgetCur: 'PHP', cover: 'trips/tx/cover-a.jpg',
  checklist: [{ id: 'c1', text: 'Passport', done: false }], fund: { holder: 'Rey', target: 2000, cur: 'PHP' },
  plan: [{ id: 'p1', date: '2026-12-20', time: '09:00', title: 'Shibuya' }], journal: { '2026-12-20': { note: 'Day one', mood: '😀' } },
  flights: [{ id: 'f1', airline: '5J', number: '5J 5054', from: 'MNL', to: 'NRT', date: '2026-12-20', dep: '06:00', who: ['Rey'] }],
  expenses: [{ id: 'e1', desc: 'Ramen', amt: 1200, cur: 'JPY', paid: 'Rey', split: ['Rey', 'Ronna'], by: 'Rey', at: 1 }],
} as never);

describe('app payloads vs 0011 checks', () => {
  let s: Sim;
  beforeAll(async () => {
    s = await Sim.create();
    await s.admin(`insert into auth.users values ($1)`, [REY]);
  }, 60000);

  it('a new trip with every field filled is accepted', async () => {
    const meta = tripMeta(full());
    expect(await s.tryAs({ uid: REY }, `insert into trips (id, user_id, data) values ('tx', $1, $2)`, [REY, JSON.stringify(meta)])).toBe('');
    expect(await s.tryAs({ uid: REY }, `insert into trip_members (trip_id, user_id, role, member_name) values ('tx', $1, 'owner', 'Rey')`, [REY])).toBe('');
  });
  it('the whole-trip fallback update is accepted', async () => {
    const meta = { ...tripMeta(full()), name: 'Renamed', fund: null };
    expect(await s.tryAs({ uid: REY }, `update trips set data = $1 where id = 'tx'`, [JSON.stringify(meta)])).toBe('');
  });
  it('patches the app makes are accepted', async () => {
    const a = tripMeta(full()) as unknown as Record<string, unknown>;
    const b = structuredClone(a) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    b.name = 'Patched'; b.plan = [...b.plan, { id: 'p2', title: 'Myeongdong' }]; b.checklist = []; b.journal = { '2026-12-21': { note: 'x' } };
    b.flights[0].dep = '07:00'; b.presence = {}; b.more = []; b.budget = 0;
    const p = makePatch(a, b)!;
    expect(await s.tryAs({ uid: REY }, `select patch_trip('tx', $1)`, [JSON.stringify(p)])).toBe('');
    const [{ data }] = await s.admin<{ data: Record<string, unknown> }>(`select data from trips where id='tx'`);
    expect(data.name).toBe('Patched');
  });
  it('trip details never carry the invite expiry, and only carry fundOwnerOnly once it is set', async () => {
    const m = tripMeta(normalize({ ...full(), inviteExpires: '2026-12-30T00:00:00Z' } as never)) as unknown as Record<string, unknown>;
    expect('inviteExpires' in m).toBe(false);
    expect('fundOwnerOnly' in m).toBe(false);
    const on = tripMeta(normalize({ ...full(), fundOwnerOnly: true } as never)) as unknown as Record<string, unknown>;
    expect(on.fundOwnerOnly).toBe(true);
    expect(await s.tryAs({ uid: REY }, `select patch_trip('tx', $1)`, [JSON.stringify({ set: { fundOwnerOnly: true } })])).toBe('');
  });
  it('items as normalize() makes them are accepted', async () => {
    const T = full();
    for (const [kind, x] of [['expense', T.expenses[0]]] as const) {
      expect(await s.tryAs({ uid: REY }, `insert into trip_items (trip_id, id, kind, data) values ('tx', $1, $2, $3)`, [x.id, kind, JSON.stringify(x)])).toBe('');
    }
  });
});

describe('stays (0013)', () => {
  it('before 0013 a trip without stays still saves; after it, stays save and merge', async () => {
    const s = await Sim.create('0012');
    await s.admin(`insert into auth.users values ($1)`, [REY]);
    const T = full();
    expect(await s.tryAs({ uid: REY }, `insert into trips (id, user_id, data) values ('tx', $1, $2)`, [REY, JSON.stringify(tripMeta(T))])).toBe('');
    const withStay = normalize({ ...T, stays: [{ id: 's1', name: 'Hotel Gracery', checkIn: '2026-12-20', checkOut: '2026-12-24', ref: 'ABC123' }] } as never);
    const p = makePatch(tripMeta(T) as never, tripMeta(withStay) as never)!;
    expect(await s.tryAs({ uid: REY }, `select patch_trip('tx', $1)`, [JSON.stringify(p)])).toMatch(/stays can't be saved/);
    await s.migrate('0013_stays.sql'); await s.migrate('0013_stays.sql');
    expect(await s.tryAs({ uid: REY }, `select patch_trip('tx', $1)`, [JSON.stringify(p)])).toBe('');
    const two = normalize({ ...withStay, stays: [...withStay.stays, { id: 's2', name: 'Airbnb Osaka', checkIn: '2026-12-24', checkOut: '2026-12-28' }] } as never);
    const p2 = makePatch(tripMeta(withStay) as never, tripMeta(two) as never)!;
    expect(p2.lists.stays.upd.map(x => x.id)).toEqual(['s2']);
    expect(await s.tryAs({ uid: REY }, `select patch_trip('tx', $1)`, [JSON.stringify(p2)])).toBe('');
    const gone = makePatch(tripMeta(two) as never, tripMeta(T) as never)!; // every stay deleted
    expect(gone.lists.stays.del.sort()).toEqual(['s1', 's2']);
    await s.as({ uid: REY }, `select patch_trip('tx', $1)`, [JSON.stringify(gone)]);
    expect((await s.admin<{ n: number }>(`select jsonb_array_length(data->'stays') n from trips where id='tx'`))[0].n).toBe(0);
  }, 60000);
});

describe('saved places, notes, category budgets (0014)', () => {
  it('save after 0014, including clearing notes and budgets; refused before it', async () => {
    const s = await Sim.create('0013');
    await s.admin(`insert into auth.users values ($1)`, [REY]);
    const T = full();
    await s.as({ uid: REY }, `insert into trips (id, user_id, data) values ('tx', $1, $2)`, [REY, JSON.stringify(tripMeta(T))]);
    const T2 = normalize({ ...T, notes: 'Bring adaptors', catBudgets: { food: 15000, nope: 3 }, saved: [{ id: 'v1', name: 'Ichiran Shibuya', kind: 'eat' }] } as never);
    expect(T2.catBudgets).toEqual({ food: 15000 });
    const p = makePatch(tripMeta(T) as never, tripMeta(T2) as never)!;
    expect(await s.tryAs({ uid: REY }, `select patch_trip('tx', $1)`, [JSON.stringify(p)])).toMatch(/can't be saved|only plan/);
    await s.migrate('0014_places_notes_budgets.sql'); await s.migrate('0014_places_notes_budgets.sql');
    expect(await s.tryAs({ uid: REY }, `select patch_trip('tx', $1)`, [JSON.stringify(p)])).toBe('');
    const cleared = makePatch(tripMeta(T2) as never, tripMeta(T) as never)!;
    expect(await s.tryAs({ uid: REY }, `select patch_trip('tx', $1)`, [JSON.stringify(cleared)])).toBe('');
    const [{ data }] = await s.admin<{ data: Record<string, unknown> }>(`select data from trips where id='tx'`);
    expect(normalize({ ...data, id: 'tx' } as never).notes).toBe('');
    expect(normalize({ ...data, id: 'tx' } as never).catBudgets).toEqual({});
    expect(normalize({ ...data, id: 'tx' } as never).saved).toEqual([]);
    expect(await s.tryAs({ uid: REY }, `select patch_trip('tx', $1)`, [JSON.stringify({ set: { catBudgets: { food: 'lots' } } })])).toMatch(/category budgets/);
    expect(await s.tryAs({ uid: REY }, `select patch_trip('tx', $1)`, [JSON.stringify({ set: { notes: 'x'.repeat(5001) } })])).toMatch(/notes must be/);
  }, 60000);
});
