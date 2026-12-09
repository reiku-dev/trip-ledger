// Authorization tests against the real migrations (0001-0011; 0012 has its own file), with Row Level Security enforced.
// Each rule is checked both ways: what must still work, and what must be refused.
import { beforeAll, describe, expect, it } from 'vitest';
import { Sim } from './supabase-sim';

const REY = '11111111-1111-1111-1111-111111111111'; // owner of t1
const RONNA = '22222222-2222-2222-2222-222222222222'; // member of t1
const JED = '33333333-3333-3333-3333-333333333333'; // member of t1
const OUT = '44444444-4444-4444-4444-444444444444'; // not on t1; owns t2
const rey = { uid: REY }, ronna = { uid: RONNA }, jed = { uid: JED }, out = { uid: OUT }, anon = { uid: null };

const TRIP = { id: 't1', name: 'Taiwan', members: ['Rey', 'Ronna', 'Jed', 'Kim'], cur: 'TWD', rate: 1.8, plan: [], flights: [], checklist: [], fund: { holder: 'Rey', target: 0, cur: 'PHP' } };
const exp = (o: Record<string, unknown>) => ({ desc: 'x', amt: 100, cur: 'PHP', split: ['Rey', 'Ronna'], payers: {}, vals: {}, items: [], ...o });

async function seed(s: Sim) {
  await s.admin(`insert into auth.users values ($1), ($2), ($3), ($4)`, [REY, RONNA, JED, OUT]);
  await s.admin(`insert into trips (id, user_id, data, invite_code) values ('t1', $1, $2, 'inv-t1'), ('t2', $3, '{"name":"Other"}', 'inv-t2')`, [REY, JSON.stringify(TRIP), OUT]);
  await s.admin(`insert into trip_members (trip_id, user_id, member_name, role) values
    ('t1', $1, 'Rey', 'owner'), ('t1', $2, 'Ronna', 'member'), ('t1', $3, 'Jed', 'member'), ('t2', $4, 'Out', 'owner')`, [REY, RONNA, JED, OUT]);
  const items: [string, string, object, string][] = [
    ['e1', 'expense', exp({ by: 'Rey', paid: 'Rey' }), REY],
    ['e2', 'expense', exp({ by: 'Ronna', paid: 'Jed', split: ['Jed', 'Kim'], payers: { Kim: 50 }, vals: { Kim: 1 }, items: [{ who: ['Kim', 'Jed'] }] }), RONNA],
    ['e3', 'expense', exp({ paid: 'Kim' }), REY], // older expense without "by"
    ['e4', 'expense', exp({ by: 'Jed', paid: 'Jed', payers: { Ronna: 40, Jed: 60 } }), JED],
    ['f1', 'expense', exp({ by: 'Rey', paid: 'Rey', fromFund: true }), REY],
    ['p1', 'payment', { by: 'Jed', from: 'Jed', to: 'Rey', amt: 10, fund: false }, JED],
    ['p2', 'payment', { by: 'Jed', from: 'Ronna', to: 'Rey', amt: 20, pending: true, fund: false }, JED],
    ['p3', 'payment', { by: 'Kim', from: 'Kim', to: 'Rey', amt: 30, fund: true }, REY],
    ['c1', 'comment', { by: 'Jed', exp: 'e1', text: 'hi' }, JED],
  ];
  for (const [id, kind, data, by] of items) await s.admin(`insert into trip_items (trip_id, id, kind, data, created_by) values ('t1', $1, $2, $3, $4)`, [id, kind, JSON.stringify(data), by]);
}
const item = async (s: Sim, id: string) => (await s.admin<{ data: Record<string, unknown> }>(`select data from trip_items where trip_id='t1' and id=$1`, [id]))[0]?.data;
// What the app does for every item write: an upsert.
const upsert = (s: Sim, who: { uid: string | null }, id: string, kind: string, data: object, trip = 't1') =>
  s.tryAs(who, `insert into trip_items (trip_id, id, kind, data) values ($1, $2, $3, $4) on conflict (trip_id, id) do update set data = excluded.data, updated_at = now()`, [trip, id, kind, JSON.stringify(data)]);

describe('before 0011: the reported holes are real', () => {
  let s: Sim;
  beforeAll(async () => { s = await Sim.create('0010'); await seed(s); }, 60000);

  it('anyone could move their trip_members row to another trip and read it', async () => {
    expect(await s.as(out, `select id from trips where id='t1'`)).toHaveLength(0);
    // With a filter, the SELECT policy happens to block it; an unfiltered PATCH /rest/v1/trip_members does not.
    expect(await s.tryAs(out, `update trip_members set trip_id='t1' where trip_id='t2' and user_id=$1`, [OUT])).toMatch(/row-level security/);
    expect(await s.tryAs(out, `update trip_members set trip_id='t1'`)).toBe('');
    expect(await s.as(out, `select id from trips where id='t1'`)).toHaveLength(1);
  });
  it('a member could make themselves owner and take a linked name', async () => {
    expect(await s.tryAs(ronna, `update trip_members set role='owner', member_name='Rey' where trip_id='t1' and user_id=$1`, [RONNA])).toBe('');
  });
  it('any member could rewrite anyone\'s expense', async () => {
    expect(await upsert(s, jed, 'e1', 'expense', exp({ by: 'Rey', paid: 'Rey', amt: 999999 }))).toBe('');
    expect((await item(s, 'e1')).amt).toBe(999999);
  });
});

describe('after 0011', () => {
  let s: Sim;
  beforeAll(async () => { s = await Sim.create('0011'); await seed(s); }, 60000);

  describe('trip_members', () => {
    it('refuses moving a row to another trip', async () => {
      expect(await s.tryAs(out, `update trip_members set trip_id='t1' where trip_id='t2' and user_id=$1`, [OUT])).toMatch(/permission denied/);
      expect(await s.tryAs(out, `update trip_members set trip_id='t1'`)).toMatch(/permission denied/);
      expect(await s.as(out, `select id from trips where id='t1'`)).toHaveLength(0);
    });
    it('refuses changing role or user_id', async () => {
      expect(await s.tryAs(ronna, `update trip_members set role='owner' where trip_id='t1' and user_id=$1`, [RONNA])).toMatch(/permission denied/);
      expect(await s.tryAs(ronna, `update trip_members set user_id=$2 where trip_id='t1' and user_id=$1`, [RONNA, OUT])).toMatch(/permission denied/);
    });
    it('refuses taking a name another account uses (any case)', async () => {
      expect(await s.tryAs(ronna, `update trip_members set member_name='Rey' where trip_id='t1' and user_id=$1`, [RONNA])).toMatch(/already uses the name/);
      expect(await s.tryAs(ronna, `update trip_members set member_name='jed' where trip_id='t1' and user_id=$1`, [RONNA])).toMatch(/already uses the name/);
    });
    it('refuses editing someone else\'s row (silently: no rows match)', async () => {
      expect(await s.as(ronna, `update trip_members set display_name='x' where trip_id='t1' and user_id=$1 returning user_id`, [JED])).toHaveLength(0);
    });
    it('refuses adding yourself to a trip you don\'t own without the invite', async () => {
      expect(await s.tryAs(ronna, `insert into trip_members (trip_id, user_id, member_name) values ('t2', $1, 'R')`, [RONNA])).toMatch(/row-level security/);
    });
    it('refuses oversized payment details', async () => {
      expect(await s.tryAs(ronna, `update trip_members set pay=$2 where trip_id='t1' and user_id=$1`, [RONNA, JSON.stringify({ n: 'x'.repeat(5000) })])).toMatch(/too long/);
    });
    it('still lets you change your own name, display name and payment details', async () => {
      expect(await s.tryAs(ronna, `update trip_members set member_name='Ronna', display_name='Ronna D', pay='{"provider":"GCash"}' where trip_id='t1' and user_id=$1`, [RONNA])).toBe('');
    });
    it('still lets people join with an invite and pick a free name, but not a taken one', async () => {
      expect(await s.as(out, `select join_trip('inv-t1', 'Out Person') as t`)).toEqual([{ t: 't1' }]);
      expect(await s.tryAs(out, `update trip_members set member_name='Ronna' where trip_id='t1' and user_id=$1`, [OUT])).toMatch(/already uses/);
      expect(await s.tryAs(out, `update trip_members set member_name='Kim2' where trip_id='t1' and user_id=$1`, [OUT])).toBe('');
      await s.admin(`delete from trip_members where trip_id='t1' and user_id=$1`, [OUT]); // reset
    });
  });

  describe('trip_items: editing', () => {
    it('refuses editing someone else\'s expense', async () => {
      expect(await upsert(s, ronna, 'e1', 'expense', exp({ by: 'Rey', paid: 'Rey', amt: 1 }))).toMatch(/row-level security/);
      expect(await s.as(ronna, `update trip_items set data = data || '{"amt":1}' where trip_id='t1' and id='e1' returning id`)).toHaveLength(0);
      expect((await item(s, 'e1')).amt).toBe(100);
    });
    it('refuses a payment you are not part of, and a comment you did not write', async () => {
      expect(await upsert(s, ronna, 'p1', 'payment', { by: 'Jed', from: 'Jed', to: 'Rey', amt: 1 })).toMatch(/row-level security/);
      expect(await upsert(s, ronna, 'c1', 'comment', { by: 'Jed', exp: 'e1', text: 'edited' })).toMatch(/row-level security/);
    });
    it('refuses people outside the trip', async () => {
      expect(await upsert(s, out, 'e3', 'expense', exp({ paid: 'Kim', amt: 5 }))).toMatch(/row-level security/);
      expect(await s.as(out, `select id from trip_items where trip_id='t1'`)).toHaveLength(0);
    });
    it('refuses changing who added it, moving it, or changing its kind', async () => {
      expect(await upsert(s, ronna, 'e2', 'expense', exp({ by: 'Rey', paid: 'Jed' }))).toMatch(/who added an item/);
      expect(await upsert(s, ronna, 'e2', 'expense', exp({ by: 'Kim', paid: 'Jed' }))).toMatch(/who added an item/);
      expect(await s.tryAs(ronna, `update trip_items set data = data || '{"by":""}' where trip_id='t1' and id='e2'`)).toMatch(/who added an item/);
      expect(await s.tryAs(ronna, `update trip_items set trip_id='t2' where trip_id='t1' and id='e2'`)).toMatch(/denied|row-level/);
      expect(await s.tryAs(ronna, `update trip_items set kind='payment' where trip_id='t1' and id='e2'`)).toMatch(/denied/);
      expect(await s.tryAs(ronna, `update trip_items set created_by=$1 where trip_id='t1' and id='e2'`, [REY])).toMatch(/denied/);
    });
    it('refuses oversized items', async () => {
      expect(await upsert(s, ronna, 'big', 'expense', exp({ by: 'Ronna', paid: 'Ronna', desc: 'x'.repeat(70000) }))).toMatch(/too big/);
    });
    it('allows: whoever added it, the payer, people who chipped in, and older rows without "by"', async () => {
      expect(await upsert(s, ronna, 'e2', 'expense', exp({ by: 'Ronna', paid: 'Jed', amt: 120 }))).toBe(''); // added it
      expect(await upsert(s, jed, 'e2', 'expense', exp({ by: 'Ronna', paid: 'Jed', amt: 130 }))).toBe(''); // paid it
      expect(await upsert(s, ronna, 'e4', 'expense', exp({ by: 'Jed', paid: 'Jed', payers: { Ronna: 40, Jed: 60 }, amt: 101 }))).toBe(''); // chipped in
      expect(await upsert(s, ronna, 'e3', 'expense', exp({ paid: 'Kim', amt: 7 }))).toBe(''); // no "by"
      expect((await item(s, 'e2')).amt).toBe(130);
    });
    it('allows the people in a payment to confirm it', async () => {
      expect(await upsert(s, rey, 'p2', 'payment', { by: 'Jed', from: 'Ronna', to: 'Rey', amt: 20, pending: false })).toBe('');
      expect(await upsert(s, ronna, 'p2', 'payment', { by: 'Jed', from: 'Ronna', to: 'Rey', amt: 20, pending: false, ref: 'r' })).toBe('');
    });
    it('allows the owner to edit anything, including "by"', async () => {
      expect(await upsert(s, rey, 'c1', 'comment', { by: 'Jed', exp: 'e1', text: 'owner edit' })).toBe('');
      expect(await upsert(s, rey, 'e4', 'expense', exp({ by: 'Rey', paid: 'Jed' }))).toBe('');
      await s.admin(`update trip_items set data = jsonb_set(data, '{by}', '"Jed"') where id='e4'`);
    });
    it('allows re-sending your own row (a retry after a lost response)', async () => {
      expect(await upsert(s, jed, 'c1', 'comment', { by: 'Jed', exp: 'e1', text: 'again' })).toBe('');
    });
  });

  describe('trip_items: adding and deleting', () => {
    it('refuses adding as someone else\'s linked name, or with someone else as creator', async () => {
      expect(await upsert(s, ronna, 'n1', 'expense', exp({ by: 'Rey', paid: 'Rey' }))).toMatch(/row-level security/);
      expect(await s.tryAs(ronna, `insert into trip_items (trip_id, id, kind, data, created_by) values ('t1', 'n2', 'expense', '{"by":"Ronna"}', $1)`, [REY])).toMatch(/row-level security/);
    });
    it('allows adding as yourself, with no name, or for a person without an account', async () => {
      expect(await upsert(s, ronna, 'n3', 'expense', exp({ by: 'Ronna', paid: 'Rey' }))).toBe('');
      expect(await upsert(s, ronna, 'n4', 'expense', exp({ by: '', paid: 'Kim' }))).toBe('');
      expect(await upsert(s, ronna, 'n5', 'log', { by: 'Kim', act: 'add' })).toBe('');
    });
    it('delete rules from 0009 still hold', async () => {
      expect(await s.as(ronna, `delete from trip_items where trip_id='t1' and id='e1' returning id`)).toHaveLength(0);
      expect(await s.as(ronna, `delete from trip_items where trip_id='t1' and id='n3' returning id`)).toHaveLength(1);
    });
  });

  describe('rename_member', () => {
    it('renames a name without an account everywhere, including "by"', async () => {
      await s.admin(`update trip_items set data = $1 where id='e2'`, [JSON.stringify(exp({ by: 'Ronna', paid: 'Jed', split: ['Jed', 'Kim'], payers: {}, vals: {} }))]);
      expect(await s.as(ronna, `select rename_member('t1', 'Kim', 'Kimmy') as n`)).toEqual([{ n: 5 }]); // e2, e3, p3, n4, n5
      const e2 = await item(s, 'e2');
      expect(e2.split).toEqual(['Jed', 'Kimmy']);
      expect(e2.payers).toEqual({});
      const e3 = await item(s, 'e3'), p3 = await item(s, 'p3'), n5 = await item(s, 'n5');
      expect(e3.paid).toBe('Kimmy'); expect(p3.from).toBe('Kimmy'); expect(p3.by).toBe('Kimmy'); expect(n5.by).toBe('Kimmy');
    });
    it('renames payers, vals and itemised splits', async () => {
      await s.admin(`update trip_items set data = $1 where id='e2'`, [JSON.stringify(exp({ by: 'Ronna', paid: 'Jed', split: ['Jed', 'Kimmy'], payers: { Kimmy: 50 }, vals: { Kimmy: 1 }, items: [{ who: ['Kimmy', 'Jed'] }] }))]);
      await s.as(jed, `select rename_member('t1', 'Kimmy', 'Kim')`);
      const e2 = await item(s, 'e2');
      expect(e2.payers).toEqual({ Kim: 50 }); expect(e2.vals).toEqual({ Kim: 1 }); expect(e2.items).toEqual([{ who: ['Kim', 'Jed'] }]);
    });
    it('lets you rename yourself', async () => {
      expect(await s.tryAs(ronna, `select rename_member('t1', 'Ronna', 'Ronnie')`)).toBe('');
      expect((await item(s, 'p2')).from).toBe('Ronnie');
      await s.as(ronna, `select rename_member('t1', 'Ronnie', 'Ronna')`);
    });
    it('refuses renaming someone else\'s account, taking a used name, or outsiders', async () => {
      expect(await s.tryAs(ronna, `select rename_member('t1', 'Rey', 'Boss')`)).toMatch(/only Rey can change/);
      expect(await s.tryAs(ronna, `select rename_member('t1', 'Kim', 'jed')`)).toMatch(/already uses/);
      expect(await s.tryAs(out, `select rename_member('t1', 'Kim', 'X')`)).toMatch(/not on this trip/);
      expect(await s.tryAs(anon, `select rename_member('t1', 'Kim', 'X')`)).toMatch(/permission denied/);
    });
  });

  describe('sync_fund_items', () => {
    it('moves fund payments and costs to the new holder, only as the saved fund says', async () => {
      await s.as(ronna, `select patch_trip('t1', '{"set":{"fund":{"holder":"Ronna","target":0,"cur":"PHP"}}}')`);
      expect(await s.as(ronna, `select sync_fund_items('t1', 'Rey') as n`)).toEqual([{ n: 2 }]); // p3 (fund money in) and f1 (paid from fund)
      expect((await item(s, 'f1')).paid).toBe('Ronna');
      expect((await item(s, 'p3')).to).toBe('Ronna');
      expect((await item(s, 'e1')).paid).toBe('Rey'); // not from the fund: untouched
    });
    it('does nothing when the saved fund did not change', async () => {
      expect(await s.as(jed, `select sync_fund_items('t1', 'Ronna') as n`)).toEqual([{ n: 0 }]);
      expect((await item(s, 'f1')).paid).toBe('Ronna');
    });
    it('turning the fund off clears the fund flags', async () => {
      await s.as(ronna, `select patch_trip('t1', '{"set":{"fund":null}}')`);
      expect(await s.as(ronna, `select sync_fund_items('t1', 'Ronna') as n`)).toEqual([{ n: 2 }]);
      expect((await item(s, 'f1')).fromFund).toBe(false); expect((await item(s, 'p3')).fund).toBe(false);
    });
    it('refuses outsiders', async () => {
      expect(await s.tryAs(out, `select sync_fund_items('t1', 'Rey')`)).toMatch(/not on this trip/);
    });
  });

  describe('trip details (patch_trip and direct updates)', () => {
    const patch = (who: { uid: string }, p: object) => s.tryAs(who, `select patch_trip('t1', $1)`, [JSON.stringify(p)]);
    it('allows ordinary edits', async () => {
      expect(await patch(ronna, { set: { name: 'Taiwan 2026', budget: 5000 }, lists: { plan: { upd: [{ id: 'a', title: 'Night market' }], del: [] } } })).toBe('');
    });
    it('refuses protected and unknown fields', async () => {
      for (const k of ['ownerId', 'accounts', 'inviteCode', 'expenses', 'payments', 'me', 'comments', 'log', 'user_id', 'isAdmin']) {
        expect(await patch(ronna, { set: { [k]: 'x' } })).toMatch(/can't be saved/);
      }
    });
    it('refuses wrong types and sizes', async () => {
      expect(await patch(ronna, { set: { members: 'everyone' } })).toMatch(/must be a list/);
      expect(await patch(ronna, { set: { members: [...TRIP.members, 'x'.repeat(41)] } })).toMatch(/members must be/);
      expect(await patch(ronna, { set: { budget: '100' } })).toMatch(/must be a number/);
      expect(await patch(ronna, { set: { name: 'x'.repeat(301) } })).toMatch(/short text/);
      expect(await patch(ronna, { set: { journal: { d: 'x'.repeat(1100000) } } })).toMatch(/bad patch|too big/);
    });
    it('refuses bad patch shapes and lists other than plan, flights, checklist', async () => {
      expect(await patch(ronna, { lists: { members: { upd: [], del: [] } } })).toMatch(/only plan, flights and checklist/);
      expect(await patch(ronna, { set: [] })).toMatch(/bad patch/);
      expect(await patch(ronna, { evil: {} })).toMatch(/bad patch/);
    });
    it('checks direct updates too (the app\'s fallback when patch_trip is missing)', async () => {
      expect(await s.tryAs(ronna, `update trips set data = data || '{"expenses":[]}' where id='t1'`)).toMatch(/can't be saved/);
      expect(await s.tryAs(ronna, `update trips set user_id=$1 where id='t1'`, [RONNA])).toMatch(/permission denied/);
      expect(await s.tryAs(ronna, `update trips set data = data || '{"name":"Direct"}' where id='t1'`)).toBe('');
    });
    it('keeps the owner-only rules from 0009', async () => {
      expect(await patch(ronna, { set: { members: ['Rey', 'Ronna'] } })).toMatch(/owner_only/);
      expect(await s.tryAs(ronna, `update trips set invite_code='mine' where id='t1'`)).toMatch(/owner_only/);
      expect(await patch(rey, { set: { members: ['Rey', 'Ronna', 'Jed', 'Kim'] } })).toBe('');
    });
    it('does not block trips that already hold an old field', async () => {
      await s.admin(`update trips set data = data || '{"oldField": 1}' where id='t1'`);
      expect(await patch(ronna, { set: { name: 'Still works' } })).toBe('');
    });
    it('checks new trips', async () => {
      expect(await s.tryAs(ronna, `insert into trips (id, user_id, data) values ('t3', $1, '{"name":"Mine","expenses":[]}')`, [RONNA])).toMatch(/can't be saved/);
      expect(await s.tryAs(ronna, `insert into trips (id, user_id, data) values ('t3', $1, '{"name":"Mine","members":["Ronna"]}')`, [RONNA])).toBe('');
      expect(await s.tryAs(ronna, `insert into trips (id, user_id, data) values ('t4', $1, '{"name":"Not mine"}')`, [REY])).toMatch(/row-level security/);
    });
  });

  describe('storage', () => {
    const put = (who: { uid: string }, name: string) => s.tryAs(who, `insert into storage.objects (bucket_id, name, owner, owner_id) values ('trip-media', $1, $2::uuid, $3)`, [name, who.uid, who.uid]);
    const del = (who: { uid: string | null }, name: string) => s.as(who, `delete from storage.objects where bucket_id='trip-media' and name=$1 returning name`, [name]);
    it('bucket has size and type limits', async () => {
      expect(await s.admin(`select public, file_size_limit, allowed_mime_types from storage.buckets where id='trip-media'`)).toEqual([{ public: false, file_size_limit: 5242880, allowed_mime_types: ['image/jpeg', 'image/png', 'image/webp'] }]);
    });
    it('members add and view trip photos; outsiders cannot', async () => {
      expect(await put(ronna, 'trips/t1/receipts/e2-a.jpg')).toBe('');
      expect(await put(out, 'trips/t1/receipts/x.jpg')).toMatch(/row-level security/);
      expect(await s.as(jed, `select name from storage.objects where name like 'trips/t1/%'`)).toHaveLength(1);
      expect(await s.as(out, `select name from storage.objects where name like 'trips/t1/%'`)).toHaveLength(0);
    });
    it('only the uploader or the trip owner can replace or delete a trip photo', async () => {
      expect(await s.as(jed, `update storage.objects set updated_at=now() where name='trips/t1/receipts/e2-a.jpg' returning name`)).toHaveLength(0);
      expect(await del(jed, 'trips/t1/receipts/e2-a.jpg')).toHaveLength(0);
      expect(await del(out, 'trips/t1/receipts/e2-a.jpg')).toHaveLength(0);
      expect(await del(ronna, 'trips/t1/receipts/e2-a.jpg')).toHaveLength(1);
      await put(jed, 'trips/t1/cover-b.jpg');
      expect(await del(rey, 'trips/t1/cover-b.jpg')).toHaveLength(1);
    });
    it('personal files: only you write them, trip mates read them, others cannot', async () => {
      expect(await put(ronna, `users/${RONNA}/qr.jpg`)).toBe('');
      expect(await put(ronna, `users/${JED}/qr.jpg`)).toMatch(/row-level security/);
      expect(await s.as(jed, `select name from storage.objects where name like 'users/%'`)).toHaveLength(1);
      expect(await s.as(out, `select name from storage.objects where name like 'users/%'`)).toHaveLength(0);
      expect(await del(jed, `users/${RONNA}/qr.jpg`)).toHaveLength(0);
      expect(await s.tryAs(ronna, `update storage.objects set name=$1 where name=$2`, [`users/${JED}/qr.jpg`, `users/${RONNA}/qr.jpg`])).toMatch(/row-level security/);
    });
  });

  describe('error reports', () => {
    it('stores no account id and scrubs tokens, emails and secrets', async () => {
      const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NSJ9.abcdefghijk';
      await s.as(ronna, `insert into app_errors (message, stack, page, user_id) values ($1, $2, $3, $4)`,
        [`fail for rey@example.com with ${jwt}`, `apikey=sk_live_123456 token: abcdef card 4111111111111111`, '/trip?id=t1&code=abc', RONNA]);
      const [r] = await s.admin<{ message: string; stack: string; page: string; user_id: string | null }>(`select message, stack, page, user_id from app_errors order by id desc limit 1`);
      expect(r.user_id).toBeNull();
      expect(r.message).toBe('fail for [email] with [jwt]');
      expect(r.stack).toBe('apikey=[redacted] token: [redacted] card [number]');
      expect(r.page).toBe('/trip');
    });
    it('anyone can report; nobody can read them from the app', async () => {
      expect(await s.tryAs(anon, `insert into app_errors (message) values ('from sign-in page')`)).toBe('');
      expect(await s.as(anon, `select * from app_errors`)).toHaveLength(0);
      expect(await s.as(ronna, `select * from app_errors`)).toHaveLength(0);
    });
    it('drops floods quietly', async () => {
      for (let i = 0; i < 80; i++) await s.as(anon, `insert into app_errors (message) values ($1)`, [`spam ${i}`]);
      expect(Number((await s.admin<{ n: number }>(`select count(*)::int n from app_errors where at > now() - interval '10 minutes'`))[0].n)).toBe(60);
    });
  });

  describe('push_events', () => {
    it('is server-only', async () => {
      expect(await s.tryAs(ronna, `select * from push_events`)).toMatch(/permission denied/);
      expect(await s.tryAs(ronna, `insert into push_events (user_id, event) values ($1, 'x')`, [RONNA])).toMatch(/permission denied/);
      expect(await s.tryAs({ uid: null, role: 'service_role' }, `insert into push_events (user_id, event) values ($1, 'x')`, [RONNA])).toBe('');
    });
  });
});

describe('0011 on a bucket made without limits', () => {
  it('sets the limits', async () => {
    const s = await Sim.create('0010');
    await s.admin(`update storage.buckets set file_size_limit = null, allowed_mime_types = null, public = true where id='trip-media'`);
    await s.migrate('0011_security_hardening.sql');
    expect(await s.admin(`select public, file_size_limit from storage.buckets where id='trip-media'`)).toEqual([{ public: false, file_size_limit: 5242880 }]);
  }, 60000);
});
