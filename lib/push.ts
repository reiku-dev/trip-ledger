// Phone side of notifications: turning them on or off, and telling the server something happened.
import type { SupabaseClient } from '@supabase/supabase-js';

const KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '';
export const pushReady = () => !!KEY;
export const pushSupported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

function keyBytes(b64: string) {
  const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, c => c.charCodeAt(0));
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
  const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(KEY) }));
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
