// Rate limits for /api/push, kept in the push_events table (0011; only the server can read or write it).
import type { SupabaseClient } from '@supabase/supabase-js';

export type PushEvent = 'expense' | 'payment-pending' | 'payment-confirmed' | 'buddy-added' | 'remind' | 'test';
export const PUSH_EVENTS: readonly PushEvent[] = ['expense', 'payment-pending', 'payment-confirmed', 'buddy-added', 'remind', 'test'];

/**
 * Read a request body of at most `max` bytes, stopping as soon as it's over (no matter what Content-Length says).
 * Returns the text, or 'too_big' / 'bad' (unreadable or not UTF-8).
 */
export async function readBody(req: Request, max: number): Promise<string | 'too_big' | 'bad'> {
  const len = req.headers.get('content-length');
  if (len !== null && (!/^\d+$/.test(len) || Number(len) > max)) return 'too_big';
  if (!req.body) return '';
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) { await reader.cancel().catch(() => {}); return 'too_big'; }
      chunks.push(value);
    }
  } catch { return 'bad'; }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { all.set(c, at); at += c.byteLength; }
  try { return new TextDecoder('utf-8', { fatal: true }).decode(all); } catch { return 'bad'; }
}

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

export type Verdict = { ok: true } | { ok: false; status: 429 | 503; error: string };

/**
 * Check the limits and log the event in one locked database call (push_allow, 0015), so requests sent at the same
 * time can't all pass. Any database problem, including 0015 not being run yet, refuses the notification (fail closed).
 */
export async function allowPush(admin: SupabaseClient, e: { userId: string; tripId: string | null; event: PushEvent; key: string }): Promise<Verdict> {
  const rule = SAME[e.event];
  const { data, error } = await admin.rpc('push_allow', {
    p_user: e.userId, p_trip: e.tripId, p_event: e.event, p_key: e.key,
    p_user_max: PER_USER.max, p_user_window_s: PER_USER.windowMs / 1000, p_same_max: rule.max, p_same_window_s: rule.windowMs / 1000,
  });
  if (error) return { ok: false, status: 503, error: 'unavailable' };
  if (data === 'ok') return { ok: true };
  if (data === 'rate_limited') return { ok: false, status: 429, error: 'rate_limited' };
  return { ok: false, status: 503, error: 'unavailable' };
}

/** Called by the daily cron: the log only needs the last day. */
export async function prunePushEvents(admin: SupabaseClient, now = Date.now()) {
  const { error } = await admin.from('push_events').delete().lt('at', new Date(now - 2 * 864e5).toISOString());
  return error ? -1 : 1;
}
