// Daily photo cleanup (server only). Deletes photos in the trip-media bucket that nothing points to any more:
// trips that were deleted, receipts and payment proofs of deleted expenses/payments, replaced cover photos
// and GCash QR codes, and everything of deleted accounts. New uploads get a day of grace, since a photo is
// uploaded a moment before the expense that uses it is saved.
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from './paginate';

const BUCKET = 'trip-media';
const GRACE_MS = 24 * 36e5;

type Obj = { path: string; at: number };

/** Every file under a folder, including subfolders. */
async function listAll(admin: SupabaseClient, prefix: string, depth = 0): Promise<Obj[]> {
  const out: Obj[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await admin.storage.from(BUCKET).list(prefix, { limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } });
    if (error) throw error;
    for (const e of data ?? []) {
      const path = prefix ? `${prefix}/${e.name}` : e.name;
      if (e.id === null) { if (depth < 4) out.push(...await listAll(admin, path, depth + 1)); }
      else out.push({ path, at: Date.parse(e.created_at || e.updated_at || '') || 0 });
    }
    if ((data ?? []).length < 1000) break;
  }
  return out;
}

/** Folder names directly under a prefix (trip ids or user ids). */
async function folders(admin: SupabaseClient, prefix: string) {
  const names: string[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await admin.storage.from(BUCKET).list(prefix, { limit: 1000, offset });
    if (error) throw error;
    names.push(...(data ?? []).filter(e => e.id === null).map(e => e.name));
    if ((data ?? []).length < 1000) break;
  }
  return names;
}

async function remove(admin: SupabaseClient, paths: string[]) {
  for (let i = 0; i < paths.length; i += 100) {
    const { error } = await admin.storage.from(BUCKET).remove(paths.slice(i, i + 100));
    if (error) throw error;
  }
  return paths.length;
}

const str = (v: unknown) => (typeof v === 'string' && v ? v : '');

/** Returns how many photos were deleted. */
export async function cleanupPhotos(admin: SupabaseClient, now = Date.now()) {
  let removed = 0;
  const old = (o: Obj) => now - o.at > GRACE_MS;

  // Trips
  for (const tripId of await folders(admin, 'trips')) {
    const files = await listAll(admin, `trips/${tripId}`);
    if (!files.length) continue;
    const { data: trip, error } = await admin.from('trips').select('data').eq('id', tripId).maybeSingle();
    if (error) continue; // don't delete anything if we can't be sure
    if (!trip) { removed += await remove(admin, files.map(f => f.path)); continue; } // trip deleted: everything goes
    const td = trip.data as { cover?: string; plan?: { ticket?: string }[] };
    const used = new Set<string>([str(td?.cover), ...(Array.isArray(td?.plan) ? td.plan.map(p => str(p?.ticket)) : [])]);
    // Every item, not just the first 1000: a photo missing from this list would be deleted.
    let items: { kind: string; data: unknown }[];
    try { items = await fetchAll((a, z) => admin.from('trip_items').select('kind, data').eq('trip_id', tripId).in('kind', ['expense', 'payment']).order('id').range(a, z)); }
    catch { continue; }
    for (const it of items) { const d = it.data as { receipt?: string; proof?: string }; used.add(str(d?.receipt)); used.add(str(d?.proof)); }
    removed += await remove(admin, files.filter(f => old(f) && !used.has(f.path)).map(f => f.path));
  }

  // People's own photos (GCash QR)
  for (const uid of await folders(admin, 'users')) {
    const files = await listAll(admin, `users/${uid}`);
    if (!files.length) continue;
    const { data: u, error } = await admin.auth.admin.getUserById(uid);
    if (error && !/not.?found/i.test(error.message)) continue;
    if (!u?.user) { removed += await remove(admin, files.map(f => f.path)); continue; } // account deleted
    const { data: prof, error: e2 } = await admin.from('profiles').select('data').eq('id', uid).maybeSingle();
    if (e2) continue;
    const qr = str((prof?.data as { gcash?: { qr?: string } })?.gcash?.qr);
    removed += await remove(admin, files.filter(f => old(f) && f.path !== qr).map(f => f.path));
  }
  return removed;
}
