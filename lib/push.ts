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

type Event = { event: 'expense' | 'payment-pending' | 'payment-confirmed' | 'buddy-added'; tripId: string; itemId?: string; userId?: string };

/** Ask the server to send a sample notification to this account's phones. */
export async function sendTest(sb: SupabaseClient) {
  const { data } = await sb.auth.getSession();
  const r = await fetch('/api/push', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${data.session?.access_token || ''}` }, body: JSON.stringify({ event: 'test' }) });
  if (r.status === 501) throw new Error('The server keys aren’t set in Vercel yet (VAPID_PRIVATE_KEY and SUPABASE_SERVICE_ROLE_KEY), or it needs a redeploy.');
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('Couldn’t send the test. Try again in a minute.');
  if (!j.sent) throw new Error('Sent, but no phone was found. Turn notifications off and on again on this phone.');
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
