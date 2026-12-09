import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_KEY, SUPABASE_URL, supabaseConfigured } from '@/lib/supabase/client';
import { pushConfig, sendTo } from '@/lib/push-server';
import { instRows, money, normalize, settle } from '@/lib/ledger';
import { cleanupPhotos } from '@/lib/cleanup-server';
import { checkCronAuth } from '@/lib/cron-auth';
import { fetchAll } from '@/lib/paginate';
import { prunePushEvents } from '@/lib/push-limit';
import type { SupabaseClient } from '@supabase/supabase-js';

type Admin = SupabaseClient;
/** Every expense and payment of a trip (not just the first 1000). */
const tripItems = (admin: Admin, tripId: string) =>
  fetchAll<{ kind: string; data: unknown }>((a, z) => admin.from('trip_items').select('kind, data').eq('trip_id', tripId).in('kind', ['expense', 'payment']).order('id').range(a, z));

type TripData = { name?: string; countryCode?: string; members?: string[]; flights?: Fl[] };
type Fl = { airline?: string; number?: string; from?: string; to?: string; date?: string; dep?: string; terminal?: string; who?: string[] };
const time = (t?: string) => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };

/** Tell everyone on a flight the day before (runs with the daily cron, 9 AM Manila time). */
async function flightReminders() {
  const cfg = pushConfig();
  if (!cfg) return 0;
  const tomorrow = new Date(Date.now() + 8 * 36e5 + 864e5).toISOString().slice(0, 10); // Manila date + 1
  const trips = await fetchAll<{ id: string; data: unknown }>((a, z) => cfg.admin.from('trips').select('id, data').contains('data', { flights: [{ date: tomorrow }] }).order('id').range(a, z));
  let n = 0;
  for (const t of trips ?? []) {
    const d = t.data as TripData;
    const { data: ms } = await cfg.admin.from('trip_members').select('user_id, member_name').eq('trip_id', t.id);
    for (const f of (d.flights ?? []).filter(x => x.date === tomorrow)) {
      const names = f.who?.length ? f.who : d.members ?? [];
      const ids = (ms ?? []).filter(m => names.includes(m.member_name)).map(m => m.user_id);
      const code = [f.airline, (f.number || '').replace(new RegExp('^' + (f.airline || '#')), '')].filter(Boolean).join(' ');
      n += await sendTo(cfg.admin, ids, {
        title: `✈ Flight tomorrow: ${code || d.name}`,
        body: [`${f.from || ''} → ${f.to || ''}`, time(f.dep), f.terminal && `Terminal ${f.terminal}`].filter(Boolean).join(' · ') + (d.countryCode && d.countryCode !== 'PH' ? '. Check in online and bring your passport.' : '. Check in online and bring a valid ID.'),
        url: `/trip?id=${encodeURIComponent(t.id)}`, tag: `fl-${t.id}-${f.number}`,
      });
    }
  }
  return n;
}

/** After a trip: remind whoever still owes, 3, 10 and 24 days after it ended (installments have their own reminders). */
async function settleReminders() {
  const cfg = pushConfig();
  if (!cfg) return 0;
  const manila = (days: number) => new Date(Date.now() + 8 * 36e5 + days * 864e5).toISOString().slice(0, 10);
  const ends: Record<string, number> = { [manila(-3)]: 3, [manila(-10)]: 10, [manila(-24)]: 24 };
  const trips = await fetchAll<{ id: string; data: unknown }>((a, z) => cfg.admin.from('trips').select('id, data').in('data->>endDate', Object.keys(ends)).order('id').range(a, z));
  let n = 0;
  for (const row of trips ?? []) {
    const [items, { data: ms }] = await Promise.all([
      tripItems(cfg.admin, row.id),
      cfg.admin.from('trip_members').select('user_id, member_name').eq('trip_id', row.id),
    ]);
    const T = normalize({ ...(row.data as object), id: row.id, expenses: (items ?? []).filter(i => i.kind === 'expense').map(i => i.data), payments: (items ?? []).filter(i => i.kind === 'payment').map(i => i.data) });
    const ago = ends[T.endDate];
    for (const [f, t, c] of settle(T)) {
      if (T.expenses.some(e => e.inst && e.paid === t && e.split.includes(f))) continue;
      if (T.payments.some(p => p.pending && p.from === f && p.to === t)) continue; // already paid, waiting to be confirmed
      const ids = (ms ?? []).filter(m => m.member_name === f).map(m => m.user_id);
      if (!ids.length) continue;
      n += await sendTo(cfg.admin, ids, {
        title: `Settle up: ${T.name}`,
        body: `The trip ended ${ago} days ago. You still owe ${t} ${money(T, c / 100, T.view)}. Tap to pay.`,
        url: `/trip?id=${encodeURIComponent(row.id)}`, tag: `settle-${row.id}-${t}`,
      });
    }
  }
  return n;
}

/** Remind people the day before an installment is due, and once more when it's 3 days late. */
async function installmentReminders() {
  const cfg = pushConfig();
  if (!cfg) return 0;
  const manila = (days: number) => new Date(Date.now() + 8 * 36e5 + days * 864e5).toISOString().slice(0, 10);
  const today = manila(0), tomorrow = manila(1), late3 = manila(-3);
  // data->>inst, not data->inst: most expenses store "inst": null, which data->inst would count as set.
  const hits = await fetchAll<{ trip_id: string; id: string }>((a, z) => cfg.admin.from('trip_items').select('trip_id, id').eq('kind', 'expense').not('data->>inst', 'is', null).order('trip_id').order('id').range(a, z));
  let n = 0;
  for (const tripId of [...new Set((hits ?? []).map(h => h.trip_id as string))]) {
    const [{ data: row }, items, { data: ms }] = await Promise.all([
      cfg.admin.from('trips').select('id, data').eq('id', tripId).maybeSingle(),
      tripItems(cfg.admin, tripId),
      cfg.admin.from('trip_members').select('user_id, member_name').eq('trip_id', tripId),
    ]);
    if (!row) continue;
    const d = (row.data || {}) as Record<string, unknown>;
    const T = normalize({ ...d, id: tripId, expenses: (items ?? []).filter(i => i.kind === 'expense').map(i => i.data), payments: (items ?? []).filter(i => i.kind === 'payment').map(i => i.data) });
    for (const e of T.expenses.filter(x => x.inst)) {
      for (const r of instRows(T, e, today)) {
        if (!r.next || r.waiting > 0 || (r.next.due !== tomorrow && r.next.due !== late3)) continue;
        const ids = (ms ?? []).filter(m => m.member_name === r.who).map(m => m.user_id);
        if (!ids.length) continue;
        const late = r.next.due === late3;
        n += await sendTo(cfg.admin, ids, {
          title: late ? `Installment overdue: ${e.desc}` : `Installment due tomorrow: ${e.desc}`,
          body: `${money(T, r.next.amt / 100, e.cur)} to ${e.paid} · payment ${r.next.k + 1} of ${r.parts.length}${late ? ', was due 3 days ago' : ''}. Tap to pay.`,
          url: `/trip?id=${encodeURIComponent(tripId)}`, tag: `inst-${tripId}-${e.id}-${r.next.k}`,
        });
      }
    }
  }
  return n;
}

// Called once a day by Vercel Cron (see vercel.json) so the Supabase free-plan
// project sees regular database activity and isn't paused for inactivity.
// The query runs as an anonymous visitor, so Row Level Security returns no rows: it reads nothing private.
export const dynamic = 'force-dynamic';

// Reminders and photo cleanup can take a while.
export const maxDuration = 60;

export async function GET(request: Request) {
  // Fail closed: nothing below runs unless the request carries the cron secret.
  const auth = checkCronAuth(request.headers.get('authorization'), process.env.CRON_SECRET);
  if (!auth.ok) return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  if (!supabaseConfigured) return NextResponse.json({ ok: false, error: 'Supabase is not configured' }, { status: 500 });

  const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
  const started = Date.now();
  const { error } = await sb.from('trips').select('id').limit(1);
  const ms = Date.now() - started;
  if (error) return NextResponse.json({ ok: false, error: error.message, ms }, { status: 502 });
  const flights = await flightReminders().catch(() => -1);
  const installments = await installmentReminders().catch(() => -1);
  const settleUps = await settleReminders().catch(() => -1);
  const cfg = pushConfig();
  const photosRemoved = cfg ? await cleanupPhotos(cfg.admin).catch(() => -1) : -1;
  const pushLog = cfg ? await prunePushEvents(cfg.admin).catch(() => -1) : -1;
  return NextResponse.json({ ok: true, ms, flights, installments, settleUps, photosRemoved, pushLog, at: new Date().toISOString() });
}
