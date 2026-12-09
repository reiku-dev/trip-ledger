import { NextResponse } from 'next/server';
import { pushConfig } from '@/lib/push-server';
import { fetchAll } from '@/lib/paginate';
import { payeesOf } from '@/lib/pay-server';
import { readBody } from '@/lib/push-limit';
import { normalize, type PayInfo } from '@/lib/ledger';

// Payment details (bank / e-wallet, QR) of the people you owe, for each of your trips.
// From 0012 the app can't read trip mates' payment details directly, so nobody sees more than they need to pay back.
export const dynamic = 'force-dynamic';

const no = (status: number) => NextResponse.json({ ok: false }, { status });

export async function POST(req: Request) {
  let cfg: ReturnType<typeof pushConfig>;
  try { cfg = pushConfig(); } catch { return no(500); }
  if (!cfg) return no(501);
  const { admin } = cfg;
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token || token.length > 4096) return no(401);
  const { data: u } = await admin.auth.getUser(token);
  const me = u.user?.id;
  if (!me) return no(401);
  const raw = await readBody(req, 8192);
  if (raw === 'too_big') return no(413);
  if (raw === 'bad') return no(400);
  let ids: string[];
  try { ids = (JSON.parse(raw) as { tripIds?: unknown }).tripIds as string[]; } catch { return no(400); }
  if (!Array.isArray(ids) || ids.length > 100 || ids.some(x => typeof x !== 'string' || !x || x.length > 64)) return no(400);

  // Only trips you're on.
  const { data: mine, error } = await admin.from('trip_members').select('trip_id, member_name').eq('user_id', me).in('trip_id', ids);
  if (error) return no(503);
  const pays: Record<string, Record<string, PayInfo>> = {};
  for (const m of mine ?? []) {
    if (!m.member_name) continue;
    const tripId = m.trip_id as string;
    const [{ data: trip }, items, { data: ms }] = await Promise.all([
      admin.from('trips').select('data').eq('id', tripId).maybeSingle(),
      fetchAll<{ kind: string; data: unknown }>((a, z) => admin.from('trip_items').select('kind, data').eq('trip_id', tripId).in('kind', ['expense', 'payment']).order('id').range(a, z)),
      admin.from('trip_members').select('member_name, pay').eq('trip_id', tripId),
    ]);
    if (!trip) continue;
    const T = normalize({ ...(trip.data as object), id: tripId, me: m.member_name,
      expenses: items.filter(i => i.kind === 'expense').map(i => i.data), payments: items.filter(i => i.kind === 'payment').map(i => i.data) });
    const owe = payeesOf(T, m.member_name);
    const out: Record<string, PayInfo> = {};
    for (const x of ms ?? []) {
      const p = x.pay as PayInfo | null;
      if (!x.member_name || !owe.has(x.member_name) || !p || !(p.number || p.qr)) continue;
      let qr = '';
      if (p.qr) {
        const s = await admin.storage.from('trip-media').createSignedUrl(p.qr, 3600);
        qr = s.data?.signedUrl || '';
      }
      out[x.member_name] = { name: String(p.name || ''), number: String(p.number || ''), qr, provider: String(p.provider || 'GCash') };
    }
    pays[tripId] = out;
  }
  return NextResponse.json({ ok: true, pays }, { headers: { 'Cache-Control': 'no-store' } });
}
