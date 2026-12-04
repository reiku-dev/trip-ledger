'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { geoCentroid, geoMercator, geoPath, type GeoProjection } from 'd3-geo';
import { feature } from 'topojson-client';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import type { Topology, GeometryCollection } from 'topojson-specification';

type Kind = 'world' | 'ph';
type F = Feature<Geometry, { name?: string }> & { id: string };

const SRC: Record<Kind, { url: string; obj: string; w: number; h: number }> = {
  world: { url: '/maps/world.json', obj: 'countries', w: 960, h: 620 },
  ph: { url: '/maps/ph-provinces.json', obj: 'provinces', w: 600, h: 860 },
};
const cache: Partial<Record<Kind, Promise<F[]>>> = {};
export function loadMap(kind: Kind) {
  if (!cache[kind]) {
    cache[kind] = fetch(SRC[kind].url).then(r => r.json()).then((t: Topology) => {
      const fc = feature(t, t.objects[SRC[kind].obj] as GeometryCollection) as unknown as FeatureCollection<Geometry, { name?: string }>;
      return fc.features.filter(f => f.id !== 'AQ') as F[];
    });
    cache[kind]!.catch(() => { delete cache[kind]; });
  }
  return cache[kind]!;
}

interface Props {
  kind: Kind;
  fill: (id: string) => string;
  selected?: string;
  onSelect: (id: string, name: string) => void;
  label: string;
  /** Places to frame when the map first opens. */
  focus?: string[];
  /** Flight lines: from a [lon, lat] point (or a place id) to each place id. */
  arcs?: { from: [number, number] | string; to: string[] };
}

/** Pan with one finger or the mouse, pinch or scroll to zoom, tap a place to select it. */
export default function MapView({ kind, fill, selected, onSelect, label, focus = [], arcs }: Props) {
  const [feats, setFeats] = useState<F[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [t, setT] = useState({ k: 1, x: 0, y: 0 });
  const svgRef = useRef<SVGSVGElement>(null);
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const moved = useRef(0);
  const pinch = useRef<{ d: number; k: number } | null>(null);
  const { w, h } = SRC[kind];

  useEffect(() => {
    let alive = true;
    setFeats(null); setFailed(false); setT({ k: 1, x: 0, y: 0 });
    loadMap(kind).then(f => { if (alive) setFeats(f); }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [kind]);

  const { path, shapes } = useMemo(() => {
    if (!feats) return { path: null, shapes: [] as { f: F; d: string; small: [number, number] | null }[] };
    const fc = { type: 'FeatureCollection', features: feats } as FeatureCollection;
    // Mercator keeps country shapes true (the projection most map apps use), so zoomed-in places don't look warped.
    const pad = kind === 'world' ? 4 : 10;
    const proj: GeoProjection = geoMercator().fitExtent([[pad, pad], [w - pad, h - pad]], fc);
    const p = geoPath(proj);
    return {
      path: p,
      shapes: feats.map(f => ({ f, d: p(f) || '', small: kind === 'world' && p.area(f) < 6 ? (p.centroid(f) as [number, number]) : null })),
    };
  }, [feats, kind, w, h]);

  const arcPaths = useMemo(() => {
    if (!path || !feats || !arcs) return [];
    const byId = new Map(feats.map(f => [String(f.id), f]));
    const from = typeof arcs.from === 'string' ? (byId.get(arcs.from) ? geoCentroid(byId.get(arcs.from)!) : null) : arcs.from;
    if (!from) return [];
    const origin = path.projection() ? (path.projection() as GeoProjection)(from as [number, number]) : null;
    return arcs.to.filter(id => byId.has(id)).map(id => ({ id, origin, d: path({ type: 'LineString', coordinates: [from, geoCentroid(byId.get(id)!)] }) || '' }));
  }, [path, feats, arcs]);

  // Open framed around the places visited, so a few countries in Asia aren't specks on a world map.
  const fitted = useRef<string>('');
  useEffect(() => {
    if (!path || !feats || fitted.current === kind) return;
    fitted.current = kind;
    const sel = feats.filter(f => focus.includes(String(f.id)));
    if (!sel.length) return;
    const bs = sel.map(f => path.bounds(f));
    const x0 = Math.min(...bs.map(b => b[0][0])), y0 = Math.min(...bs.map(b => b[0][1]));
    const x1 = Math.max(...bs.map(b => b[1][0])), y1 = Math.max(...bs.map(b => b[1][1]));
    const k = Math.min(kind === 'world' ? 6 : 4, Math.max(1, 0.75 * Math.min(w / Math.max(1, x1 - x0), h / Math.max(1, y1 - y0))));
    setT(clamp({ k, x: w / 2 - k * (x0 + x1) / 2, y: h / 2 - k * (y0 + y1) / 2 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, feats, kind]);

  const clamp = (n: { k: number; x: number; y: number }) => {
    const k = Math.min(kind === 'world' ? 12 : 8, Math.max(1, n.k));
    const x = Math.min(0, Math.max(w - w * k, n.x));
    const y = Math.min(0, Math.max(h - h * k, n.y));
    return { k, x, y };
  };
  const toLocal = (cx: number, cy: number) => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: ((cx - r.left) / r.width) * w, y: ((cy - r.top) / r.height) * h, s: w / r.width };
  };
  const zoomAt = (factor: number, px: number, py: number) =>
    setT(o => clamp({ k: o.k * factor, x: px - (px - o.x) * (Math.min(12, Math.max(1, o.k * factor)) / o.k), y: py - (py - o.y) * (Math.min(12, Math.max(1, o.k * factor)) / o.k) }));

  function onDown(e: React.PointerEvent) {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved.current = 0;
    if (ptrs.current.size === 2) {
      const [a, b] = [...ptrs.current.values()];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), k: t.k };
    }
  }
  function onMove(e: React.PointerEvent) {
    const prev = ptrs.current.get(e.pointerId);
    if (!prev) return;
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.current.size === 2 && pinch.current) {
      const [a, b] = [...ptrs.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const c = toLocal((a.x + b.x) / 2, (a.y + b.y) / 2);
      const k = pinch.current.k * (d / pinch.current.d);
      moved.current += 10;
      setT(o => clamp({ k, x: c.x - (c.x - o.x) * (k / o.k), y: c.y - (c.y - o.y) * (k / o.k) }));
      return;
    }
    const { s } = toLocal(e.clientX, e.clientY);
    const dx = (e.clientX - prev.x) * s, dy = (e.clientY - prev.y) * s;
    moved.current += Math.abs(dx) + Math.abs(dy);
    setT(o => clamp({ ...o, x: o.x + dx, y: o.y + dy }));
  }
  function onUp(e: React.PointerEvent) {
    ptrs.current.delete(e.pointerId);
    if (ptrs.current.size < 2) pinch.current = null;
  }
  function tap(f: F) {
    if (moved.current > 8) return;
    onSelect(String(f.id), f.properties?.name || '');
  }

  if (failed) return <div className="mapbox"><p className="empty" style={{ padding: 20 }}>The map couldn&apos;t load. Check your connection and open this page again.</p></div>;

  return (
    <div className="mapbox">
      <svg ref={svgRef} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        onWheel={e => { const c = toLocal(e.clientX, e.clientY); zoomAt(e.deltaY < 0 ? 1.25 : 0.8, c.x, c.y); }}>
        <rect className="ocean" width={w} height={h} />
        {!path && <text x={w / 2} y={h / 2} textAnchor="middle" fill="var(--muted)" fontSize="16">Loading map…</text>}
        <g transform={`translate(${t.x},${t.y}) scale(${t.k})`}>
          {shapes.map(({ f, d }) => (
            <path key={String(f.id)} d={d} fill={fill(String(f.id))} className={selected === f.id ? 'sel' : undefined} onClick={() => tap(f)}>
              <title>{f.properties?.name || ''}</title>
            </path>
          ))}
          {arcPaths.map((a, i) => (
            <path key={'arc' + a.id} d={a.d} className="arc" style={{ animationDelay: `${i * 0.25}s` }} />
          ))}
          {arcPaths[0]?.origin && <circle cx={arcPaths[0].origin[0]} cy={arcPaths[0].origin[1]} r={4.5 / t.k} fill="var(--owe)" stroke="#fff" strokeWidth={1.5 / t.k} pointerEvents="none" />}
          {shapes.filter(s => s.small && fill(String(s.f.id)) !== 'var(--map-land)').map(({ f, small }) => (
            <circle key={'c' + f.id} cx={small![0]} cy={small![1]} r={4 / t.k} fill={fill(String(f.id))} stroke="var(--map-edge)" strokeWidth={1 / t.k} onClick={() => tap(f)} />
          ))}
        </g>
      </svg>
      <div className="mapctl">
        <button type="button" aria-label="Zoom in" onClick={() => zoomAt(1.6, w / 2, h / 2)}>+</button>
        <button type="button" aria-label="Zoom out" onClick={() => zoomAt(1 / 1.6, w / 2, h / 2)}>−</button>
        {t.k > 1 && <button type="button" aria-label="Reset map" style={{ fontSize: 13 }} onClick={() => setT({ k: 1, x: 0, y: 0 })}>⟲</button>}
      </div>
    </div>
  );
}
