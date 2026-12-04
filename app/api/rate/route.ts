import { NextResponse } from 'next/server';

// Live exchange rate: pesos per 1 unit of `cur`. Rates by ExchangeRate-API (open access, updated daily).
export async function GET(request: Request) {
  const cur = (new URL(request.url).searchParams.get('cur') || '').toUpperCase();
  if (!/^[A-Z]{3}$/.test(cur)) return NextResponse.json({ error: 'Unknown currency' }, { status: 400 });
  if (cur === 'PHP') return NextResponse.json({ rate: 1, date: new Date().toISOString().slice(0, 10), source: 'fixed' });
  try {
    const res = await fetch(`https://open.er-api.com/v6/latest/${cur}`, { next: { revalidate: 21600 } });
    const j = await res.json();
    const rate = j?.rates?.PHP;
    if (j?.result !== 'success' || typeof rate !== 'number') throw new Error('No rate');
    const date = j.time_last_update_utc ? new Date(j.time_last_update_utc).toISOString().slice(0, 10) : '';
    return NextResponse.json({ rate, date, source: 'ExchangeRate-API' }, { headers: { 'Cache-Control': 'public, s-maxage=21600' } });
  } catch {
    return NextResponse.json({ error: 'Rate not available right now' }, { status: 502 });
  }
}
