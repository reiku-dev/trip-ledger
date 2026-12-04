'use client';

import { useEffect, useMemo, useState } from 'react';
import { geoCentroid, geoDistance, geoMercator, geoPath } from 'd3-geo';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import { flightPath, loadMap, Plane, pointOn } from './MapView';

const MANILA: [number, number] = [120.98, 14.6];

type MF = Feature<Geometry> & { id: string };

/** A still map for the share card: visited places filled, flight lines from Manila. */
export default function MiniMap({ kind, visited, onKm }: { kind: 'world' | 'ph'; visited: string[]; onKm?: (km: number) => void }) {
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

