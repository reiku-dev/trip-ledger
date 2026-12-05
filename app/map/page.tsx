'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useApp, useRequireUser } from '../providers';
import MapView from '@/components/MapView';
import { CountryPicker, ProvincePicker, Sheet } from '@/components/ui';
import { COUNTRIES, PH_PROVINCES, countryName, flag, provinceName } from '@/lib/countries';
import { LEVEL_FILL, abroadCount, countryVisits, level, provinceVisits } from '@/lib/travel';
import { tripDates, tripCountries } from '@/lib/ledger';

export default function MapPage() {
  const user = useRequireUser();
  const { snap, profile, saveProfile } = useApp();
  const [kind, setKind] = useState<'world' | 'ph'>('world');
  const [sel, setSel] = useState<{ id: string; name: string } | null>(null);
  const [adding, setAdding] = useState(false);
  if (!user) return <p className="empty center">Loading…</p>;

  const trips = Object.values(snap.trips);
  const home = profile.nationality;
  const cv = countryVisits(trips, profile);
  const pv = provinceVisits(trips, profile);
  const abroad = abroadCount(cv, home);
  const totalCountries = COUNTRIES.length;

  const worldFill = (id: string) => {
    if (id === home) return 'var(--map-home)';
    const l = level(cv.get(id));
    return l < 0 ? 'var(--map-land)' : LEVEL_FILL[l];
  };
  const phFill = (id: string) => {
    const l = level(pv.get(id));
    return l < 0 ? 'var(--map-land)' : LEVEL_FILL[l];
  };

  const toggleCountry = (c: string) => {
    const p = structuredClone(profile);
    p.visitedCountries = p.visitedCountries.includes(c) ? p.visitedCountries.filter(x => x !== c) : [...p.visitedCountries, c];
    saveProfile(p);
  };
  const toggleProvince = (c: string) => {
    const p = structuredClone(profile);
    p.visitedProvinces = p.visitedProvinces.includes(c) ? p.visitedProvinces.filter(x => x !== c) : [...p.visitedProvinces, c];
    saveProfile(p);
  };

  const selTrips = sel ? trips.filter(t => (kind === 'world' ? tripCountries(t).includes(sel.id) : t.countryCode === 'PH' && t.provinces.includes(sel.id))) : [];
  const selManual = sel ? (kind === 'world' ? profile.visitedCountries : profile.visitedProvinces).includes(sel.id) : false;
  const visitedList = kind === 'world'
    ? [...cv.entries()].filter(([c]) => c !== home).sort((a, b) => b[1] - a[1] || countryName(a[0]).localeCompare(countryName(b[0])))
    : [...pv.entries()].sort((a, b) => b[1] - a[1] || provinceName(a[0]).localeCompare(provinceName(b[0])));

  return (
    <>
      <header className="hello"><h1>Travel map</h1></header>
      <div className="seg" role="tablist" aria-label="Map">
        <button type="button" role="tab" aria-selected={kind === 'world'} onClick={() => { setKind('world'); setSel(null); }}>World</button>
        <button type="button" role="tab" aria-selected={kind === 'ph'} onClick={() => { setKind('ph'); setSel(null); }}>Philippines</button>
      </div>

      <div className="map-grid">
      <div className="map-main">
      <MapView kind={kind} fill={kind === 'world' ? worldFill : phFill} selected={sel?.id} label={kind === 'world' ? 'World map of countries visited' : 'Map of Philippine provinces visited'}
        focus={kind === 'world' ? [home, ...cv.keys()] : [...pv.keys()]}
        arcs={kind === 'world' ? { from: home === 'PH' ? [120.98, 14.6] : home, to: [...cv.keys()].filter(c => c !== home) } : undefined}
        onSelect={(id, name) => setSel({ id, name })} />

      <div className="legend">
        {kind === 'world' && <span><i style={{ background: 'var(--map-home)' }} />Home</span>}
        <span><i style={{ background: 'var(--map-v0)' }} />Been before</span>
        <span><i style={{ background: 'var(--map-v1)' }} />1 trip</span>
        <span><i style={{ background: 'var(--map-v2)' }} />2 trips</span>
        <span><i style={{ background: 'var(--map-v3)' }} />3+ trips</span>
      </div>
      <p className="hint" style={{ marginTop: -8 }}>Tap a {kind === 'world' ? 'country' : 'province'} to see your trips there or mark it as visited. Pinch, scroll or use + / − to zoom.</p>

      </div>
      <div className="map-side">
      <section className="card">
        {kind === 'world' ? (
          <>
            <div className="bigstat"><b>{abroad}</b><span className="muted">of {totalCountries} countries and territories visited</span></div>
            <div className="progress"><span style={{ width: `${Math.max(1, (abroad / totalCountries) * 100)}%` }} /></div>
          </>
        ) : (
          <>
            <div className="bigstat"><b>{pv.size}</b><span className="muted">of {PH_PROVINCES.length} provinces and Metro Manila districts</span></div>
            <div className="progress"><span style={{ width: `${Math.max(1, (pv.size / PH_PROVINCES.length) * 100)}%`, background: 'var(--mango)' }} /></div>
          </>
        )}
      </section>

      <section className="card">
        <div className="between"><h2>{kind === 'world' ? 'Countries visited' : 'Provinces visited'}</h2>
          <button className="btn soft sm" type="button" onClick={() => setAdding(true)}>+ Add</button></div>
        {visitedList.length ? (
          <div className="list">
            {visitedList.map(([c, n]) => (
              <button type="button" className="item btnlike" key={c} onClick={() => setSel({ id: c, name: kind === 'world' ? countryName(c) : provinceName(c) })}>
                <span className="lead" style={{ fontSize: 'var(--fs-xl)', width: 28, textAlign: 'center' }}>{kind === 'world' ? flag(c) : <span className="dot" style={{ background: LEVEL_FILL[level(n)] }} />}</span>
                <span className="t">{kind === 'world' ? countryName(c) : provinceName(c)}</span>
                <span className="s">{kind === 'ph' ? PH_PROVINCES.find(p => p.code === c)?.region : ''}</span>
                <span className="v" style={{ fontFamily: 'var(--f-body)', fontWeight: 600, fontSize: 'var(--fs-s)' }}>{n ? `${n} trip${n === 1 ? '' : 's'}` : 'Been before'}</span>
              </button>
            ))}
          </div>
        ) : (
          <p className="empty">{kind === 'world' ? 'Trips abroad color the map automatically. Add countries you visited before using the app with “+ Add”.' : 'Local trips with provinces color this map. Add provinces you visited before with “+ Add”.'}</p>
        )}
      </section>
      <p className="hint small">Map data: Natural Earth. Philippine boundaries: NAMRIA and PSA via OCHA COD-AB (CC BY-IGO).</p>
      </div>
      </div>

      {sel && (
        <Sheet title={sel.name || (kind === 'world' ? countryName(sel.id) : provinceName(sel.id))} onClose={() => setSel(null)}>
          {kind === 'world' && <p style={{ fontSize: 40, lineHeight: 1 }}>{flag(sel.id)}</p>}
          {kind === 'ph' && <p className="hint">{PH_PROVINCES.find(p => p.code === sel.id)?.region}</p>}
          {kind === 'world' && sel.id === home ? <p className="note">This is your home country. Use the Philippines tab to see provinces.</p> : null}
          {selTrips.length ? (
            <div className="list">
              {selTrips.map(t => (
                <Link key={t.id} className="item" href={`/trip?id=${encodeURIComponent(t.id)}`} style={{ color: 'inherit', textDecoration: 'none' }}>
                  <span className="lead" /><span className="t">{t.name}</span><span className="s">{tripDates(t)}</span><span className="v">›</span>
                </Link>
              ))}
            </div>
          ) : <p className="empty">No trips here in the app yet.</p>}
          {!(kind === 'world' && sel.id === home) && (
            <button type="button" className={`btn ${selManual ? 'ghost' : ''} block`} onClick={() => (kind === 'world' ? toggleCountry(sel.id) : toggleProvince(sel.id))}>
              {selManual ? 'Unmark “been before”' : 'Mark as visited before'}
            </button>
          )}
        </Sheet>
      )}
      {adding && kind === 'world' && <CountryPicker multi title="Countries you've been to" value={profile.visitedCountries} onPick={toggleCountry} onClose={() => setAdding(false)} />}
      {adding && kind === 'ph' && <ProvincePicker value={profile.visitedProvinces} onToggle={toggleProvince} onClose={() => setAdding(false)} />}
    </>
  );
}
