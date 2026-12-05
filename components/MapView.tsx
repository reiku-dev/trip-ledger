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
/** A gentle curve from a to b, bowing up like a flight route. */
export function flightPath(a: [number, number], b: [number, number]) {
  const [x1, y1] = a, [x2, y2] = b;
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
  const bow = Math.min(len * 0.22, 120);
  // Bend to the side that points up on the map.
  let nx = -dy / len, ny = dx / len;
  if (ny > 0) { nx = -nx; ny = -ny; }
  const cx = (x1 + x2) / 2 + nx * bow, cy = (y1 + y2) / 2 + ny * bow;
  return `M${x1},${y1}Q${cx},${cy} ${x2},${y2}`;
}

/** Point and heading 60% along a flightPath, for a plane that stands still. */
export function pointOn(d: string, f = 0.6) {
  const n = d.match(/-?[\d.]+/g)!.map(Number);
  const [x1, y1, cx, cy, x2, y2] = n;
  const u = 1 - f;
  const x = u * u * x1 + 2 * u * f * cx + f * f * x2, y = u * u * y1 + 2 * u * f * cy + f * f * y2;
  const tx = 2 * u * (cx - x1) + 2 * f * (x2 - cx), ty = 2 * u * (cy - y1) + 2 * f * (y2 - cy);
  return { x, y, a: (Math.atan2(ty, tx) * 180) / Math.PI };
}

const PLANE = 'M11 0L4.5-1.6-1-8.5H-3.6L-.6-1.6H-6.2L-8.4-4.4H-10L-8.6 0-10 4.4H-8.4L-6.2 1.6H-.6L-3.6 8.5H-1L4.5 1.6Z';
/** An airplane that keeps the same size on screen at any zoom. */
export function Plane({ k = 1, at, size = 1 }: { k?: number; at?: { x: number; y: number; a: number }; size?: number }) {
  const s = (size * 2.1) / k;
  const tr = at ? `translate(${at.x},${at.y}) rotate(${at.a}) scale(${s})` : `scale(${s})`;
  return <path d={PLANE} transform={tr} className="plane" />;
}

/** A plane flying the route on a loop: takes off, cruises, lands, and fades out. */
function FlyingPlane({ d, k, delay = 0, dur = 3.5 }: { d: string; k: number; delay?: number; dur?: number }) {
  const ref = useRef<SVGPathElement>(null);
  const kRef = useRef(k);
  kRef.current = k;
  useEffect(() => {
    let raf = 0;
    const t0 = performance.now();
    const loop = (now: number) => {
      const el = ref.current;
      if (el) {
        const cyc = dur + 0.6; // a short pause on the ground
        const tt = ((now - t0) / 1000 - delay) % cyc;
        const f = tt < 0 ? 0 : Math.min(1, tt / dur);
        const e = f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2;
        const p = pointOn(d, Math.max(0.001, Math.min(0.999, e)));
        const s = 2.1 / kRef.current;
        el.setAttribute('transform', `translate(${p.x},${p.y}) rotate(${p.a}) scale(${s})`);
        el.style.opacity = String(tt < 0 ? 0 : f < 0.08 ? f / 0.08 : f > 0.92 ? Math.max(0, (1 - f) / 0.08) : 1);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [d, delay, dur]);
  return <path ref={ref} d={PLANE} className="plane" style={{ opacity: 0 }} />;
}

export default function MapView({ kind, fill, selected, onSelect, label, focus = [], arcs }: Props) {
  const [feats, setFeats] = useState<F[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [t, setT] = useState({ k: 1, x: 0, y: 0 });
  const svgRef = useRef<SVGSVGElement>(null);
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const moved = useRef(0);
  const pinch = useRef<{ d: number; k: number } | null>(null);
  const { w, h } = SRC[kind];
  const [still, setStill] = useState(false);
  useEffect(() => { setStill(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false); }, []);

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
    const proj = path.projection() as GeoProjection;
    return arcs.to.filter(id => byId.has(id)).map(id => {
      const a = proj(from as [number, number])!, b = proj(geoCentroid(byId.get(id)!) as [number, number])!;
      return { id, origin, d: flightPath(a, b) };
    });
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
    const k = Math.min(maxK, Math.max(1, n.k));
    const x = Math.min(0, Math.max(w - w * k, n.x));
    const y = Math.min(0, Math.max(h - h * k, n.y));
    return { k, x, y };
  };
  const toLocal = (cx: number, cy: number) => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: ((cx - r.left) / r.width) * w, y: ((cy - r.top) / r.height) * h, s: w / r.width };
  };
  const maxK = kind === 'world' ? 12 : 8;
  // Zoom around a point. The new scale is limited first, so the point under the finger stays put
  // even when you pinch past the closest or farthest zoom.
  const zoomTo = (o: { k: number; x: number; y: number }, k: number, px: number, py: number) => {
    const kc = Math.min(maxK, Math.max(1, k));
    return clamp({ k: kc, x: px - (px - o.x) * (kc / o.k), y: py - (py - o.y) * (kc / o.k) });
  };
  const zoomAt = (factor: number, px: number, py: number) => setT(o => zoomTo(o, o.k * factor, px, py));

  function onDown(e: React.PointerEvent) {
    try { (e.target as Element).setPointerCapture?.(e.pointerId); } catch { /* pointer already gone */ }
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
      setT(o => zoomTo(o, k, c.x, c.y));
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
            <g key={'arc' + a.id} pointerEvents="none">
              <path id={`fl-${kind}-${a.id}`} d={a.d} className="arc" />
              {still ? (
                <Plane at={pointOn(a.d)} k={t.k} />
              ) : (
                <FlyingPlane d={a.d} k={t.k} delay={i * 0.7} dur={3.4 + (i % 3) * 0.4} />
              )}
            </g>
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
        {t.k > 1 && <button type="button" aria-label="Reset map" style={{ fontSize: 'var(--fs-s)' }} onClick={() => setT({ k: 1, x: 0, y: 0 })}>⟲</button>}
      </div>
    </div>
  );
}
