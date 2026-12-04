// Server side of notifications: who gets told about what, and sending through Web Push.
import webpush from 'web-push';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_URL } from './supabase/client';

export function pushConfig() {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY, service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!pub || !priv || !service || !SUPABASE_URL) return null;
  webpush.setVapidDetails('https://mytrip-ledger.vercel.app', pub, priv);
  return { admin: createClient(SUPABASE_URL, service, { auth: { persistSession: false } }) };
}

export interface Note { title: string; body: string; url: string; tag?: string }

/** Send a notification to every phone of these accounts. Dead subscriptions are removed. */
export async function sendTo(admin: SupabaseClient, userIds: string[], note: Note) {
  const ids = [...new Set(userIds)].filter(Boolean);
  if (!ids.length) return 0;
  const { data } = await admin.from('push_subs').select('endpoint, p256dh, auth').in('user_id', ids);
  let sent = 0;
  await Promise.all((data ?? []).map(async s => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(note), { TTL: 60 * 60 * 24 });
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await admin.from('push_subs').delete().eq('endpoint', s.endpoint);
    }
  }));
  return sent;
}

export const amount = (amt: number, cur: string) =>
  (cur === 'PHP' ? '₱' : cur + ' ') + Number(amt).toLocaleString('en-PH', { minimumFractionDigits: amt % 1 ? 2 : 0, maximumFractionDigits: 2 });
