'use client';

import Link from 'next/link';
import { useApp, useFirstName, useRequireUser } from './providers';
import { peso, tripDates, tripStatus, tripTotalPHP, tripYear, type Trip } from '@/lib/ledger';
import { countryName, flag } from '@/lib/countries';
import { abroadCount, countryVisits } from '@/lib/travel';
import { passportState } from '@/lib/profile';
import { Icon } from '@/components/ui';
import Avatar from '@/components/Avatar';
import { useSignedUrl } from '@/lib/media';

function TripCard({ T }: { T: Trip }) {
  const { sb } = useApp();
  const cover = useSignedUrl(sb, T.cover);
  const local = T.countryCode === 'PH';
  const f = flag(T.countryCode);
  const st = tripStatus(T);
  const where = local ? (T.provinces.length ? `${T.provinces.length} province${T.provinces.length === 1 ? '' : 's'}` : 'Philippines') : countryName(T.countryCode) || T.country;
  return (
    <Link className="tripcard" href={`/trip?id=${encodeURIComponent(T.id)}`}>
      <span className={`flagbox ${local ? 'local' : ''} ${f ? '' : 'txt'} ${cover ? 'photo' : ''}`} aria-hidden="true" style={cover ? { backgroundImage: `url("${cover}")` } : undefined}>
        {cover ? <span className="mini-flag">{f}</span> : f || T.cur}</span>
      <span className="tc-main">
        {(st === 'ongoing' || st === 'upcoming') && <span className={`status ${st}`}>{st === 'ongoing' ? 'Happening now' : 'Upcoming'}</span>}
        <span className="tc-name">{T.name}{T.accounts.length > 1 && <span className="tag soft">shared</span>}</span>
        <span className="tc-meta">{[where, tripDates(T)].filter(Boolean).join(' · ')}</span>
      </span>
      <span className="tc-amt">{peso(tripTotalPHP(T))}<small>{T.members.length} people</small></span>
    </Link>
  );
}

export default function HomePage() {
  const user = useRequireUser();
  const { snap, profile } = useApp();
  const first = useFirstName();
  if (!user) return <p className="empty center">Loading…</p>;

  const list = Object.values(snap.trips).sort((a, b) => {
    const ra = a.startDate || new Date(a.createdAt).toISOString().slice(0, 10);
    const rb = b.startDate || new Date(b.createdAt).toISOString().slice(0, 10);
    return rb.localeCompare(ra) || b.createdAt - a.createdAt;
  });
  const year = new Date().getFullYear();
  const spentThisYear = list.filter(T => tripYear(T) === year).reduce((s, T) => s + tripTotalPHP(T), 0);
  const visits = countryVisits(list, profile);
  const abroad = abroadCount(visits, profile.nationality);
  const pp = passportState(profile);
  const byYear = new Map<number, Trip[]>();
  for (const T of list) { const y = tripYear(T); byYear.set(y, [...(byYear.get(y) || []), T]); }

  return (
    <>
      <header className="hello">
        <div>
          <p className="hint">{first ? `Hi, ${first}` : 'Welcome'}</p>
          <h1>My trips</h1>
        </div>
        <Link href="/profile" aria-label="Profile" style={{ textDecoration: 'none' }}><Avatar /></Link>
      </header>

      {(pp.state === 'soon' || pp.state === 'expired') && (
        <Link href="/profile" className={`alert ${pp.state === 'expired' ? 'bad' : 'warn'}`} style={{ textDecoration: 'none' }}>
          <span><Icon.passport /></span>
          <span><b>{pp.state === 'expired' ? 'Your passport has expired' : `Your passport expires in ${pp.days} days`}</b>
            Many countries require 6 months of validity. Tap to see your passport details.</span>
        </Link>
      )}

      <div className="stats">
        <Link href="/map" className="stat hl"><span className="k">Countries</span><span className="v">{abroad}</span><small>visited abroad</small></Link>
        <div className="stat"><span className="k">Trips</span><span className="v">{list.length}</span><small>all time</small></div>
        <div className="stat"><span className="k">Spent in {year}</span><span className="v sm">{peso(spentThisYear).replace(/\.\d\d$/, '')}</span><small>your trips</small></div>
      </div>

      {list.some(T => tripYear(T) === year) && (
        <Link href="/wrapped" className="wrapped-banner"><span><b>Your {year} in travel</b><br /><span style={{ opacity: .8, fontSize: 13 }}>Trips, countries, days away, top buddy</span></span><span className="go">See Wrapped</span></Link>
      )}

      {snap.sync === 'offline' && <p className="note">You&apos;re offline. Changes are saved on this phone and will sync later.</p>}

      {!snap.loaded ? (
        <p className="empty">Loading your trips…</p>
      ) : list.length ? (
        [...byYear.entries()].map(([y, ts]) => (
          <section key={y} className="stack" style={{ gap: 10 }}>
            <div className="section-h"><h2>{y}</h2><span className="hint num">{peso(ts.reduce((s, T) => s + tripTotalPHP(T), 0))}</span></div>
            <div className="trips">{ts.map(T => <TripCard key={T.id} T={T} />)}</div>
          </section>
        ))
      ) : (
        <div className="emptybox">
          <b>No trips yet</b>
          <span>Start a trip to split expenses with friends, or import one from a backup.</span>
          <Link className="btn mango" href="/new">Start a trip</Link>
        </div>
      )}
    </>
  );
}
