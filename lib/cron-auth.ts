import { timingSafeEqual } from 'crypto';

export type CronAuth = { ok: true } | { ok: false; status: 401 | 500; error: string };

/**
 * Fail-closed check for the cron endpoint.
 * Vercel Cron sends `Authorization: Bearer <CRON_SECRET>` when the CRON_SECRET env var is set.
 * - CRON_SECRET missing or too short → 500 (misconfigured; nothing privileged runs)
 * - header missing or wrong → 401
 */
export function checkCronAuth(header: string | null, secret: string | undefined): CronAuth {
  if (!secret || secret.trim().length < 16) return { ok: false, status: 500, error: 'CRON_SECRET is not configured' };
  const want = Buffer.from(`Bearer ${secret}`);
  const got = Buffer.from(header ?? '');
  if (got.length !== want.length || !timingSafeEqual(got, want)) return { ok: false, status: 401, error: 'Unauthorized' };
  return { ok: true };
}
