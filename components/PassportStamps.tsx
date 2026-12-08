'use client';

import Link from 'next/link';
import { countryName } from '@/lib/countries';
import { tripRange, tripStatus, type Trip, tripCountries } from '@/lib/ledger';

const INKS = ['#1f3f8f', '#b0283a', '#1d6b4f', '#6a3d9a', '#0f6e7a', '#9a4a12'];
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

type Shape = 'rect' | 'circle' | 'oct' | 'oval' | 'cut';
/** Each country's stamp in its own style: shape, ink, its own language and word for "arrival".
 *  Inspired by the real thing, not a copy of an official stamp. */
interface Style { shape: Shape; ink: string; local?: string; name: string; word: string; extra?: string }
const STYLES: Record<string, Style> = {
  JP: { shape: 'rect', ink: '#b3261e', local: '上陸許可', name: 'JAPAN', word: 'LANDING PERMISSION', extra: 'TEMPORARY VISITOR' },
  KR: { shape: 'rect', ink: '#1f4fa0', local: '대한민국 입국', name: 'KOREA', word: 'ARRIVAL', extra: 'IMMIGRATION' },
  TW: { shape: 'cut', ink: '#5b3fa0', local: '中華民國 入境', name: 'TAIWAN', word: 'ARRIVAL' },
  HK: { shape: 'rect', ink: '#1b3c6e', local: '香港 入境', name: 'HONG KONG', word: 'ARRIVAL' },
  MO: { shape: 'rect', ink: '#1d6b4f', local: '澳門 入境', name: 'MACAU', word: 'ENTRADA' },
  CN: { shape: 'rect', ink: '#b3261e', local: '中国 入境', name: 'CHINA', word: 'ENTRY' },
  TH: { shape: 'rect', ink: '#2b3f8f', local: 'ประเทศไทย', name: 'THAILAND', word: 'ADMITTED' },
  VN: { shape: 'circle', ink: '#b3261e', local: 'NHẬP CẢNH', name: 'VIỆT NAM', word: 'ENTRY' },
  MY: { shape: 'circle', ink: '#1d6b4f', local: 'MASUK', name: 'MALAYSIA', word: 'IMIGRESEN' },
  SG: { shape: 'oval', ink: '#b3261e', name: 'SINGAPORE', word: 'ARRIVED' },
  ID: { shape: 'rect', ink: '#9a2a2a', local: 'KEDATANGAN', name: 'INDONESIA', word: 'IMIGRASI' },
  KH: { shape: 'oct', ink: '#1f3f8f', local: 'កម្ពុជា', name: 'CAMBODIA', word: 'ARRIVAL' },
  US: { shape: 'rect', ink: '#1b2b4a', name: 'U.S. CBP', word: 'ADMITTED', extra: 'CLASS B-2' },
  GB: { shape: 'rect', ink: '#3a3a3a', name: 'UNITED KINGDOM', word: 'LEAVE TO ENTER', extra: 'FOR SIX MONTHS' },
  BN: { shape: 'circle', ink: '#9a6a12', local: 'MASUK', name: 'BRUNEI', word: 'IMIGRESEN' },
  LA: { shape: 'oval', ink: '#1f3f8f', name: 'LAO P.D.R.', word: 'ARRIVAL' },
  MM: { shape: 'circle', ink: '#9a2a2a', name: 'MYANMAR', word: 'ARRIVAL' },
  MV: { shape: 'oval', ink: '#0f6e7a', name: 'MALDIVES', word: 'ARRIVED', extra: 'VISA ON ARRIVAL' },
  IN: { shape: 'circle', ink: '#1f3f8f', local: 'भारत', name: 'INDIA', word: 'ARRIVAL' },
  NP: { shape: 'oct', ink: '#9a2a2a', local: 'नेपाल', name: 'NEPAL', word: 'ARRIVAL' },
  LK: { shape: 'rect', ink: '#6a3d9a', name: 'SRI LANKA', word: 'ARRIVAL' },
  AE: { shape: 'rect', ink: '#1d6b4f', local: 'الإمارات', name: 'UAE', word: 'ARRIVAL', extra: 'DUBAI · ABU DHABI' },
  QA: { shape: 'rect', ink: '#7a1f3d', local: 'قطر', name: 'QATAR', word: 'ARRIVAL' },
  SA: { shape: 'rect', ink: '#1d6b4f', local: 'السعودية', name: 'SAUDI ARABIA', word: 'ARRIVAL' },
  TR: { shape: 'oval', ink: '#b3261e', local: 'GİRİŞ', name: 'TÜRKİYE', word: 'ENTRY' },
  AU: { shape: 'rect', ink: '#1f3f8f', name: 'AUSTRALIA', word: 'ARRIVED' },
  NZ: { shape: 'rect', ink: '#1b2b4a', local: 'AOTEAROA', name: 'NEW ZEALAND', word: 'ARRIVED' },
  CA: { shape: 'rect', ink: '#b3261e', name: 'CANADA', word: 'ADMITTED', extra: 'VISITOR' },
  IE: { shape: 'rect', ink: '#1d6b4f', local: 'ÉIRE', name: 'IRELAND', word: 'PERMITTED TO LAND' },
  EG: { shape: 'oval', ink: '#9a6a12', local: 'مصر', name: 'EGYPT', word: 'ARRIVAL' },
};
// Schengen countries share one style: a rectangle with the EU stars and the country's code.
const SCHENGEN: Record<string, string> = { AT: 'AUSTRIA', BE: 'BELGIUM', BG: 'BULGARIA', HR: 'CROATIA', CZ: 'CZECHIA', DK: 'DENMARK', EE: 'ESTONIA', FI: 'FINLAND', FR: 'FRANCE', DE: 'GERMANY', GR: 'GREECE', HU: 'HUNGARY', IS: 'ICELAND', IT: 'ITALY', LV: 'LATVIA', LI: 'LIECHTENSTEIN', LT: 'LITHUANIA', LU: 'LUXEMBOURG', MT: 'MALTA', NL: 'NETHERLANDS', NO: 'NORWAY', PL: 'POLAND', PT: 'PORTUGAL', RO: 'ROMANIA', SK: 'SLOVAKIA', SI: 'SLOVENIA', ES: 'SPAIN', SE: 'SWEDEN', CH: 'SWITZERLAND' };
for (const [c, n] of Object.entries(SCHENGEN)) STYLES[c] = { shape: 'rect', ink: '#1f3f8f', local: `★ ${c} ★`, name: n, word: 'SCHENGEN · ENTRY' };

/** One stamp for a country visited on a trip. Countries without their own style get a shape and ink from the trip. */
function Stamp({ T, code }: { T: Trip; code: string }) {
  const h = hash(T.id + code);
  const st: Style = STYLES[code] ?? { shape: (['circle', 'rect', 'oct', 'oval'] as Shape[])[h % 4], ink: INKS[h % INKS.length], name: (countryName(code) || T.country || 'Trip').toUpperCase(), word: 'ARRIVAL' };
  const shape = st.shape, ink = st.ink;
  const tilt = ((h >> 3) % 17) - 8;
  const r = tripRange(T);
  const when = new Date(r ? r[0] : T.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase();
  const fid = `ink${h}`;
  const fs = st.name.length > 13 ? 9 : st.name.length > 10 ? 10.5 : 12.5;
  const frame = shape === 'circle' ? <><circle cx="60" cy="60" r="54" /><circle cx="60" cy="60" r="47" strokeWidth="1.2" /></>
    : shape === 'rect' ? <><rect x="6" y="20" width="108" height="80" rx="4" /><rect x="11" y="25" width="98" height="70" rx="2" strokeWidth="1.2" /></>
    : shape === 'cut' ? <><polygon points="20,20 100,20 114,34 114,86 100,100 20,100 6,86 6,34" /><polygon points="22,26 98,26 108,36 108,84 98,94 22,94 12,84 12,36" strokeWidth="1.2" /></>
    : shape === 'oct' ? <><polygon points="38,6 82,6 114,38 114,82 82,114 38,114 6,82 6,38" /><polygon points="41,13 79,13 107,41 107,79 79,107 41,107 13,79 13,41" strokeWidth="1.2" /></>
    : <><ellipse cx="60" cy="60" rx="56" ry="42" /><ellipse cx="60" cy="60" rx="49" ry="35" strokeWidth="1.2" /></>;
  const boxy = shape === 'rect' || shape === 'cut';
  // Text lines, top to bottom: local script, country, date, the word for arrival (+ an extra line on some)
  const lines: [string, number, number][] = boxy
    ? [...(st.local ? [[st.local, 9, 0.5] as [string, number, number]] : []), [st.name, fs, 1], [when, 11, 0.5], [st.word, 6.5, st.word.length > 13 ? 0.4 : 1.5], ...(st.extra ? [[st.extra, 6, 1.2] as [string, number, number]] : [])]
    : [...(st.local ? [[st.local, 8, 1] as [string, number, number]] : []), [st.name, fs, 1], [when, 11, 0.5], [st.word, 7, 2]];
  const top = boxy ? 60 - (lines.length - 1) * 6.6 : 60 - (lines.length - 1) * 7.2;
  const gap = boxy ? 13.2 : 14.4;
  return (
    <Link href={`/trip?id=${encodeURIComponent(T.id)}`} className="stamp" style={{ transform: `rotate(${tilt}deg)` }} aria-label={`${st.name}, ${when}`}>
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
        <g filter={`url(#${fid})`} fill="none" stroke={ink} strokeWidth="2.6" opacity="0.95">
          {frame}
          <g fill={ink} stroke="none" fontFamily="var(--f-num)" textAnchor="middle" fontWeight="700">
            {lines.map(([t, size, ls], n) => <text key={n} x="60" y={top + n * gap + size / 3} fontSize={size} letterSpacing={ls}>{t}</text>)}
          </g>
        </g>
      </svg>
    </Link>
  );
}

/** Stamps for trips abroad only: one per country you visited outside your own. */
export default function PassportStamps({ trips, nationality }: { trips: Trip[]; nationality: string }) {
  const done = trips.filter(t => t.countryCode && tripStatus(t) !== 'upcoming')
    .sort((a, b) => (tripRange(a)?.[0] ?? a.createdAt) - (tripRange(b)?.[0] ?? b.createdAt))
    .flatMap(T => tripCountries(T).filter(code => code !== nationality).map(code => ({ T, code })));
  return (
    <section className="stack" style={{ gap: 10 }}>
      <div className="section-h"><h2>Stamps</h2><span className="hint">{new Set(done.map(d => d.T.id)).size} trip{new Set(done.map(d => d.T.id)).size === 1 ? '' : 's'} abroad</span></div>
      <div className="visa-page">
        <div className="visa-head"><span>Visas · Mga Bisa</span><span className="num">{done.length} stamped</span></div>
        {done.length ? (
          <div className="stamps">{done.map(({ T, code }) => <Stamp key={T.id + code} T={T} code={code} />)}</div>
        ) : <p className="empty" style={{ textAlign: 'center', padding: '28px 0' }}>A stamp appears here for each country you visit abroad.</p>}
      </div>
    </section>
  );
}
