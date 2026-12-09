// 0012: invite limits and expiry, payment confirmation, owner-only fund, hidden payment details, change history.
import { beforeAll, describe, expect, it } from 'vitest';
import { Sim } from './supabase-sim';

const REY = '11111111-1111-1111-1111-111111111111'; // owner
const RONNA = '22222222-2222-2222-2222-222222222222';
const JED = '33333333-3333-3333-3333-333333333333';
const OUT = '44444444-4444-4444-4444-444444444444';
const rey = { uid: REY }, ronna = { uid: RONNA }, jed = { uid: JED }, out = { uid: OUT };

async function seed(s: Sim) {
  await s.admin(`insert into auth.users values ($1), ($2), ($3), ($4)`, [REY, RONNA, JED, OUT]);
  await s.admin(`insert into trips (id, user_id, data, invite_code) values ('t1', $1, $2, 'old-link')`, [REY, JSON.stringify({ name: 'Taiwan', members: ['Rey', 'Ronna', 'Jed', 'Kim'], fund: { holder: 'Rey', target: 0, cur: 'PHP' } })]);
  await s.admin(`insert into trip_members (trip_id, user_id, member_name, role, pay) values
    ('t1', $1, 'Rey', 'owner', '{"provider":"BPI","number":"0012345"}'), ('t1', $2, 'Ronna', 'member', '{"provider":"GCash","number":"0917"}'), ('t1', $3, 'Jed', 'member', null)`, [REY, RONNA, JED]);
}
const pay = (o: object) => JSON.stringify({ amt: 100, cur: 'PHP', fund: false, ...o });
const upsert = (s: Sim, who: { uid: string }, id: string, data: string) =>
  s.tryAs(who, `insert into trip_items (trip_id, id, kind, data) values ('t1', $1, 'payment', $2) on conflict (trip_id, id) do update set data = excluded.data`, [id, data]);

describe('0012', () => {
  let s: Sim;
  beforeAll(async () => { s = await Sim.create(); await seed(s); }, 60000);

  describe('invite links', () => {
    it('links made before 0012 keep working', async () => {
      expect((await s.as<{ r: { id: string } }>(out, `select trip_preview('old-link') as r`))[0].r.id).toBe('t1');
    });
    it('expired links stop working and count as a wrong code', async () => {
      await s.as(rey, `update trips set invite_code='new-link', invite_expires_at = now() - interval '1 minute' where id='t1'`);
      expect(await s.as(out, `select trip_preview('new-link') as r`)).toEqual([{ r: null }]);
      expect(await s.as(out, `select join_trip('new-link') as t`)).toEqual([{ t: null }]);
      await s.as(rey, `update trips set invite_expires_at = now() + interval '14 days' where id='t1'`);
      expect(await s.as(out, `select join_trip('new-link') as t`)).toEqual([{ t: 't1' }]);
      await s.admin(`delete from trip_members where user_id=$1`, [OUT]);
    });
    it('only the owner sets the expiry', async () => {
      expect(await s.tryAs(ronna, `update trips set invite_expires_at = null where id='t1'`)).toMatch(/owner_only/);
    });
    it('10 wrong codes an hour, then even a right code is refused', async () => {
      await s.admin(`delete from join_attempts`);
      for (let i = 0; i < 10; i++) expect(await s.as(out, `select join_trip($1) as t`, [`guess${i}`])).toEqual([{ t: null }]);
      expect(await s.tryAs(out, `select join_trip('new-link')`)).toMatch(/too many wrong invite codes/);
      expect(await s.tryAs(out, `select trip_preview('new-link')`)).toMatch(/too many/);
      expect(await s.tryAs(jed, `select trip_preview('new-link')`)).toBe(''); // other accounts aren't affected
      await s.admin(`update join_attempts set at = now() - interval '2 hours'`);
      expect(await s.as(out, `select join_trip('new-link') as t`)).toEqual([{ t: 't1' }]);
      await s.admin(`delete from trip_members where user_id=$1`, [OUT]);
    });
    it('the attempt log is server-only', async () => {
      expect(await s.tryAs(out, `select * from join_attempts`)).toMatch(/permission denied/);
      expect(await s.tryAs(out, `delete from join_attempts`)).toMatch(/permission denied/);
    });
  });

  describe('payments need the receiver\'s OK', () => {
    it('a payment to someone with an account must start as waiting', async () => {
      expect(await upsert(s, ronna, 'p1', pay({ from: 'Ronna', to: 'Rey', by: 'Ronna', pending: false }))).toMatch(/Rey needs to confirm/);
      expect(await upsert(s, jed, 'p1', pay({ from: 'Ronna', to: 'Rey', by: 'Jed', pending: false }))).toMatch(/Rey needs to confirm/);
      expect(await upsert(s, ronna, 'p1', pay({ from: 'Ronna', to: 'Rey', by: 'Ronna', pending: true }))).toBe('');
    });
    it('only the receiver or the owner confirms it', async () => {
      expect(await upsert(s, ronna, 'p1', pay({ from: 'Ronna', to: 'Rey', by: 'Ronna', pending: false }))).toMatch(/needs to confirm/);
      expect(await upsert(s, rey, 'p1', pay({ from: 'Ronna', to: 'Rey', by: 'Ronna', pending: false }))).toBe('');
      expect(await upsert(s, ronna, 'p2', pay({ from: 'Ronna', to: 'Jed', by: 'Ronna', pending: true }))).toBe('');
      expect(await upsert(s, jed, 'p2', pay({ from: 'Ronna', to: 'Jed', by: 'Ronna', pending: false }))).toBe(''); // Jed is the receiver
    });
    it('changing the amount of a confirmed payment needs a new OK; other details don\'t', async () => {
      expect(await upsert(s, ronna, 'p1', pay({ from: 'Ronna', to: 'Rey', by: 'Ronna', pending: false, amt: 999 }))).toMatch(/needs to confirm/);
      expect(await upsert(s, ronna, 'p1', pay({ from: 'Ronna', to: 'Rey', by: 'Ronna', pending: false, ref: 'GCash 123' }))).toBe('');
      expect(await upsert(s, ronna, 'p1', pay({ from: 'Ronna', to: 'Rey', by: 'Ronna', pending: true, amt: 999 }))).toBe('');
    });
    it('payments to people without an account, and your own receipts, need no OK', async () => {
      expect(await upsert(s, ronna, 'p3', pay({ from: 'Ronna', to: 'Kim', by: 'Ronna', pending: false }))).toBe('');
      expect(await upsert(s, ronna, 'p4', pay({ from: 'Jed', to: 'Ronna', by: 'Ronna', pending: false }))).toBe('');
    });
  });

  describe('owner-only common fund', () => {
    const patch = (who: { uid: string }, p: object) => s.tryAs(who, `select patch_trip('t1', $1)`, [JSON.stringify(p)]);
    it('only the owner turns the setting on or off', async () => {
      expect(await patch(ronna, { set: { fundOwnerOnly: true } })).toMatch(/owner_only/);
      expect(await patch(rey, { set: { fundOwnerOnly: 'yes' } })).toMatch(/true or false/);
      expect(await patch(rey, { set: { fundOwnerOnly: true } })).toBe('');
    });
    it('when on, others can\'t change or turn off the fund', async () => {
      expect(await patch(ronna, { set: { fund: { holder: 'Ronna', target: 0, cur: 'PHP' } } })).toMatch(/only the trip owner can change the common fund/);
      expect(await patch(ronna, { set: { fund: null } })).toMatch(/owner_only/);
      expect(await s.tryAs(ronna, `select sync_fund_items('t1', 'Rey')`)).toMatch(/owner_only/);
      expect(await patch(ronna, { set: { name: 'Still editable' } })).toBe('');
      expect(await patch(rey, { set: { fund: { holder: 'Ronna', target: 500, cur: 'PHP' } } })).toBe('');
      expect(await s.tryAs(rey, `select sync_fund_items('t1', 'Rey')`)).toBe('');
    });
    it('when off, anyone on the trip can manage it as before', async () => {
      await patch(rey, { set: { fundOwnerOnly: false } });
      expect(await patch(ronna, { set: { fund: { holder: 'Jed', target: 0, cur: 'PHP' } } })).toBe('');
    });
  });

  describe('payment details', () => {
    it('trip mates can see who is on the trip, but not payment details', async () => {
      expect(await s.as(jed, `select member_name from trip_members where trip_id='t1' order by member_name`)).toHaveLength(3);
      expect(await s.tryAs(jed, `select pay from trip_members where trip_id='t1'`)).toMatch(/permission denied/);
      expect(await s.tryAs(jed, `select * from trip_members`)).toMatch(/permission denied/);
    });
    it('you still read and change your own', async () => {
      expect(await s.as(ronna, `select * from my_pay_rows()`)).toEqual([{ trip_id: 't1', pay: { provider: 'GCash', number: '0917' } }]);
      expect(await s.tryAs(ronna, `update trip_members set pay='{"provider":"Maya","number":"0918"}' where trip_id='t1' and user_id=$1`, [RONNA])).toBe('');
    });
    it('payment QR files: only yours are readable', async () => {
      await s.admin(`insert into storage.objects (bucket_id, name, owner_id) values ('trip-media', $1, $2)`, [`users/${RONNA}/qr.jpg`, RONNA]);
      expect(await s.as(ronna, `select name from storage.objects where name like 'users/%'`)).toHaveLength(1);
      expect(await s.as(jed, `select name from storage.objects where name like 'users/%'`)).toHaveLength(0);
    });
  });

  describe('change history', () => {
    it('records adds, edits and deletes with who did them', async () => {
      await s.admin(`delete from item_history`);
      await s.as(ronna, `insert into trip_items (trip_id, id, kind, data) values ('t1', 'e9', 'expense', '{"desc":"Dinner","amt":600,"cur":"PHP","paid":"Ronna","by":"Ronna","split":["Rey","Ronna"]}')`);
      await s.as(ronna, `update trip_items set data = data || '{"amt":650}' where trip_id='t1' and id='e9'`);
      await s.as(ronna, `update trip_items set data = data || '{"note":"x"}' where trip_id='t1' and id='e9'`); // nothing shown changed
      await s.as(ronna, `delete from trip_items where trip_id='t1' and id='e9'`);
      await s.as(ronna, `insert into trip_items (trip_id, id, kind, data) values ('t1', 'c1', 'comment', '{"by":"Ronna","text":"hi"}')`); // comments aren't logged
      const h = await s.as<{ action: string; user_id: string; before: { amt: number } | null; after: { amt: number } | null }>(rey, `select action, user_id, before, after from item_history order by id`);
      expect(h.map(x => [x.action, x.user_id, x.before?.amt ?? null, x.after?.amt ?? null])).toEqual([
        ['add', RONNA, null, 600], ['edit', RONNA, 600, 650], ['delete', RONNA, 650, null]]);
    });
    it('only the trip owner can read it; nobody can write it', async () => {
      expect(await s.as(ronna, `select * from item_history`)).toHaveLength(0);
      expect(await s.as(out, `select * from item_history`)).toHaveLength(0);
      expect(await s.tryAs(rey, `insert into item_history (trip_id, item_id, kind, action) values ('t1','x','expense','add')`)).toMatch(/permission denied/);
      expect(await s.tryAs(rey, `delete from item_history`)).toMatch(/permission denied/);
    });
    it('goes away with the trip', async () => {
      await s.as(rey, `delete from trips where id='t1'`);
      expect(await s.admin(`select * from item_history`)).toHaveLength(0);
    });
  });
});

describe('0012 on top of a database that already has data', () => {
  it('runs twice without errors and keeps every row', async () => {
    const s = await Sim.create('0011');
    await seed(s);
    const before = await s.admin(`select count(*)::int n from trip_members`);
    await s.migrate('0012_trust_features.sql');
    await s.migrate('0012_trust_features.sql');
    expect(await s.admin(`select count(*)::int n from trip_members`)).toEqual(before);
    expect(await s.admin(`select pay from trip_members where user_id=$1`, [RONNA])).toEqual([{ pay: { provider: 'GCash', number: '0917' } }]);
  }, 60000);
});
