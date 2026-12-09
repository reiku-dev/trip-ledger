import { NextResponse } from 'next/server';

// Daily pesos per 1 unit of `cur`, for the converter's chart. European Central Bank reference rates via Frankfurter
// (free, no key). The ECB doesn't publish every currency (e.g. TWD, VND): those get 404 and the app shows no chart.
const DAYS: Record<string, number> = { '1w': 7, '1m': 31, '6m': 183, '1y': 366 };

export async function GET(request: Request) {
  const u = new URL(request.url);
  const cur = (u.searchParams.get('cur') || '').toUpperCase();
  const span = u.searchParams.get('span') || '1m';
  if (!/^[A-Z]{3}$/.test(cur) || cur === 'PHP' || !DAYS[span]) return NextResponse.json({ error: 'Bad request' }, { status: 400 });
  const from = new Date(Date.now() - DAYS[span] * 864e5).toISOString().slice(0, 10);
  try {
    const res = await fetch(`https://api.frankfurter.dev/v1/${from}..?base=${cur}&symbols=PHP`, { next: { revalidate: 21600 } });
    if (!res.ok) return NextResponse.json({ error: 'No history for this currency' }, { status: 404 });
    const j = (await res.json()) as { rates?: Record<string, { PHP?: number }> };
    const points = Object.entries(j.rates ?? {}).filter(([, v]) => typeof v?.PHP === 'number').map(([d, v]) => [d, v.PHP!] as [string, number]).sort((a, b) => a[0].localeCompare(b[0]));
    if (!points.length) return NextResponse.json({ error: 'No history for this currency' }, { status: 404 });
    return NextResponse.json({ points, source: 'European Central Bank via Frankfurter' }, { headers: { 'Cache-Control': 'public, s-maxage=21600' } });
  } catch {
    return NextResponse.json({ error: 'History not available right now' }, { status: 502 });
  }
}
