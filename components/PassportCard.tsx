'use client';

import { useState } from 'react';
import { useApp } from '@/app/providers';
import { countryName, flag } from '@/lib/countries';
import { maskNumber, passportState, type Profile } from '@/lib/profile';

const fmt = (d: string) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-PH', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase() : '—');

// ISO 3166 alpha-3 for the machine-readable lines (common nationalities; others fall back).
const A3: Record<string, string> = { PH: 'PHL', US: 'USA', JP: 'JPN', KR: 'KOR', TW: 'TWN', CN: 'CHN', HK: 'HKG', SG: 'SGP', TH: 'THA', VN: 'VNM', MY: 'MYS', ID: 'IDN', IN: 'IND', AU: 'AUS', GB: 'GBR', CA: 'CAN', AE: 'ARE', SA: 'SAU', DE: 'DEU', FR: 'FRA', ES: 'ESP', IT: 'ITA', NZ: 'NZL' };

/** Decorative machine-readable zone, like the two lines at the bottom of a passport page. */
function mrz(p: Profile['passport'], showNumber: boolean) {
  const clean = (s: string) => s.toUpperCase().replace(/[^A-Z ]/g, '').trim();
  const parts = clean(p.fullName).split(/\s+/).filter(Boolean);
  const surname = parts.length > 1 ? parts[parts.length - 1] : parts[0] || '';
  const given = parts.length > 1 ? parts.slice(0, -1).join('<') : '';
  const c3 = A3[p.country] || (p.country + '<');
  const pad = (s: string) => (s + '<'.repeat(44)).slice(0, 44);
  const num = (showNumber ? p.number : p.number.replace(/./g, (ch, i) => (i < p.number.length - 3 ? '<' : ch))).toUpperCase().replace(/[^A-Z0-9<]/g, '');
  const exp = p.expiryDate ? p.expiryDate.slice(2).replace(/-/g, '') : '<<<<<<';
  return [pad(`P<${c3}${surname}<<${given}`), pad(`${(num + '<<<<<<<<<').slice(0, 9)}<${c3}<<<<<<<<<${exp}`)];
}

/** Philippine flag motif: blue and red fields, white triangle, golden sun with eight rays, three stars. */
function PhilippineFlagArt() {
  const star = (cx: number, cy: number, r: number) => {
    const pts = Array.from({ length: 10 }, (_, i) => {
      const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.4 : r;
      return `${(cx + rr * Math.cos(a)).toFixed(1)},${(cy + rr * Math.sin(a)).toFixed(1)}`;
    });
    return <polygon key={`${cx}${cy}`} points={pts.join(' ')} fill="#fcd116" />;
  };
  const rays = Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4, x = 118, y = 200;
    const p = (r: number, da: number) => `${(x + r * Math.cos(a + da)).toFixed(1)},${(y + r * Math.sin(a + da)).toFixed(1)}`;
    return <polygon key={i} points={`${p(34, -0.14)} ${p(78, 0)} ${p(34, 0.14)}`} fill="#fcd116" />;
  });
  return (
    <svg className="pp-art" viewBox="0 0 640 400" preserveAspectRatio="xMinYMid slice" aria-hidden="true">
      <rect width="640" height="200" fill="#0038a8" />
      <rect y="200" width="640" height="200" fill="#ce1126" />
      <polygon points="0,0 346,200 0,400" fill="#ffffff" />
      {rays}
      <circle cx="118" cy="200" r="34" fill="#fcd116" />
      {star(30, 34, 20)}{star(30, 366, 20)}{star(300, 200, 20)}
    </svg>
  );
}

export default function PassportCard({ profile }: { profile: Profile }) {
  const { user } = useApp();
  const [reveal, setReveal] = useState(false);
  const p = profile.passport;
  const st = passportState(profile);
  const isPH = p.country === 'PH';
  const photo = profile.photo || (typeof user?.user_metadata?.avatar_url === 'string' ? user.user_metadata.avatar_url : '');
  const renewBy = p.expiryDate ? fmt(new Date(new Date(p.expiryDate + 'T00:00:00').getTime() - 183 * 864e5).toISOString().slice(0, 10)) : '—';
  const [l1, l2] = mrz(p, reveal);

  return (
    <div className={`passport ${isPH ? 'ph' : 'generic'}`}>
      {isPH ? <PhilippineFlagArt /> : <span className="pp-watermark" aria-hidden="true">{flag(p.country)}</span>}
      <div className="pp-shade" aria-hidden="true" />
      <div className="pp-body">
        <div className="pp-h">
          <span>{isPH ? 'Republika ng Pilipinas · Passport' : `${countryName(p.country)} · Passport`}</span>
          <span className={`pp-badge ${st.state === 'soon' ? 'soon' : st.state === 'expired' ? 'expired' : ''}`}>
            {st.state === 'expired' ? 'Expired' : st.state === 'soon' ? `${st.days} days left` : st.state === 'ok' ? 'Valid' : ''}</span>
        </div>
        <div className="pp-main">
          <div className="pp-photo" aria-hidden="true">
            {photo ? <img src={photo} alt="" referrerPolicy="no-referrer" /> : <span>{(p.fullName || '?').slice(0, 1)}</span>}
          </div>
          <div className="pp-fields">
            <div className="pp-f wide"><div className="k">Name</div><div className="v">{p.fullName || '—'}</div></div>
            <div className="pp-f wide">
              <div className="k">Passport no.</div>
              <div className="v pp-no">{reveal ? p.number || '—' : maskNumber(p.number) || '—'}
                {p.number && <button className="reveal" type="button" onClick={() => setReveal(r => !r)}>{reveal ? 'Hide' : 'Show'}</button>}</div>
            </div>
            <div className="pp-f"><div className="k">Issued</div><div className="v">{fmt(p.issueDate)}</div></div>
            <div className="pp-f"><div className="k">Expires</div><div className="v">{fmt(p.expiryDate)}</div></div>
            <div className="pp-f wide"><div className="k">Renew by (6-month rule)</div><div className="v">{renewBy}</div></div>
          </div>
        </div>
        <div className="pp-mrz" aria-hidden="true"><div>{l1}</div><div>{l2}</div></div>
      </div>
    </div>
  );
}
