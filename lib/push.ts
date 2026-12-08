// Phone side of notifications: turning them on or off, and telling the server something happened.
import type { SupabaseClient } from '@supabase/supabase-js';

// Pasted keys often pick up spaces, line breaks, quotes or backticks: keep only the key itself.
const KEY = (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '').replace(/[^A-Za-z0-9_\-+/=]/g, '').replace(/=+$/, '');
export const pushReady = () => !!KEY;
export const pushSupported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

function keyBytes(b64: string) {
  const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, c => c.charCodeAt(0)) as Uint8Array<ArrayBuffer>;
}

export async function pushState(): Promise<'on' | 'off' | 'blocked' | 'unsupported'> {
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

export async function enablePush(sb: SupabaseClient) {
  if (!pushSupported() || !KEY) throw new Error('This phone or browser can’t get notifications.');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Notifications are blocked. Allow them in your browser’s site settings.');
  const reg = await navigator.serviceWorker.ready;
  let bytes: Uint8Array<ArrayBuffer>;
  try { bytes = keyBytes(KEY); } catch { bytes = new Uint8Array(); }
  // A public key is 65 bytes starting with 4 (87 characters). The private key is shorter (43).
  if (bytes.length !== 65 || bytes[0] !== 4) {
    throw new Error(KEY.length === 43
      ? 'The key in Vercel is the PRIVATE key. NEXT_PUBLIC_VAPID_PUBLIC_KEY needs the public one (87 characters, starts with B).'
      : `The public key in Vercel looks wrong (${KEY.length} characters, should be 87 and start with B). Paste it again, then redeploy.`);
  }
  const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes }));
  const j = sub.toJSON();
  const { error } = await sb.from('push_subs').upsert({ endpoint: sub.endpoint, p256dh: j.keys?.p256dh, auth: j.keys?.auth }, { onConflict: 'endpoint' });
  if (error) throw new Error(/push_subs|does not exist|PGRST205/.test(error.message) ? 'Run 0007_push.sql in Supabase first.' : error.message);
}

export async function disablePush(sb: SupabaseClient) {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await sb.from('push_subs').delete().eq('endpoint', sub.endpoint);
  await sub.unsubscribe();
}

type Event = { event: 'expense' | 'payment-pending' | 'payment-confirmed' | 'buddy-added' | 'remind'; tripId: string; itemId?: string; userId?: string; member?: string };

/** Ask the server to send a sample notification to this account's phones. */
export async function sendTest(sb: SupabaseClient) {
  await resave(sb).catch(() => {});
  const { data } = await sb.auth.getSession();
  const r = await fetch('/api/push', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${data.session?.access_token || ''}` }, body: JSON.stringify({ event: 'test' }) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 501) throw new Error('VAPID_PRIVATE_KEY or SUPABASE_SERVICE_ROLE_KEY is missing in Vercel, or it needs a redeploy.');
  if (j.error === 'bad_keys') throw new Error(`The notification keys in Vercel don’t match: ${j.detail}`);
  if (!r.ok) throw new Error(`Couldn’t send the test (error ${r.status}).`);
  if (j.dbError) throw new Error(`The server couldn’t read saved phones: ${j.dbError}. Check SUPABASE_SERVICE_ROLE_KEY in Vercel (use the service_role / secret key, not the anon key).`);
  if (!j.found) throw new Error('The server found no saved phone for you. This usually means SUPABASE_SERVICE_ROLE_KEY in Vercel is the anon/publishable key instead of the service_role / secret key.');
  if (!j.sent) throw new Error(`The phone was found, but sending failed: ${j.errors?.[0] || 'unknown error'}. If it says 403, the VAPID keys in Vercel aren’t a matching pair.`);
}

/** Save this phone's push address again (e.g. after it was saved before 0007 ran). */
export async function resave(sb: SupabaseClient) {
  if (!pushSupported() || Notification.permission !== 'granted') return;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  const j = sub.toJSON();
  await sb.from('push_subs').upsert({ endpoint: sub.endpoint, p256dh: j.keys?.p256dh, auth: j.keys?.auth }, { onConflict: 'endpoint' });
}

/** Tell the trip's other people. Waits for the change to reach the server first; never throws. */
export async function ping(sb: SupabaseClient | null, flush: (() => Promise<void>) | undefined, e: Event) {
  if (!sb || !KEY) return;
  try {
    await flush?.();
    const { data } = await sb.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return;
    await fetch('/api/push', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(e), keepalive: true });
  } catch { /* offline: no notification, the change itself still syncs */ }
}
