import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_KEY, SUPABASE_URL, supabaseConfigured } from '@/lib/supabase/client';
import { pushConfig, sendTo } from '@/lib/push-server';

type TripData = { name?: string; countryCode?: string; members?: string[]; flights?: Fl[] };
type Fl = { airline?: string; number?: string; from?: string; to?: string; date?: string; dep?: string; terminal?: string; who?: string[] };
const time = (t?: string) => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };

/** Tell everyone on a flight the day before (runs with the daily cron, 9 AM Manila time). */
async function flightReminders() {
  const cfg = pushConfig();
  if (!cfg) return 0;
  const tomorrow = new Date(Date.now() + 8 * 36e5 + 864e5).toISOString().slice(0, 10); // Manila date + 1
  const { data: trips } = await cfg.admin.from('trips').select('id, data').contains('data', { flights: [{ date: tomorrow }] }).limit(500);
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

// Called once a day by Vercel Cron (see vercel.json) so the Supabase free-plan
// project sees regular database activity and isn't paused for inactivity.
// The query runs as an anonymous visitor, so Row Level Security returns no rows: it reads nothing private.
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  if (!supabaseConfigured) return NextResponse.json({ ok: false, error: 'Supabase is not configured' }, { status: 500 });

  const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
  const started = Date.now();
  const { error } = await sb.from('trips').select('id').limit(1);
  const ms = Date.now() - started;
  if (error) return NextResponse.json({ ok: false, error: error.message, ms }, { status: 502 });
  const flights = await flightReminders().catch(() => -1);
  return NextResponse.json({ ok: true, ms, flights, at: new Date().toISOString() });
}
