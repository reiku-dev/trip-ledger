// Rate limits for /api/push, kept in the push_events table (0011; only the server can read or write it).
import type { SupabaseClient } from '@supabase/supabase-js';

export type PushEvent = 'expense' | 'payment-pending' | 'payment-confirmed' | 'buddy-added' | 'remind' | 'test';
export const PUSH_EVENTS: readonly PushEvent[] = ['expense', 'payment-pending', 'payment-confirmed', 'buddy-added', 'remind', 'test'];

export type PushBody = { event: PushEvent; tripId: string; itemId?: string; userId?: string; member?: string };

export const MAX_BODY = 2048;
const str = (v: unknown, max: number) => typeof v === 'string' && v.length > 0 && v.length <= max;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The request body, checked: known event, short ids, nothing else used. */
export function parseBody(raw: string): PushBody | null {
  if (raw.length > MAX_BODY) return null;
  let b: Record<string, unknown>;
  try { b = JSON.parse(raw); } catch { return null; }
  if (!b || typeof b !== 'object' || !PUSH_EVENTS.includes(b.event as PushEvent)) return null;
  const event = b.event as PushEvent;
  if (event === 'test') return { event, tripId: '' };
  if (!str(b.tripId, 64)) return null;
  const out: PushBody = { event, tripId: b.tripId as string };
  if (event === 'expense' || event === 'payment-pending' || event === 'payment-confirmed') { if (!str(b.itemId, 64)) return null; out.itemId = b.itemId as string; }
  if (event === 'remind') { if (!str(b.member, 40)) return null; out.member = b.member as string; }
  if (event === 'buddy-added') { if (!str(b.userId, 36) || !UUID.test(b.userId as string)) return null; out.userId = b.userId as string; }
  return out;
}

const MIN = 60_000;
/** Everything one account can trigger in 10 minutes. */
export const PER_USER = { max: 30, windowMs: 10 * MIN };
/** The same notification again (same event and subject): how often at most. */
export const SAME: Record<PushEvent, { max: number; windowMs: number }> = {
  expense: { max: 1, windowMs: 10 * MIN },
  'payment-pending': { max: 1, windowMs: 10 * MIN },
  'payment-confirmed': { max: 1, windowMs: 10 * MIN },
  'buddy-added': { max: 1, windowMs: 60 * MIN },
  remind: { max: 1, windowMs: 12 * 60 * MIN }, // the Remind button allows one every 12 hours
  test: { max: 3, windowMs: 10 * MIN },
};

export type Verdict = { ok: true; logged: boolean } | { ok: false; status: 429 | 503; error: string };

const missingTable = (e: { code?: string; message?: string }) =>
  e.code === '42P01' || e.code === 'PGRST205' || /does not exist|could not find the table/i.test(e.message || '');

/**
 * Check the limits and, if allowed, log the event.
 * If push_events doesn't exist yet (0011 not run) the call is allowed, so notifications keep working;
 * any other database error refuses it.
 */
export async function allowPush(admin: SupabaseClient, e: { userId: string; tripId: string | null; event: PushEvent; key: string }, now = Date.now()): Promise<Verdict> {
  const since = (ms: number) => new Date(now - ms).toISOString();
  const all = await admin.from('push_events').select('id', { count: 'exact', head: true }).eq('user_id', e.userId).gte('at', since(PER_USER.windowMs));
  if (all.error) return missingTable(all.error) ? { ok: true, logged: false } : { ok: false, status: 503, error: 'unavailable' };
  if ((all.count ?? 0) >= PER_USER.max) return { ok: false, status: 429, error: 'rate_limited' };
  const rule = SAME[e.event];
  const same = await admin.from('push_events').select('id', { count: 'exact', head: true })
    .eq('user_id', e.userId).eq('event', e.event).eq('key', e.key).gte('at', since(rule.windowMs));
  if (same.error) return { ok: false, status: 503, error: 'unavailable' };
  if ((same.count ?? 0) >= rule.max) return { ok: false, status: 429, error: 'rate_limited' };
  const ins = await admin.from('push_events').insert({ user_id: e.userId, trip_id: e.tripId, event: e.event, key: e.key, at: new Date(now).toISOString() });
  if (ins.error) return { ok: false, status: 503, error: 'unavailable' };
  return { ok: true, logged: true };
}

/** Called by the daily cron: the log only needs the last day. */
export async function prunePushEvents(admin: SupabaseClient, now = Date.now()) {
  const { error } = await admin.from('push_events').delete().lt('at', new Date(now - 2 * 864e5).toISOString());
  return error ? (missingTable(error) ? 0 : -1) : 1;
}
