'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { geoCentroid, geoDistance, geoMercator, geoPath } from 'd3-geo';
import type { FeatureCollection, Geometry, Feature } from 'geojson';
import { useApp, useFirstName, useRequireUser } from '../providers';
import { conv, myStats, peso, tripDates, tripDays, tripRange, tripTotalPHP, tripYear, type Trip } from '@/lib/ledger';
import { countryName, flag, provinceName } from '@/lib/countries';
import { categoryOf } from '@/lib/categories';
import Avatar from '@/components/Avatar';
import { flightPath, loadMap, Plane, pointOn } from '@/components/MapView';

const MANILA: [number, number] = [120.98, 14.6];
const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
const short = (n: number) => peso(n).replace(/\.\d\d$/, '');

function wrap(trips: Trip[], home: string, year: number) {
  const sorted = [...trips].sort((a, b) => (tripRange(a)?.[0] ?? 0) - (tripRange(b)?.[0] ?? 0));
  const abroad = sorted.filter(t => t.countryCode && t.countryCode !== home);
  const countries = [...new Set(abroad.map(t => t.countryCode))];
  const provinces = [...new Set(sorted.filter(t => t.countryCode === 'PH').flatMap(t => t.provinces))];
  const cities = sorted.flatMap(t => t.places.map(p => ({ p, c: t.countryCode })));
  const days = sorted.reduce((s, t) => s + tripDays(t), 0);
  const longest = [...sorted].sort((a, b) => tripDays(b) - tripDays(a))[0];

  // Days away per month (only the part of each trip inside this year).
  const months = Array(12).fill(0) as number[];
  for (const t of sorted) {
    const r = tripRange(t);
    if (!r) continue;
    for (let d = new Date(r[0]).setHours(12, 0, 0, 0); d <= new Date(r[1]).setHours(12, 0, 0, 0); d += 864e5) {
      const x = new Date(d);
      if (x.getFullYear() === year) months[x.getMonth()]++;
    }
  }

  let mine = 0;
  const cats = new Map<string, number>();
  let priciest: { desc: string; amt: number; trip: string } | null = null;
  for (const t of sorted) {
    if (!t.me) continue;
    for (const r of myStats(t, t.me).rows) {
      const v = conv(t, r.mine / 100, t.view, 'PHP');
      mine += v;
      cats.set(r.e.category, (cats.get(r.e.category) || 0) + v);
      const full = conv(t, r.e.amt, r.e.cur, 'PHP');
      if (!priciest || full > priciest.amt) priciest = { desc: r.e.desc, amt: full, trip: t.name };
    }
  }
  const catList = [...cats.entries()].filter(c => c[1] > 0).sort((a, b) => b[1] - a[1]);

  // Rank travel buddies by trips together, then by expenses shared with you.
  const buddies = new Map<string, number>();
  const sharedX = new Map<string, number>();
  for (const t of sorted) {
    for (const m of t.members) if (m !== t.me) buddies.set(m, (buddies.get(m) || 0) + 1);
    for (const e of t.expenses) if (e.split.includes(t.me)) for (const m of e.split) if (m !== t.me) sharedX.set(m, (sharedX.get(m) || 0) + 1);
  }
  const crew = [...buddies.entries()].sort((a, b) => b[1] - a[1] || (sharedX.get(b[0]) || 0) - (sharedX.get(a[0]) || 0) || a[0].localeCompare(b[0]));
  const biggest = [...sorted].sort((a, b) => tripTotalPHP(b) - tripTotalPHP(a))[0];
  const allCountries = new Set(sorted.map(t => t.countryCode || home)).size;
  return { allCountries, sorted, countries, provinces, cities, days, longest, months, mine, catList, priciest, crew, biggest };
}

type MF = Feature<Geometry> & { id: string };

/** A still map for the share card: visited places filled, flight lines from Manila. */
function MiniMap({ kind, visited, onKm }: { kind: 'world' | 'ph'; visited: string[]; onKm?: (km: number) => void }) {
  const [feats, setFeats] = useState<MF[] | null>(null);
  useEffect(() => { let ok = true; loadMap(kind).then(f => { if (ok) setFeats(f as MF[]); }).catch(() => {}); return () => { ok = false; }; }, [kind]);
  const W = 360, H = 230;
  const out = useMemo(() => {
    if (!feats) return null;
    const set = new Set(visited);
    const hits = feats.filter(f => set.has(f.id));
    let proj = geoMercator();
    if (kind === 'world') {
      // Frame Manila and every visited country, with room around them.
      const pts: [number, number][] = [MANILA, ...hits.map(f => geoCentroid(f) as [number, number])];
      const pad = pts.flatMap(([x, y]) => [[x - 14, y - 9], [x + 14, y + 9]] as [number, number][]);
      proj = proj.fitExtent([[14, 14], [W - 14, H - 14]], { type: 'MultiPoint', coordinates: pad });
    } else {
      proj = proj.fitExtent([[10, 8], [W - 10, H - 8]], { type: 'FeatureCollection', features: feats } as FeatureCollection);
    }
    const path = geoPath(proj);
    const shapes = feats.map(f => ({ id: f.id, d: path(f) || '', on: set.has(f.id) }));
    const arcs = kind === 'world' ? hits.filter(f => f.id !== 'PH').map(f => flightPath(proj(MANILA)!, proj(geoCentroid(f) as [number, number])!)) : [];
    const km = kind === 'world' ? hits.reduce((s, f) => s + geoDistance(MANILA, geoCentroid(f)) * 6371 * 2, 0) : 0;
    const o = proj(MANILA);
    return { shapes, arcs, km, o };
  }, [feats, visited, kind]);
  useEffect(() => { if (out && onKm) onKm(out.km); }, [out, onKm]);
  return (
    <svg className="w-map" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Map of places visited">
      {out?.shapes.map(s => <path key={s.id} d={s.d} className={s.on ? 'on' : ''} />)}
      {out?.arcs.map((d, i) => <g key={i}><path d={d} className="arc" /><Plane at={pointOn(d, 0.62)} size={0.55} /></g>)}
      {out?.o && kind === 'world' && <circle cx={out.o[0]} cy={out.o[1]} r={3.5} className="origin" />}
    </svg>
  );
}

type W = ReturnType<typeof wrap>;

/** The whole year on one card: what gets saved and shared. */
function Recap({ w, y, who, home, setKm, km }: { w: W; y: number; who: string; home: string; km: number; setKm?: (n: number) => void }) {
  const maxMonth = Math.max(1, ...w.months);
  return (<>
    <div className="w-top"><Avatar /><div><Brand /><div className="w-title">{who} {y} in travel</div></div></div>
    <div className="w-grid four">
      <div className="w-stat big"><b>{w.sorted.length}</b><span>trip{w.sorted.length === 1 ? '' : 's'}</span></div>
      <div className="w-stat big"><b>{w.days}</b><span>days away</span></div>
      <div className="w-stat"><b>{w.countries.length}</b><span>{w.countries.length === 1 ? 'country' : 'countries'} abroad</span></div>
      <div className="w-stat"><b>{w.provinces.length}</b><span>PH province{w.provinces.length === 1 ? '' : 's'}</span></div>
    </div>
    {w.countries.length
      ? <MiniMap kind="world" visited={[home, ...w.countries]} onKm={setKm} />
      : w.provinces.length ? <MiniMap kind="ph" visited={w.provinces} /> : null}
    <div className="w-flagline"><span className="w-flags sm">{w.countries.map(c => <span key={c}>{flag(c)}</span>)}{w.provinces.length > 0 && <span>{flag('PH')}</span>}</span>
      {km > 0 && <span>≈ {(Math.round(km / 10) * 10).toLocaleString('en-PH')} km flown</span>}</div>
    {(w.cities.length > 0 || w.provinces.length > 0) && <div className="w-tags sm">
      {w.cities.slice(0, 8).map(c => <span key={c.c + c.p}>{c.p}</span>)}
      {w.provinces.slice(0, 6).map(p => <span key={p} className="alt">{provinceName(p)}</span>)}
    </div>}
    <div className="w-months sm" aria-label="Days away each month">
      {w.months.map((d, m) => <div key={m} className={d ? 'on' : ''}><i style={{ height: `${Math.max(d ? 18 : 6, (d / maxMonth) * 100)}%` }} /><span>{MONTHS[m]}</span></div>)}
    </div>
    <div className="w-sec">
      <div className="between"><span className="w-lab">I spent</span><b className="w-amt">{short(w.mine)}</b></div>
      {w.days > 0 && <div className="w-sub">about {short(w.mine / w.days)} a day</div>}
      {w.catList.length > 0 && <div className="w-stack">{w.catList.map(([id, v]) => <i key={id} style={{ flexGrow: v, background: categoryOf(id).color }} />)}</div>}
      <div className="w-legend">{w.catList.slice(0, 4).map(([id, v]) => <span key={id}><i style={{ background: categoryOf(id).color }} />{categoryOf(id).label} {Math.round((v / (w.mine || 1)) * 100)}%</span>)}</div>
    </div>
    <div className="w-sec rows">
      {w.biggest && <div className="w-row"><span>Biggest trip</span><b>{w.biggest.name}</b></div>}
      {w.longest && <div className="w-row"><span>Longest trip</span><b>{tripDays(w.longest)} days</b></div>}
      {w.crew.length > 0 && <div className="w-row"><span>Travel crew</span><b>{w.crew.slice(0, 3).map(c => c[0]).join(', ')}{w.crew.length > 3 ? ` +${w.crew.length - 3}` : ''}</b></div>}
    </div>
    <Foot />
  </>);
}

function Brand() { return <div className="w-kicker">Trip Ledger · Wrapped</div>; }
function Foot() { return <div className="w-foot">mytrip-ledger.vercel.app</div>; }

export default function WrappedPage() {
  const user = useRequireUser();
  const { snap, profile, toast } = useApp();
  const first = useFirstName();
  const all = Object.values(snap.trips);
  const years = useMemo(() => [...new Set(all.map(tripYear))].sort((a, b) => b - a), [all]);
  const [year, setYear] = useState<number | null>(null);
  const y = year ?? years[0] ?? new Date().getFullYear();
  const trips = all.filter(t => tripYear(t) === y && t.expenses.length + tripDays(t) > 0);
  const home = profile.nationality || 'PH';
  const w = wrap(trips, home, y);
  const [km, setKm] = useState(0);
  const [i, setI] = useState(0);
  const card = useRef<HTMLDivElement>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const [busy, setBusy] = useState<'' | 'summary' | 'slide'>('');
  const recap = useRef<HTMLDivElement>(null);
  const who = first ? `${first}'s` : 'My';
  const maxMonth = Math.max(1, ...w.months);
  const topCat = w.catList[0];

  const slides: { key: string; cls: string; body: React.ReactNode }[] = [
    { key: 'intro', cls: 'w-s-intro', body: <>
      <Brand />
      <div className="w-year">{y}</div>
      <div className="w-hello"><Avatar size="lg" /><div className="w-title">{who} year in travel</div></div>
      <div className="w-lede">{w.sorted.length} trip{w.sorted.length === 1 ? '' : 's'} · {w.days} days · {w.allCountries} {w.allCountries === 1 ? 'country' : 'countries'}</div>
      <div className="w-hint">Tap to see your year →</div>
    </> },
    { key: 'time', cls: 'w-s-time', body: <>
      <Brand />
      <div><div className="w-lede">You were away for</div><div className="w-huge">{w.days}<small> days</small></div><div className="w-lede">across {w.sorted.length} trip{w.sorted.length === 1 ? '' : 's'}</div></div>
      <div className="w-months" aria-label="Days away each month">
        {w.months.map((d, m) => <div key={m} className={d ? 'on' : ''}><i style={{ height: `${Math.max(d ? 14 : 4, (d / maxMonth) * 100)}%` }} /><span>{MONTHS[m]}</span></div>)}
      </div>
      <ul className="w-list">
        {w.sorted.slice(0, 5).map(t => <li key={t.id}><span className="f">{flag(t.countryCode)}</span><b>{t.name}</b><span>{tripDates(t)}</span></li>)}
        {w.sorted.length > 5 && <li className="more">+{w.sorted.length - 5} more</li>}
      </ul>
      {w.longest && tripDays(w.longest) > 1 && <div className="w-note">Longest: <b>{w.longest.name}</b>, {tripDays(w.longest)} days</div>}
      <Foot />
    </> },
    { key: 'places', cls: 'w-s-places', body: <>
      <Brand />
      <div><div className="w-lede">You went places</div>
        <div className="w-big2">{w.countries.length ? `${w.countries.length} ${w.countries.length === 1 ? 'country' : 'countries'} abroad` : `${w.provinces.length} province${w.provinces.length === 1 ? '' : 's'}`}</div></div>
      {w.countries.length
        ? <MiniMap kind="world" visited={[home, ...w.countries]} onKm={setKm} />
        : <MiniMap kind="ph" visited={w.provinces} />}
      {w.countries.length > 0 && km > 0 && <div className="w-note">≈ <b>{(Math.round(km / 10) * 10).toLocaleString('en-PH')} km</b> flown from Manila and back</div>}
      <div className="w-flags">{w.countries.map(c => <span key={c} title={countryName(c)}>{flag(c)}</span>)}{w.provinces.length > 0 && <span title="Philippines">{flag('PH')}</span>}</div>
      {w.cities.length > 0 && <div className="w-tags">{w.cities.slice(0, 10).map(c => <span key={c.c + c.p}>{c.p}</span>)}{w.cities.length > 10 && <span>+{w.cities.length - 10}</span>}</div>}
      {w.provinces.length > 0 && <div className="w-tags alt">{w.provinces.slice(0, 8).map(p => <span key={p}>{provinceName(p)}</span>)}{w.provinces.length > 8 && <span>+{w.provinces.length - 8}</span>}</div>}
      <Foot />
    </> },
    { key: 'money', cls: 'w-s-money', body: <>
      <Brand />
      <div><div className="w-lede">You spent</div><div className="w-huge money">{short(w.mine)}</div>
        {w.days > 0 && <div className="w-lede">about {short(w.mine / w.days)} a day</div>}</div>
      <div className="w-cats">
        {w.catList.slice(0, 5).map(([id, v]) => { const c = categoryOf(id); const pct = Math.round((v / (w.mine || 1)) * 100); return (
          <div key={id}><div className="between"><span>{c.label}</span><b>{pct}%</b></div><div className="bar"><i style={{ width: `${Math.max(3, pct)}%`, background: c.color }} /></div></div>
        ); })}
      </div>
      {topCat && <div className="w-note">Most of it went to <b>{categoryOf(topCat[0]).label.toLowerCase()}</b>.</div>}
      {w.priciest && <div className="w-note">Biggest single expense: <b>{w.priciest.desc}</b>, {short(w.priciest.amt)}</div>}
      <Foot />
    </> },
    { key: 'crew', cls: 'w-s-crew', body: <>
      <Brand />
      <div><div className="w-lede">Your travel crew</div><div className="w-huge">{w.crew.length}<small> {w.crew.length === 1 ? 'person' : 'people'}</small></div></div>
      <ol className="w-crew">
        {w.crew.slice(0, 6).map(([n, c], k) => <li key={n}><span className="ini">{n.slice(0, 1).toUpperCase()}</span><b>{n}</b>{k === 0 && <span className="crown">Top buddy</span>}<span className="c">{c} trip{c === 1 ? '' : 's'}</span></li>)}
      </ol>
      {w.crew.length > 6 && <div className="w-note">+ {w.crew.length - 6} more</div>}
      {!w.crew.length && <div className="w-note">Solo all year. Respect.</div>}
      <Foot />
    </> },
    { key: 'summary', cls: 'w-s-sum', body: <Recap w={w} y={y} who={who} home={home} km={km} /> },
  ];
  const n = slides.length;
  const at = Math.min(i, n - 1);
  const go = (d: number) => setI(v => Math.max(0, Math.min(n - 1, v + d)));

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  async function capture(el: HTMLElement) {
    const { toCanvas } = await import('html-to-image');
    const c = await toCanvas(el, { pixelRatio: 1080 / el.offsetWidth, cacheBust: true, backgroundColor: '#0b1018' });
    const blob = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', 0.92));
    if (!blob) throw new Error();
    return blob;
  }
  function saveFile(blob: Blob, name: string) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  async function share(which: 'summary' | 'slide') {
    const el = which === 'summary' ? recap.current : card.current;
    if (!el) return;
    setBusy(which);
    try {
      const blob = await capture(el);
      const name = which === 'summary' ? `trip-ledger-${y}-wrapped.jpg` : `trip-ledger-${y}-${slides[at].key}.jpg`;
      const file = new File([blob], name, { type: 'image/jpeg' });
      if (which === 'summary') { saveFile(blob, name); toast('Saved to your phone.'); }
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: `My ${y} in travel` });
      else if (which === 'slide') { saveFile(blob, name); toast('Image saved.'); }
    } catch (e) { if ((e as Error)?.name !== 'AbortError') toast('Couldn’t create the image. Take a screenshot instead.'); }
    setBusy('');
  }

  if (!user) return <p className="empty center">Loading…</p>;

  return (
    <>
      <header className="topbar"><Link className="back" href="/">‹ Trips</Link>
        {years.length > 1 && (
          <select aria-label="Year" value={y} style={{ width: 'auto' }} onChange={e => { setYear(+e.target.value); setI(0); }}>{years.map(v => <option key={v} value={v}>{v}</option>)}</select>
        )}
      </header>

      {trips.length ? (<>
        <div className="w-progress" aria-hidden="true">{slides.map((s, k) => <i key={s.key} className={k < at ? 'done' : k === at ? 'now' : ''} />)}</div>
        <div ref={card} key={slides[at].key} className={`wrapped ${slides[at].cls}`} role="group" aria-roledescription="slide" aria-label={`${at + 1} of ${n}`}
          onPointerDown={e => { swipe.current = { x: e.clientX, y: e.clientY }; }}
          onPointerUp={e => {
            const s = swipe.current; swipe.current = null;
            if (!s) return;
            const dx = e.clientX - s.x, dy = e.clientY - s.y;
            if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) { go(dx < 0 ? 1 : -1); return; }
            if (Math.abs(dx) < 10 && Math.abs(dy) < 10) {
              const r = e.currentTarget.getBoundingClientRect();
              go(e.clientX - r.left < r.width * 0.33 ? -1 : 1);
            }
          }}>
          {slides[at].body}
        </div>
        <div className="w-nav">
          <button type="button" className="btn ghost" aria-label="Previous" disabled={at === 0} onClick={() => go(-1)}>‹</button>
          <button type="button" className="btn mango" disabled={!!busy} onClick={() => share('summary')}>{busy === 'summary' ? 'Creating image…' : 'Save & share summary'}</button>
          <button type="button" className="btn ghost" aria-label="Next" disabled={at === n - 1} onClick={() => go(1)}>›</button>
        </div>
        {slides[at].key !== 'summary' && <button type="button" className="link center-link" disabled={!!busy} onClick={() => share('slide')}>{busy === 'slide' ? 'Creating image…' : 'Share just this slide'}</button>}
        <div className="w-offscreen" aria-hidden="true"><div className="wrapped w-s-sum w-recap" ref={recap}><Recap w={w} y={y} who={who} home={home} km={km} setKm={setKm} /></div></div>
      </>) : <p className="empty center">No trips in {y} yet.</p>}
    </>
  );
}
