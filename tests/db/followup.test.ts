// 0015: the trip roster can't be replaced by non-owners; renames go through rename_member; push_allow is atomic and server-only.
import { beforeAll, describe, expect, it } from 'vitest';
import { Sim } from './supabase-sim';

const REY = '11111111-1111-1111-1111-111111111111'; // owner
const RONNA = '22222222-2222-2222-2222-222222222222';
const JED = '33333333-3333-3333-3333-333333333333';
const rey = { uid: REY }, ronna = { uid: RONNA };
const BASE = { name: 'Taiwan', members: ['Rey', 'Ronna', 'Jed', 'Kim', 'Kim'], fund: { holder: 'Kim', target: 0, cur: 'PHP' },
  flights: [{ id: 'f1', who: ['Kim', 'Rey'] }], presence: { Kim: { from: '2026-12-20' } }, saved: [{ id: 'v1', name: 'Ichiran', by: 'Kim' }] };

async function fresh(upTo?: string) {
  const s = await Sim.create(upTo);
  await s.admin(`insert into auth.users values ($1), ($2), ($3)`, [REY, RONNA, JED]);
  await s.admin(`insert into trips (id, user_id, data) values ('t1', $1, $2)`, [REY, JSON.stringify(BASE)]);
  await s.admin(`insert into trip_members (trip_id, user_id, member_name, role) values ('t1', $1, 'Rey', 'owner'), ('t1', $2, 'Ronna', 'member'), ('t1', $3, 'Jed', 'member')`, [REY, RONNA, JED]);
  await s.admin(`insert into trip_items (trip_id, id, kind, data, created_by) values ('t1', 'e1', 'expense', '{"by":"Kim","paid":"Kim","split":["Kim","Rey"]}', $1)`, [REY]);
  return s;
}
const members = async (s: Sim) => ((await s.admin<{ m: string[] }>(`select data->'members' m from trips where id='t1'`))[0].m);
const setMembers = (s: Sim, who: { uid: string }, m: string[]) => s.tryAs(who, `select patch_trip('t1', $1)`, [JSON.stringify({ set: { members: m } })]);
const direct = (s: Sim, who: { uid: string }, m: string[]) => s.tryAs(who, `update trips set data = jsonb_set(data, '{members}', $1) where id='t1'`, [JSON.stringify(m)]);

describe('before 0015: a non-owner could swap someone out', () => {
  it('same-count replacement went through', async () => {
    const s = await fresh('0014');
    expect(await setMembers(s, ronna, ['Rey', 'Ronna', 'Jed', 'Kim', 'Mallory'])).toBe('');
  }, 60000);
});

describe('0015 roster guard', () => {
  let s: Sim;
  beforeAll(async () => { s = await fresh(); }, 60000);

  it('refuses same-count replacement (patch and direct update)', async () => {
    expect(await setMembers(s, ronna, ['Rey', 'Ronna', 'Jed', 'Kim', 'Mallory'])).toMatch(/remove or replace people/);
    expect(await direct(s, ronna, ['Mallory', 'Ronna', 'Jed', 'Kim', 'Kim'])).toMatch(/remove or replace people/);
  });
  it('refuses deletion', async () => {
    expect(await setMembers(s, ronna, ['Rey', 'Ronna', 'Jed', 'Kim'])).toMatch(/remove or replace people/);
    expect(await setMembers(s, ronna, [])).toMatch(/remove or replace people/);
  });
  it('counts duplicates: losing one of two "Kim" is refused, even with something added', async () => {
    expect(await setMembers(s, ronna, ['Rey', 'Ronna', 'Jed', 'Kim', 'Ana', 'Bo'])).toMatch(/remove or replace people/);
  });
  it('allows additions, reordering and extra duplicates', async () => {
    expect(await setMembers(s, ronna, ['Kim', 'Rey', 'Ronna', 'Jed', 'Kim', 'Ana'])).toBe('');
    expect(await direct(s, ronna, ['Kim', 'Rey', 'Ronna', 'Jed', 'Kim', 'Ana', 'Ana'])).toBe('');
    expect(await members(s)).toEqual(['Kim', 'Rey', 'Ronna', 'Jed', 'Kim', 'Ana', 'Ana']);
  });
  it('the owner can still replace and remove', async () => {
    expect(await setMembers(s, rey, ['Rey', 'Ronna', 'Jed', 'Kim', 'Kim', 'Bo'])).toBe('');
    expect(await setMembers(s, rey, ['Rey', 'Ronna', 'Jed', 'Kim', 'Kim'])).toBe('');
  });
  it('other trip edits by non-owners still work', async () => {
    expect(await s.tryAs(ronna, `select patch_trip('t1', $1)`, [JSON.stringify({ set: { name: 'Taiwan 2027' } })])).toBe('');
  });
});

describe('0015 rename_member also renames the trip details', () => {
  let s: Sim;
  beforeAll(async () => { s = await fresh(); }, 60000);

  it('a non-owner renames a person without an account everywhere', async () => {
    expect(await s.tryAs(ronna, `select rename_member('t1', 'Rey', 'X')`)).toMatch(/only Rey can change/);
    await s.admin(`update trips set data = jsonb_set(data, '{members}', '["Rey","Ronna","Jed","Kim"]') where id='t1'`);
    expect(await s.tryAs(ronna, `select rename_member('t1', 'Kim', 'Kimmy')`)).toBe('');
    const [{ d }] = await s.admin<{ d: typeof BASE }>(`select data d from trips where id='t1'`);
    expect(d.members).toEqual(['Rey', 'Ronna', 'Jed', 'Kimmy']);
    expect(d.fund.holder).toBe('Kimmy');
    expect(d.flights[0].who).toEqual(['Kimmy', 'Rey']);
    expect(Object.keys(d.presence)).toEqual(['Kimmy']);
    expect(d.saved[0].by).toBe('Kimmy');
    expect((await s.admin<{ d: { paid: string } }>(`select data d from trip_items where id='e1'`))[0].d.paid).toBe('Kimmy');
  });
  it('refuses a name someone on the roster already has', async () => {
    expect(await s.tryAs(ronna, `select rename_member('t1', 'Kimmy', 'jed')`)).toMatch(/already uses the name/); // linked account
    await s.admin(`update trips set data = jsonb_set(data, '{members}', '["Rey","Ronna","Jed","Kimmy","Bo"]') where id='t1'`);
    expect(await s.tryAs(ronna, `select rename_member('t1', 'Kimmy', 'bo')`)).toMatch(/already someone called bo/); // no account
    await s.admin(`update trips set data = jsonb_set(data, '{members}', '["Rey","Ronna","Jed","Kimmy"]') where id='t1'`);
  });
  it('works when an older app already renamed the roster (owner did it)', async () => {
    await s.admin(`update trips set data = jsonb_set(data, '{members}', '["Rey","Ronna","Jed","Kim2"]') where id='t1'`);
    expect(await s.tryAs(ronna, `select rename_member('t1', 'Kimmy', 'Kim2')`)).toBe('');
  });
  it('the guard flag doesn\'t outlive the rename', async () => {
    await s.as(ronna, `select rename_member('t1', 'Kim2', 'Kim3')`);
    expect(await setMembers(s, ronna, ['Rey', 'Ronna', 'Jed', 'Zed'])).toMatch(/remove or replace people/);
  });
});

describe('0015 push_allow', () => {
  let s: Sim;
  beforeAll(async () => { s = await fresh(); }, 60000);
  const allow = (uid: string, ev: string, key: string, same = 1) => s.as<{ r: string }>({ uid: null, role: 'service_role' },
    `select push_allow($1, 't1', $2, $3, 3, 600, $4, 600) r`, [uid, ev, key, same]).then(r => r[0].r);

  it('only the server can call it; the log stays server-only', async () => {
    expect(await s.tryAs(ronna, `select push_allow($1, 't1', 'test', '', 30, 600, 3, 600)`, [RONNA])).toMatch(/permission denied/);
    expect(await s.tryAs({ uid: null }, `select push_allow($1, 't1', 'test', '', 30, 600, 3, 600)`, [RONNA])).toMatch(/permission denied/);
    expect(await s.tryAs(ronna, `select * from push_events`)).toMatch(/permission denied/);
  });
  it('same event and key: once per window; refused calls are not logged', async () => {
    expect(await allow(RONNA, 'remind', 'Rey')).toBe('ok');
    expect(await allow(RONNA, 'remind', 'Rey')).toBe('rate_limited');
    expect(await allow(RONNA, 'remind', 'Jed')).toBe('ok');
    expect(await s.admin(`select count(*)::int n from push_events where user_id=$1`, [RONNA])).toEqual([{ n: 2 }]);
  });
  it('per account total', async () => {
    expect(await allow(RONNA, 'expense', 'e1')).toBe('ok'); // 3rd
    expect(await allow(RONNA, 'expense', 'e2')).toBe('rate_limited');
    expect(await allow(JED, 'expense', 'e2')).toBe('ok');
  });
  it('takes a per-account lock before counting (so parallel calls queue up)', async () => {
    const [{ src }] = await s.admin<{ src: string }>(`select prosrc src from pg_proc where proname='push_allow'`);
    expect(src.indexOf('pg_advisory_xact_lock')).toBeGreaterThan(-1);
    expect(src.indexOf('pg_advisory_xact_lock')).toBeLessThan(src.indexOf('count(*)'));
  });
  it('rejects bad input', async () => {
    expect(await s.tryAs({ uid: null, role: 'service_role' }, `select push_allow($1, 't1', $2, '', 3, 600, 1, 600)`, [RONNA, 'x'.repeat(41)])).toMatch(/bad push event/);
  });
});
