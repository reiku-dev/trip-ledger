'use client';

import { countryName, flag } from '@/lib/countries';
import { passportState, type Profile } from '@/lib/profile';

const fmt = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-PH', { month: 'long', day: 'numeric', year: 'numeric' });

/** The passport reminder: which passport and when it expires. Nothing else about it is kept. */
export default function PassportCard({ profile }: { profile: Profile }) {
  const p = profile.passport;
  const st = passportState(profile);
  const years = st.days !== null ? Math.floor(st.days / 365) : 0;
  const left = st.days === null ? '' : st.days < 0 ? 'Expired' : st.days < 62 ? `${st.days} days left` : years >= 1 ? `${years} year${years > 1 ? 's' : ''} left` : `${Math.floor(st.days / 30.4)} months left`;
  return (
    <div className="card pp-rem">
      <span className="flagdot" aria-hidden="true">{flag(p.country)}</span>
      <span className="pp-rem-t"><b>{countryName(p.country)} passport</b><small>Expires {fmt(p.expiryDate)}</small></span>
      <span className={`chip ${st.state === 'expired' ? 'neg' : st.state === 'soon' ? 'warn' : ''}`}>{left}</span>
    </div>
  );
}
