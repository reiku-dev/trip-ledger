import { NextResponse } from 'next/server';
import { amount, pushConfig, sendReport, sendTo } from '@/lib/push-server';
import { money, normalize, settle } from '@/lib/ledger';
import { fetchAll } from '@/lib/paginate';
import { allowPush, MAX_BODY, parseBody, readBody } from '@/lib/push-limit';

// Called by the app right after something happens on a trip. The message is built here from
// what's saved in the database, so a phone can only trigger true notifications for its own trips.
export const dynamic = 'force-dynamic';

const no = (status: number, error?: string) => NextResponse.json(error ? { ok: false, error } : { ok: false }, { status });

export async function POST(req: Request) {
  let cfg: ReturnType<typeof pushConfig>;
  try { cfg = pushConfig(); } catch { return no(500, 'bad_keys'); } // details stay in the server log, not the response
  if (!cfg) return no(501, 'not_configured');
  const { admin } = cfg;
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token || token.length > 4096) return no(401);
  const { data: u } = await admin.auth.getUser(token);
  const me = u.user?.id;
  if (!me) return no(401);
  const raw = await readBody(req, MAX_BODY);
  if (raw === 'too_big') return no(413);
  if (raw === 'bad') return no(400);
  const b = parseBody(raw);
  if (!b) return no(400);
  if (b.event === 'test') {
    const v = await allowPush(admin, { userId: me, tripId: null, event: 'test', key: '' });
    if (!v.ok) return no(v.status, v.error);
    // A sample notification to your own phones, so you can see what they look like.
    const r = await sendReport(admin, [me], { title: 'TAIWAN TRIP', body: 'Ronna added Bubble tea · ₱180 (this is a test notification)', url: '/profile', tag: 'test' });
    return NextResponse.json({ ok: true, ...r });
  }

  const [{ data: trip }, { data: members }] = await Promise.all([
    admin.from('trips').select('id, data').eq('id', b.tripId).maybeSingle(),
    admin.from('trip_members').select('user_id, member_name, display_name').eq('trip_id', b.tripId),
  ]);
  const ms = members ?? [];
  const mine = ms.find(m => m.user_id === me);
  if (!trip || !mine) return no(403);
  // Only after we know the caller is on the trip, so strangers can't fill the log.
  const v = await allowPush(admin, { userId: me, tripId: b.tripId, event: b.event, key: b.itemId || b.member || b.userId || '' });
  if (!v.ok) return no(v.status, v.error);
  const tripName = String((trip.data as { name?: string })?.name || 'your trip');
  const actor = mine.member_name || (mine.display_name || 'Someone').split(' ')[0];
  const url = `/trip?id=${encodeURIComponent(b.tripId)}`;
  const byName = (n: string) => ms.filter(m => m.member_name === n).map(m => m.user_id);
  const item = async () => (b.itemId ? (await admin.from('trip_items').select('kind, data, created_by').eq('trip_id', b.tripId).eq('id', b.itemId).maybeSingle()).data : null);
  // "X added …" and "X says they paid you" only come from the person who did it.
  const mineItem = (it: { created_by?: string | null; data: unknown }) =>
    it.created_by === me || (!!mine.member_name && (it.data as { by?: string })?.by === mine.member_name);

  let to: string[] = [], title = tripName, body = '', tag: string | undefined;
  if (b.event === 'expense') {
    const it = await item();
    const e = it?.kind === 'expense' ? (it.data as { desc: string; amt: number; cur: string }) : null;
    if (!e) return no(404, 'not_found');
    if (!mineItem(it!)) return no(403);
    to = ms.map(m => m.user_id).filter(id => id !== me);
    body = `${actor} added ${e.desc} · ${amount(e.amt, e.cur)}`;
    tag = `exp-${b.tripId}`;
  } else if (b.event === 'payment-pending' || b.event === 'payment-confirmed') {
    const it = await item();
    const p = it?.kind === 'payment' ? (it.data as { from: string; to: string; amt: number; cur: string; pending?: boolean }) : null;
    if (!p) return no(404, 'not_found');
    if (b.event === 'payment-pending') {
      if (!p.pending) return NextResponse.json({ ok: true, sent: 0 });
      if (!mineItem(it!) && p.from !== mine.member_name) return no(403);
      to = byName(p.to); title = 'Payment to confirm';
      body = `${p.from} says they paid you ${amount(p.amt, p.cur)} for ${tripName}. Check your bank or e-wallet, then tap to confirm.`;
    } else {
      if (p.pending || mine.member_name !== p.to) return NextResponse.json({ ok: true, sent: 0 });
      to = byName(p.from); title = 'Payment confirmed';
      body = `${p.to} confirmed your ${amount(p.amt, p.cur)} payment for ${tripName}.`;
    }
  } else if (b.event === 'remind') {
    // A nudge from the person who's owed. The amount comes from the saved trip, so it can't be made up.
    if (!b.member || !mine.member_name) return no(400);
    const items = await fetchAll<{ kind: string; data: unknown }>((a, z) => admin.from('trip_items').select('kind, data').eq('trip_id', b.tripId).in('kind', ['expense', 'payment']).order('id').range(a, z));
    const T = normalize({ ...(trip.data as object), id: b.tripId, expenses: (items ?? []).filter(i => i.kind === 'expense').map(i => i.data), payments: (items ?? []).filter(i => i.kind === 'payment').map(i => i.data) });
    const owed = settle(T).find(([f, t]) => f === b.member && t === mine.member_name);
    if (!owed) return NextResponse.json({ ok: true, sent: 0 });
    to = byName(b.member); title = 'Payment reminder';
    body = `${actor} sent a friendly reminder: you owe ${money(T, owed[2] / 100, T.view)} for ${tripName}. Tap to pay.`;
    tag = `remind-${b.tripId}-${mine.member_name}`; // a new reminder replaces the old one instead of piling up
  } else if (b.event === 'buddy-added') {
    if (!b.userId || !ms.some(m => m.user_id === b.userId)) return no(400);
    to = [b.userId]; title = 'You’re on a new trip';
    body = `${actor} added you to ${tripName}.`;
  }
  to = to.filter(id => id !== me);
  const sent = await sendTo(admin, to, { title, body, url, tag });
  return NextResponse.json({ ok: true, sent });
}
