'use client';

import { useEffect, useMemo, useState } from 'react';
import { geoBounds, geoCentroid, geoMercator, geoPath } from 'd3-geo';
import type { Feature, Geometry } from 'geojson';
import { isLocal, tripCountries, type Trip } from '@/lib/ledger';
import { countryName, provinceName } from '@/lib/countries';
import { geocode, knownCoord, type LonLat } from '@/lib/geo';
import { loadMap } from './MapView';

type MF = Feature<Geometry> & { id: string };
const W = 600, H = 400;

/** Where this trip went: the provinces (local) or the country and its places (abroad), with numbered pins. */
export default function TripMap({ T, onEdit }: { T: Trip; onEdit: () => void }) {
  const L = isLocal(T);
  const kind = L ? 'ph' : 'world';
  const ccs = L ? ['PH'] : tripCountries(T);
  const cc = ccs[0] || '';
  const [feats, setFeats] = useState<MF[] | null>(null);
  const [coords, setCoords] = useState<Record<string, LonLat | null>>({});
  const [offline, setOffline] = useState(false);

  useEffect(() => { let ok = true; loadMap(kind).then(f => { if (ok) setFeats(f as MF[]); }).catch(() => {}); return () => { ok = false; }; }, [kind]);

  const placesKey = ccs.join(',') + '|' + T.places.join('|');
  useEffect(() => {
    if (!cc) return;
    let ok = true;
    const now: Record<string, LonLat | null> = {};
    for (const p of T.places) for (const k of ccs) { const c = knownCoord(k, p); if (c) { now[p] = c; break; } if (c === null && k === ccs[ccs.length - 1]) now[p] = null; }
    setCoords(now);
    setOffline(false);
    (async () => {
      for (const p of T.places) {
        if (p in now) continue;
        try {
          // Look the place up in each of the trip's countries until one knows it.
          let c: LonLat | null = null;
          for (const k of ccs) { c = await geocode(k, p); if (c) break; }
          if (ok) setCoords(v => ({ ...v, [p]: c }));
        }
        catch { if (ok) setOffline(true); }
      }
    })();
    return () => { ok = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placesKey]);

  const pins = T.places.map((p, i) => ({ p, n: i + 1, c: coords[p] })).filter((x): x is { p: string; n: number; c: LonLat } => !!x.c);
  const notFound = T.places.filter(p => coords[p] === null);
  const waiting = T.places.filter(p => !(p in coords)).length;

  const out = useMemo(() => {
    if (!feats) return null;
    const lit = new Set(L ? T.provinces : ccs);
    const hits = feats.filter(f => lit.has(f.id));
    // Frame the pins if there are any, otherwise the provinces or the country.
    const pts: LonLat[] = pins.map(x => x.c);
    if (L) for (const f of hits) { const [[a, b], [c, d]] = geoBounds(f); pts.push([a, b], [c, d]); }
    if (!pts.length && hits[0]) { const [[a, b], [c, d]] = geoBounds(hits[0]); if (c - a < 60) pts.push([a, b], [c, d]); else pts.push(geoCentroid(hits[0]) as LonLat); }
    if (!pts.length) return null;
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    const pad = Math.max(L ? 0.35 : 0.5, span * 0.22);
    const box = pts.flatMap(([x, y]) => [[x - pad, y - pad], [x + pad, y + pad]]);
    const proj = geoMercator().fitExtent([[16, 16], [W - 16, H - 16]], { type: 'MultiPoint', coordinates: box });
    const path = geoPath(proj);
    const shapes = feats.map(f => ({ id: f.id, d: path(f) || '', on: lit.has(f.id) })).filter(s => s.d);
    const labels = L ? hits.map(f => ({ id: f.id, xy: proj(geoCentroid(f) as LonLat) as [number, number] | null, name: provinceName(f.id) })) : [];
    const raw = pins.map(x => ({ ...x, at: proj(x.c)! }));
    const route = raw.length > 1 ? 'M' + raw.map(d => d.at.join(',')).join('L') : '';
    // Pins that land on top of each other are fanned out around the spot, with a thin leader line.
    const placed: [number, number][] = [];
    const dots = raw.map(d => {
      let xy: [number, number] = [d.at[0], d.at[1]];
      for (let ring = 0, tries = 0; placed.some(q => Math.hypot(q[0] - xy[0], q[1] - xy[1]) < 24) && tries < 40; tries++) {
        if (tries % 8 === 0) ring++;
        const a = (tries % 8) * (Math.PI / 4) - Math.PI / 2;
        xy = [d.at[0] + Math.cos(a) * 26 * ring, d.at[1] + Math.sin(a) * 26 * ring];
      }
      placed.push(xy);
      return { ...d, xy };
    });
    for (const l of labels) {
      if (l.xy && dots.some(d => Math.abs(d.xy[0] - l.xy![0]) < 50 && Math.abs(d.xy[1] - l.xy![1]) < 20)) l.xy = [l.xy[0], l.xy[1] + 30];
    }
    return { shapes, labels, dots, route };
  }, [feats, L, T.provinces, ccs.join(), pins.map(p => p.p + p.c).join()]); // eslint-disable-line react-hooks/exhaustive-deps

  const nothing = L ? !T.provinces.length && !T.places.length : !cc;
  return (
    <section className="card tripmap">
      <div className="between"><h2>Trip map</h2><button type="button" className="btn soft sm" onClick={onEdit}>{T.places.length ? 'Edit places' : 'Add places'}</button></div>
      {nothing ? <p className="hint">Add the {L ? 'provinces and places' : 'cities and places'} you visited to see them on the map.</p> : (
        <>
          <svg viewBox={`0 0 ${W} ${H}`} className="tm-svg" role="img" aria-label={`Map of ${L ? 'the provinces' : ccs.map(countryName).join(' and ')} with ${pins.length} places`}>
            <rect width={W} height={H} className="sea" />
            {out?.shapes.map(s => <path key={s.id} d={s.d} className={s.on ? 'on' : ''} />)}
            {out?.labels.map(l => l.xy && <text key={l.id} x={l.xy[0]} y={l.xy[1]} className="prov">{l.name}</text>)}
            {out?.route && <path d={out.route} className="route" />}
            {out?.dots.map(d => (
              <g key={d.p}>
                {(d.xy[0] !== d.at[0] || d.xy[1] !== d.at[1]) && <><line x1={d.at[0]} y1={d.at[1]} x2={d.xy[0]} y2={d.xy[1]} className="lead" /><circle cx={d.at[0]} cy={d.at[1]} r={2.5} className="spot" /></>}
                <g transform={`translate(${d.xy[0]},${d.xy[1]})`} className="pin"><circle r={11} /><text dy="0.35em">{d.n}</text></g>
              </g>
            ))}
          </svg>
          {T.places.length > 0 && (
            <ol className="tm-legend">
              {T.places.map((p, i) => <li key={p} className={coords[p] === null ? 'miss' : ''}><b>{i + 1}</b>{p}</li>)}
            </ol>
          )}
          {waiting > 0 && !offline && <p className="hint">Finding {waiting} place{waiting === 1 ? '' : 's'} on the map…</p>}
          {offline && <p className="hint">Some places will show once you’re online.</p>}
          {notFound.length > 0 && <p className="hint">Couldn’t find {notFound.join(', ')} on the map. Try a more specific name in Trip settings.</p>}
          <p className="credit">Places found with <a href="https://open-meteo.com" target="_blank" rel="noopener noreferrer">Open-Meteo</a> and <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a></p>
        </>
      )}
    </section>
  );
}
