'use client';

import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useApp, useFirstName, useRequireUser } from '../providers';
import { categoryTotals, conv, myStats, peso, tripDays, tripTotalPHP, tripYear, type Trip } from '@/lib/ledger';
import { countryName, flag, provinceName } from '@/lib/countries';
import { categoryOf } from '@/lib/categories';
import Avatar from '@/components/Avatar';

function wrap(trips: Trip[], home: string) {
  const countries = [...new Set(trips.map(t => t.countryCode).filter(c => c && c !== home))];
  const provinces = [...new Set(trips.filter(t => t.countryCode === 'PH').flatMap(t => t.provinces))];
  const days = trips.reduce((s, t) => s + tripDays(t), 0);
  const group = trips.reduce((s, t) => s + tripTotalPHP(t), 0);
  const mine = trips.reduce((s, t) => { const m = t.me ? myStats(t, t.me) : null; return s + (m ? conv(t, (m.own + m.grp) / 100, t.view, 'PHP') : 0); }, 0);
  const cats = new Map<string, number>();
  for (const t of trips) for (const [id, c] of categoryTotals(t)) cats.set(id, (cats.get(id) || 0) + conv(t, c / 100, t.view, 'PHP'));
  const topCat = [...cats.entries()].sort((a, b) => b[1] - a[1])[0];
  const buddies = new Map<string, number>();
  for (const t of trips) for (const m of t.members) if (m !== t.me) buddies.set(m, (buddies.get(m) || 0) + 1);
  const topBuddy = [...buddies.entries()].sort((a, b) => b[1] - a[1])[0];
  const biggest = [...trips].sort((a, b) => tripTotalPHP(b) - tripTotalPHP(a))[0];
  return { countries, provinces, days, group, mine, topCat, topBuddy, biggest };
}

export default function WrappedPage() {
  const user = useRequireUser();
  const { snap, profile, toast } = useApp();
  const first = useFirstName();
  const all = Object.values(snap.trips);
  const years = useMemo(() => [...new Set(all.map(tripYear))].sort((a, b) => b - a), [all]);
  const [year, setYear] = useState<number | null>(null);
  const y = year ?? years[0] ?? new Date().getFullYear();
  const trips = all.filter(t => tripYear(t) === y);
  const w = wrap(trips, profile.nationality);
  const card = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);

  async function share() {
    if (!card.current) return;
    setBusy(true);
    try {
      const { toBlob } = await import('html-to-image');
      const blob = await toBlob(card.current, { pixelRatio: 3, cacheBust: true });
      if (!blob) throw new Error();
      const file = new File([blob], `trip-ledger-${y}.png`, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: `My ${y} in travel` });
      else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        toast('Image saved.');
      }
    } catch (e) { if ((e as Error)?.name !== 'AbortError') toast('Couldn’t create the image. Take a screenshot instead.'); }
    setBusy(false);
  }

  if (!user) return <p className="empty center">Loading…</p>;

  return (
    <>
      <header className="topbar"><Link className="back" href="/">‹ Trips</Link>
        {years.length > 1 && (
          <select aria-label="Year" value={y} style={{ width: 'auto' }} onChange={e => setYear(+e.target.value)}>{years.map(v => <option key={v} value={v}>{v}</option>)}</select>
        )}
      </header>

      <div className="wrapped" ref={card}>
        <div className="w-top">
          <Avatar />
          <div><div className="w-kicker">Trip Ledger · Wrapped</div><div className="w-title">{first ? `${first}'s` : 'My'} {y} in travel</div></div>
        </div>
        <div className="w-flags" aria-label="Countries">{w.countries.map(c => <span key={c} title={countryName(c)}>{flag(c)}</span>)}{w.provinces.length > 0 && <span title="Philippines">{flag('PH')}</span>}</div>
        <div className="w-grid">
          <div className="w-stat big"><b>{trips.length}</b><span>trip{trips.length === 1 ? '' : 's'}</span></div>
          <div className="w-stat big"><b>{w.days}</b><span>days away</span></div>
          <div className="w-stat"><b>{w.countries.length}</b><span>{w.countries.length === 1 ? 'country' : 'countries'} abroad</span></div>
          <div className="w-stat"><b>{w.provinces.length}</b><span>PH province{w.provinces.length === 1 ? '' : 's'}</span></div>
        </div>
        <div className="w-row"><span>I spent</span><b>{peso(w.mine).replace(/\.\d\d$/, '')}</b></div>
        {w.topCat && <div className="w-row"><span>Most on</span><b>{categoryOf(w.topCat[0]).label}</b></div>}
        {w.biggest && <div className="w-row"><span>Biggest trip</span><b>{w.biggest.name}</b></div>}
        {w.topBuddy && <div className="w-row"><span>Top travel buddy</span><b>{w.topBuddy[0]}</b></div>}
        {w.provinces.length > 0 && <div className="w-places">{w.provinces.slice(0, 6).map(provinceName).join(' · ')}{w.provinces.length > 6 ? ` +${w.provinces.length - 6}` : ''}</div>}
        <div className="w-foot">mytrip-ledger.vercel.app</div>
      </div>

      {trips.length ? (
        <button type="button" className="btn mango block" disabled={busy} onClick={share}>{busy ? 'Creating image…' : 'Share as image'}</button>
      ) : <p className="empty center" style={{ paddingTop: 0 }}>No trips in {y} yet.</p>}
    </>
  );
}
