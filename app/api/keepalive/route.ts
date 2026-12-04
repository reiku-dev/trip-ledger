import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_KEY, SUPABASE_URL, supabaseConfigured } from '@/lib/supabase/client';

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
  return NextResponse.json({ ok: true, ms, at: new Date().toISOString() });
}
