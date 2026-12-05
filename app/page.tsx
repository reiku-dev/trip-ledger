'use client';

import Link from 'next/link';
import { useApp, useFirstName, useRequireUser } from './providers';
import { conv, myStats, peso, toConfirm, todayYmd, tripCountries, tripDates, tripStatus, tripTotalPHP, tripYear, ymdToMs, type Trip } from '@/lib/ledger';
import { countryName, flag } from '@/lib/countries';
import { abroadCount, countryVisits } from '@/lib/travel';
import { passportState } from '@/lib/profile';
import { Icon } from '@/components/ui';
import Avatar from '@/components/Avatar';
import { NotifyNudge } from '@/components/Notify';
import { useSignedUrl } from '@/lib/media';
import { airlineBy, airportName, flightCode } from '@/lib/flights';
import { fmtTime, sortFlights } from '@/components/Flights';

function TripCard({ T }: { T: Trip }) {
  const { sb } = useApp();
  const cover = useSignedUrl(sb, T.cover);
  const local = T.countryCode === 'PH';
  const f = tripCountries(T).map(flag).join('');
  const st = tripStatus(T);
  const where = local ? (T.provinces.length ? `${T.provinces.length} province${T.provinces.length === 1 ? '' : 's'}` : 'Philippines') : tripCountries(T).map(countryName).join(' & ') || T.country;
  return (
    <Link className="tripcard" href={`/trip?id=${encodeURIComponent(T.id)}`}>
      <span className={`flagbox ${local ? 'local' : ''} ${f ? '' : 'txt'} ${cover ? 'photo' : ''}`} aria-hidden="true" style={cover ? { backgroundImage: `url("${cover}")` } : undefined}>
        {cover ? <span className="mini-flag">{f}</span> : f || T.cur}</span>
      <span className="tc-main">
        {(st === 'ongoing' || st === 'upcoming') && <span className={`status ${st}`}>{st === 'ongoing' ? 'Happening now' : 'Upcoming'}</span>}
        <span className="tc-name">{T.name}{T.accounts.length > 1 && <span className="tag soft">shared</span>}{toConfirm(T).length > 0 && <span className="tag">{toConfirm(T).length} to confirm</span>}</span>
        <span className="tc-meta">{[where, tripDates(T)].filter(Boolean).join(' · ')}</span>
      </span>
      <span className="tc-amt">{peso(tripTotalPHP(T))}<small>{T.members.length} people</small></span>
    </Link>
  );
}

/** The next trip coming up, or the one happening now. */
function Countdown({ list }: { list: Trip[] }) {
  const today = todayYmd();
  const now = list.filter(T => T.startDate && T.startDate <= today && (T.endDate || T.startDate) >= today).sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
  const next = list.filter(T => T.startDate > today).sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
  const T = now || next;
  if (!T) return null;
  const where = T.countryCode === 'PH' ? (T.places[0] || 'your trip') : countryName(T.countryCode) || T.name;
  const days = Math.round((ymdToMs(T.startDate) - ymdToMs(today)) / 864e5);
  const total = Math.round((ymdToMs(T.endDate || T.startDate) - ymdToMs(T.startDate)) / 864e5) + 1;
  const dayN = Math.round((ymdToMs(today) - ymdToMs(T.startDate)) / 864e5) + 1;
  const done = T.checklist.filter(c => c.done).length;
  const planned = T.plan.filter(p => p.day === today);
  const fl = sortFlights(T.flights.filter(f => f.date && f.date >= today))[0];
  const flLine = fl ? ['✈ ' + (flightCode(airlineBy(fl.airline)?.code ?? '', fl.number) || 'Flight'), fl.date === today ? 'today' : '', fl.dep && fmtTime(fl.dep), fl.terminal && `Terminal ${fl.terminal.replace(/^t(erminal)?\s*/i, '')}`].filter(Boolean).join(' · ') : '';
  // Route from the first flight there, e.g. MNL → MPH, when flights are added.
  const out = sortFlights(T.flights.filter(f => f.from && f.to))[0];
  const city = (c: string) => (airportName(c).split(/[,(]/)[0] || '').replace(/ (International )?Airport$/i, '').trim();
  const share = myShare(T);
  return (
    <Link href={`/trip?id=${encodeURIComponent(T.id)}`} className={`pass ${now ? 'now' : ''}`}>
      <span className="pass-top">
        <span className="pass-k">{now ? 'Happening now' : 'Next trip'}</span>
        <span className="pass-chip">{now ? `Day ${dayN} of ${total}` : days === 1 ? 'Tomorrow' : `In ${days} days`}</span>
      </span>
      {out && !now ? (
        <span className="pass-route">
          <span className="pass-code"><b>{out.from.toUpperCase()}</b><small>{city(out.from) || ' '}</small></span>
          <span className="pass-line" aria-hidden="true"><i /><Icon.plane /><i /></span>
          <span className="pass-code end"><b>{out.to.toUpperCase()}</b><small>{city(out.to) || ' '}</small></span>
        </span>
      ) : (
        <span className="pass-count"><b>{now ? dayN : days}</b><span>{now ? `of ${total} days in ${where}` : `${days === 1 ? 'day' : 'days'} to ${where}`}</span></span>
      )}
      <span className="pass-name">{flag(T.countryCode)} {T.name}</span>
      {(flLine || planned.length > 0) && (
        <span className="pass-note">{flLine}{flLine && planned.length > 0 ? ' · ' : ''}{planned.length > 0 && `Today: ${planned.slice(0, 2).map(p => p.title).join(', ')}${planned.length > 2 ? ` +${planned.length - 2}` : ''}`}</span>
      )}
      <span className="pass-tear" aria-hidden="true" />
      <span className="pass-stub">
        <span><small>Dates</small><b>{shortDates(T)}</b></span>
        <span><small>Group</small><b>{T.members.length} {T.members.length === 1 ? 'person' : 'people'}</b></span>
        {T.checklist.length > 0
          ? <span><small>Ready</small><b>{done} of {T.checklist.length}</b></span>
          : <span><small>Your share</small><b>{share === null ? '—' : peso(share)}</b></span>}
      </span>
    </Link>
  );
}

/** "Apr 10–13" or "Apr 28 – May 2": short enough for the card. */
function shortDates(T: Trip) {
  if (!T.startDate) return '—';
  const f = (d: string, o: Intl.DateTimeFormatOptions) => new Date(ymdToMs(d)).toLocaleDateString('en-PH', o);
  const end = T.endDate || T.startDate;
  if (end === T.startDate) return f(T.startDate, { month: 'short', day: 'numeric' });
  return T.startDate.slice(0, 7) === end.slice(0, 7)
    ? `${f(T.startDate, { month: 'short', day: 'numeric' })}–${f(end, { day: 'numeric' })}`
    : `${f(T.startDate, { month: 'short', day: 'numeric' })} – ${f(end, { month: 'short', day: 'numeric' })}`;
}

/** What you've spent on this trip so far, in pesos (null if you aren't on it). */
function myShare(T: Trip) {
  if (!T.me) return null;
  const s = myStats(T, T.me);
  return s ? conv(T, (s.own + s.grp) / 100, T.view, 'PHP') : null;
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

      <NotifyNudge />
      <Countdown list={list} />

      <div className="stats">
        <Link href="/map" className="stat hl"><span className="k">Countries</span><span className="v">{abroad}</span><small>visited abroad</small></Link>
        <div className="stat"><span className="k">Trips</span><span className="v">{list.length}</span><small>all time</small></div>
        <div className="stat"><span className="k">Spent in {year}</span><span className="v sm">{peso(spentThisYear).replace(/\.\d\d$/, '')}</span><small>your trips</small></div>
      </div>

      {list.some(T => tripYear(T) === year) && (
        <Link href="/wrapped" className="wrapped-banner"><span><b>Your {year} in travel</b><br /><span style={{ opacity: .8, fontSize: 'var(--fs-s)' }}>Trips, countries, days away, top buddy</span></span><span className="go">See Wrapped</span></Link>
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
