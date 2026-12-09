import { describe, expect, it } from 'vitest';
import { cleanupPhotos } from '../lib/cleanup-server';

const DAY = 864e5, NOW = Date.parse('2026-12-08T12:00:00Z');
const at = (msAgo: number) => new Date(NOW - msAgo).toISOString();

/** A tiny fake of the Supabase admin client: storage, a few tables and auth users. */
function fake(files: Record<string, string>, db: { trips: Record<string, unknown>; items: { trip_id: string; kind: string; data: unknown }[]; profiles: Record<string, unknown>; users: string[] }) {
  const removed: string[] = [];
  const storage = {
    from: () => ({
      list: async (prefix: string) => {
        const pre = prefix ? prefix + '/' : '';
        const seen = new Map<string, { name: string; id: string | null; created_at?: string }>();
        for (const [p, t] of Object.entries(files)) {
          if (!p.startsWith(pre) || removed.includes(p)) continue;
          const rest = p.slice(pre.length), [head, ...more] = rest.split('/');
          seen.set(head, more.length ? { name: head, id: null } : { name: head, id: 'x', created_at: t });
        }
        return { data: [...seen.values()], error: null };
      },
      remove: async (paths: string[]) => { removed.push(...paths); return { error: null }; },
    }),
  };
  const table = (name: string) => {
    const q: { eq?: [string, string]; range?: [number, number] } = {};
    const api = {
      select: () => api,
      order: () => api,
      range: (a: number, z: number) => { q.range = [a, z]; return api; },
      eq: (k: string, v: string) => { q.eq = [k, v]; return api; },
      in: () => api,
      maybeSingle: async () => {
        const id = q.eq![1];
        if (name === 'trips') return { data: id in db.trips ? { data: db.trips[id] } : null, error: null };
        return { data: id in db.profiles ? { data: db.profiles[id] } : null, error: null };
      },
      then: (r: (v: unknown) => void) => r({ data: db.items.filter(i => i.trip_id === q.eq![1]).slice(...(q.range ? [q.range[0], Math.min(q.range[1] + 1, q.range[0] + 1000)] : [0, 1000])), error: null }), // the server sends 1000 rows at most
    };
    return api;
  };
  const admin = {
    storage, from: table,
    auth: { admin: { getUserById: async (id: string) => (db.users.includes(id) ? { data: { user: { id } }, error: null } : { data: { user: null }, error: { message: 'User not found' } }) } },
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { admin: admin as any, removed };
}

describe('photo cleanup', () => {
  it('removes photos nothing uses, keeps the rest', async () => {
    const { admin, removed } = fake({
      'trips/t1/cover-new.jpg': at(3 * DAY),
      'trips/t1/cover-old.jpg': at(9 * DAY),                // replaced cover
      'trips/t1/receipts/e1-a.jpg': at(5 * DAY),            // in use
      'trips/t1/receipts/e2-a.jpg': at(5 * DAY),            // expense deleted
      'trips/t1/receipts/e3-a.jpg': at(2 * 36e5),           // just uploaded: keep for now
      'trips/t1/proofs/p1-a.jpg': at(5 * DAY),              // in use
      'trips/gone/cover-a.jpg': at(1 * 36e5),               // trip deleted: goes even if new
      'trips/gone/receipts/x.jpg': at(5 * DAY),
      'users/u1/gcash-new.jpg': at(5 * DAY),
      'users/u1/gcash-old.jpg': at(9 * DAY),                // replaced QR
      'users/u2/gcash-a.jpg': at(5 * DAY),                  // account deleted
    }, {
      trips: { t1: { cover: 'trips/t1/cover-new.jpg' } },
      items: [
        { trip_id: 't1', kind: 'expense', data: { receipt: 'trips/t1/receipts/e1-a.jpg' } },
        { trip_id: 't1', kind: 'payment', data: { proof: 'trips/t1/proofs/p1-a.jpg' } },
      ],
      profiles: { u1: { gcash: { qr: 'users/u1/gcash-new.jpg' } } },
      users: ['u1'],
    });
    const n = await cleanupPhotos(admin, NOW);
    expect(removed.sort()).toEqual([
      'trips/gone/cover-a.jpg', 'trips/gone/receipts/x.jpg',
      'trips/t1/cover-old.jpg', 'trips/t1/receipts/e2-a.jpg',
      'users/u1/gcash-old.jpg', 'users/u2/gcash-a.jpg',
    ]);
    expect(n).toBe(6);
  });

  it('keeps photos of trips with more than 1000 items (the server sends 1000 rows at a time)', async () => {
    const items = Array.from({ length: 1500 }, (_, i) => ({ trip_id: 't1', kind: 'expense', data: { receipt: `trips/t1/receipts/e${i}.jpg` } }));
    const { admin, removed } = fake({ 'trips/t1/receipts/e1400.jpg': at(5 * DAY), 'trips/t1/receipts/unused.jpg': at(5 * DAY) },
      { trips: { t1: {} }, items, profiles: {}, users: [] });
    await cleanupPhotos(admin, NOW);
    expect(removed).toEqual(['trips/t1/receipts/unused.jpg']);
  });

  it('keeps ticket photos of plan items', async () => {
    const { admin, removed } = fake({ 'trips/t1/tickets/p1-a.jpg': at(5 * DAY), 'trips/t1/tickets/old.jpg': at(5 * DAY) },
      { trips: { t1: { plan: [{ id: 'p1', ticket: 'trips/t1/tickets/p1-a.jpg' }] } }, items: [], profiles: {}, users: [] });
    await cleanupPhotos(admin, NOW);
    expect(removed).toEqual(['trips/t1/tickets/old.jpg']);
  });
});
