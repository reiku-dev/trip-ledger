'use client';

import Link from 'next/link';
import { useApp } from '@/app/providers';
import { countryName, flag } from '@/lib/countries';
import { todayYmd, tripCountries, type Trip } from '@/lib/ledger';
import { isAbroad, passportForTrip, visaFor, visaRulesUrl, type VisaStatus } from '@/lib/visa';
import { formsFor, noFormCountries } from '@/lib/arrival';

const fmt = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
const CHIP: Record<VisaStatus, [string, string]> = { free: ['No visa usually', 'pos'], needed: ['Visa needed', 'neg'], have: ['You have a visa', 'pos'], check: ['Check', ''] };

/** Trip Overview, for trips abroad that haven't ended: passport validity and visas. */
export function TravelDocsCard({ T }: { T: Trip }) {
  const { profile } = useApp();
  if (!isAbroad(T, profile) || ((T.endDate || T.startDate) && (T.endDate || T.startDate) < todayYmd())) return null;
  const pp = passportForTrip(T, profile);
  const visas = visaFor(T, profile);
  const forms = formsFor(tripCountries(T), profile.nationality);
  const noForm = noFormCountries(tripCountries(T), profile.nationality);
  return (
    <section className="card docs">
      <h2>Travel documents</h2>
      <ul>
        <li>
          <span className="docs-t"><b>Passport</b>
            <small className={pp.state === 'short' || pp.state === 'expired' ? 'neg' : ''}>
              {pp.state === 'none' ? (profile.passport.expiryDate ? 'Add the trip dates to check it.' : 'Add your passport’s expiry date to check it.')
                : pp.state === 'expired' ? `Expires ${fmt(profile.passport.expiryDate)}, before the trip ends. Renew it first.`
                : pp.state === 'short' ? `Expires ${fmt(profile.passport.expiryDate)}, less than 6 months after the trip. Many countries won’t let you in.`
                : `Valid until ${fmt(profile.passport.expiryDate)}, more than 6 months after the trip.`}
            </small></span>
          {pp.state === 'none' && !profile.passport.expiryDate ? <Link className="btn soft sm" href="/profile">Add</Link>
            : <span className={`chip ${pp.state === 'ok' ? 'pos' : pp.state === 'none' ? '' : 'neg'}`}>{pp.state === 'ok' ? 'OK' : pp.state === 'none' ? '—' : 'Renew'}</span>}
        </li>
        {visas.map(v => (
          <li key={v.code}>
            <span className="docs-t"><b>{flag(v.code)} {countryName(v.code)}</b><small>{v.note}</small></span>
            <span className={`chip ${CHIP[v.status][1]}`}>{CHIP[v.status][0]}</span>
          </li>
        ))}
      </ul>
      {forms.length > 0 && (
        <>
          <h3 className="docs-sub">Forms to fill in before you fly</h3>
          <ul>
            {forms.map(f => (
              <li key={f.url}>
                <span className="docs-t"><b>{f.name}{f.optional && <span className="tag soft">optional</span>}</b><small>{f.when}</small></span>
                <a className="btn soft sm" href={f.url} target="_blank" rel="noopener noreferrer">Open</a>
              </li>
            ))}
          </ul>
          {noForm.length > 0 && <p className="hint">{noForm.map(c => countryName(c)).join(', ')}: no online arrival form that we know of. Your airline will tell you if there&apos;s a paper card on the plane.</p>}
          <p className="hint">These are the official sites, and they&apos;re free. Don&apos;t pay look-alike sites that charge a fee.</p>
        </>
      )}
      <p className="hint">Visa rules change. Confirm with the embassy or your airline before you book. <a href={visaRulesUrl(profile.nationality)} target="_blank" rel="noopener noreferrer">See current visa rules</a> · <Link href="/profile">Saved visas</Link></p>
    </section>
  );
}
