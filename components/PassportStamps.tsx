'use client';

import Link from 'next/link';
import { countryName, provinceName } from '@/lib/countries';
import { tripRange, tripStatus, type Trip, tripCountries } from '@/lib/ledger';

const INKS = ['#1f3f8f', '#b0283a', '#1d6b4f', '#6a3d9a', '#0f6e7a', '#9a4a12'];
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/** One rubber-stamp impression for a trip: shape, ink and tilt come from the trip id, so they stay the same. */
function Stamp({ T, code }: { T: Trip; code: string }) {
  const h = hash(T.id + code);
  const ink = INKS[h % INKS.length];
  const shape = h % 4; // 0 circle, 1 rounded rect, 2 octagon, 3 oval
  const tilt = ((h >> 3) % 17) - 8;
  const r = tripRange(T);
  const when = new Date(r ? r[0] : T.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase();
  const local = code === 'PH' && T.countryCode === 'PH';
  const title = (local ? (T.provinces[0] ? provinceName(T.provinces[0]) : 'Philippines') : countryName(code) || T.country || 'Trip').toUpperCase();
  const sub = local ? (T.provinces.length > 1 ? `+${T.provinces.length - 1} MORE` : 'DOMESTIC') : 'ARRIVAL';
  const fid = `ink${h}`;
  const fs = title.length > 14 ? 9 : title.length > 10 ? 10.5 : 12;
  const frame = shape === 0 ? <><circle cx="60" cy="60" r="54" /><circle cx="60" cy="60" r="47" strokeWidth="1.2" /></>
    : shape === 1 ? <><rect x="8" y="22" width="104" height="76" rx="10" /><rect x="14" y="28" width="92" height="64" rx="6" strokeWidth="1.2" /></>
    : shape === 2 ? <><polygon points="38,6 82,6 114,38 114,82 82,114 38,114 6,82 6,38" /><polygon points="41,13 79,13 107,41 107,79 79,107 41,107 13,79 13,41" strokeWidth="1.2" /></>
    : <><ellipse cx="60" cy="60" rx="56" ry="42" /><ellipse cx="60" cy="60" rx="49" ry="35" strokeWidth="1.2" /></>;
  return (
    <Link href={`/trip?id=${encodeURIComponent(T.id)}`} className="stamp" style={{ transform: `rotate(${tilt}deg)` }} aria-label={`${title}, ${when}`}>
      <svg viewBox="0 0 120 120" role="img" aria-hidden="true">
        <defs>
          <filter id={fid} x="-10%" y="-10%" width="120%" height="120%">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed={h % 97} result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="2.2" result="d" />
            <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed={(h >> 5) % 97} result="blot" />
            <feColorMatrix in="blot" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.8 1.9" result="mask" />
            <feComposite in="d" in2="mask" operator="in" />
          </filter>
        </defs>
        <g filter={`url(#${fid})`} fill="none" stroke={ink} strokeWidth="2.8" opacity="0.95">
          {frame}
          <g fill={ink} stroke="none" fontFamily="var(--f-num)" textAnchor="middle" fontWeight="700">
            <text x="60" y={shape === 3 ? 48 : 46} fontSize={fs} letterSpacing="1">{title}</text>
            <text x="60" y="66" fontSize="11.5" letterSpacing=".5">{when}</text>
            <text x="60" y={shape === 3 ? 82 : 84} fontSize="7.5" letterSpacing="2">{sub}</text>
          </g>
          <path d="M44 92 l8 -3 l8 3 l8 -3 l8 3" strokeWidth="1.4" opacity={shape === 1 ? 0 : 0.8} />
        </g>
      </svg>
    </Link>
  );
}

export default function PassportStamps({ trips }: { trips: Trip[] }) {
  const done = trips.filter(t => t.countryCode && tripStatus(t) !== 'upcoming')
    .sort((a, b) => (tripRange(a)?.[0] ?? a.createdAt) - (tripRange(b)?.[0] ?? b.createdAt))
    .flatMap(T => tripCountries(T).map(code => ({ T, code })));
  return (
    <section className="stack" style={{ gap: 10 }}>
      <div className="section-h"><h2>Stamps</h2><span className="hint">{new Set(done.map(d => d.T.id)).size} trip{new Set(done.map(d => d.T.id)).size === 1 ? '' : 's'}</span></div>
      <div className="visa-page">
        <div className="visa-head"><span>Visas · Mga Bisa</span><span className="num">{done.length} stamped</span></div>
        {done.length ? (
          <div className="stamps">{done.map(({ T, code }) => <Stamp key={T.id + code} T={T} code={code} />)}</div>
        ) : <p className="empty" style={{ textAlign: 'center', padding: '28px 0' }}>Your stamps appear here after each trip.</p>}
      </div>
    </section>
  );
}
