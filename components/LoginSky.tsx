'use client';

// Sign-in background: a dotted map of Asia and the Pacific with planes flying routes out of Manila.
// The map is a static, cached SVG used as a mask (so it takes the theme's color); routes and planes are drawn on top
// in the same 1200×800 space. Planes stay still for people who turn on "reduce motion".
import { useEffect, useState } from 'react';

const C = { MNL: [561, 374], TYO: [744, 144], SEL: [620, 122], SIN: [393, 505], BKK: [361, 382], TPE: [566, 266], HKG: [494, 294], DPS: [504, 604] } as const;
type City = keyof typeof C;
// A gentle arc between two cities (bulging to the left of the direction of travel).
function arc(a: City, b: City) {
  const [x1, y1] = C[a], [x2, y2] = C[b];
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, dx = x2 - x1, dy = y2 - y1, k = 0.22;
  return `M${x1},${y1} Q${Math.round(mx - dy * k)},${Math.round(my + dx * k)} ${x2},${y2}`;
}
const ROUTES: [City, City, number][] = [['MNL', 'TYO', 9], ['MNL', 'SEL', 11], ['MNL', 'SIN', 8], ['MNL', 'BKK', 10], ['MNL', 'HKG', 7], ['MNL', 'DPS', 9], ['MNL', 'TPE', 6]];
const FLYING = [0, 2, 5]; // planes on Tokyo, Singapore and Bali

export function LoginSky() {
  const [still, setStill] = useState(true);
  useEffect(() => {
    const m = window.matchMedia('(prefers-reduced-motion: reduce)');
    setStill(m.matches);
    const on = () => setStill(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return (
    <div className="sky" aria-hidden="true">
      <div className="sky-map" />
      <svg className="sky-routes" viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice">
        {ROUTES.map(([a, b]) => <path key={b} d={arc(a, b)} className="sky-route" />)}
        {(Object.keys(C) as City[]).map(k => <circle key={k} cx={C[k][0]} cy={C[k][1]} r={k === 'MNL' ? 6 : 4} className={k === 'MNL' ? 'sky-home' : 'sky-city'} />)}
        <circle cx={C.MNL[0]} cy={C.MNL[1]} r="6" className="sky-pulse" />
        {FLYING.map((i, n) => {
          const [a, b, dur] = ROUTES[i];
          return (
            <g key={b} className="sky-plane">
              {/* Points along +x, so rotate="auto" turns it to face where it's flying. */}
              <path d="M12,0 L-6,-9 L-3,-1 L-10,-1 L-13,-5 L-15,-5 L-12,0 L-15,5 L-13,5 L-10,1 L-3,1 L-6,9 Z" transform="scale(1.7)" />
              {still
                ? <animateMotion dur="1s" path={arc(a, b)} keyPoints="0.55;0.55" keyTimes="0;1" calcMode="linear" rotate="auto" fill="freeze" />
                : <animateMotion dur={`${dur}s`} begin={`${n * 1.7}s`} repeatCount="indefinite" path={arc(a, b)} rotate="auto" keyPoints="0;1" keyTimes="0;1" calcMode="spline" keySplines="0.45 0 0.55 1" />}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
