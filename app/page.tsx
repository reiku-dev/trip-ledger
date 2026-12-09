'use client';

import Link from 'next/link';
import { useApp, useFirstName, useRequireUser } from './providers';
import { conv, money, myStats, peso, settle, toConfirm, todayYmd, tripCountries, tripDates, tripStatus, tripTotalPHP, tripYear, ymdToMs, type Trip } from '@/lib/ledger';
import { countryName, flag } from '@/lib/countries';
import { abroadCount, countryVisits } from '@/lib/travel';
import { passportState } from '@/lib/profile';
import { Icon } from '@/components/ui';
import Avatar from '@/components/Avatar';
import { NotifyNudge } from '@/components/Notify';
import { useSignedUrl } from '@/lib/media';
import { airlineBy, flightCode } from '@/lib/flights';
import { fmtTime, sortFlights } from '@/components/Flights';
import { MonthChart } from '@/components/Trends';
import { categoryOf } from '@/lib/categories';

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
  const share = myShare(T);
  const note = [out && !now ? `${out.from.toUpperCase()} → ${out.to.toUpperCase()}` : '', flLine.replace(/^✈ /, ''),
    planned.length ? `Today: ${planned.slice(0, 2).map(p => p.title).join(', ')}${planned.length > 2 ? ` +${planned.length - 2}` : ''}` : ''].filter(Boolean).join(' · ');
  return (
    <section className="stack" style={{ gap: 8 }}>
      <h2 className="lbl">{now ? 'Happening now' : 'Next trip'}</h2>
      <Link href={`/trip?id=${encodeURIComponent(T.id)}`} className="next">
        <span className="next-top">
          <span className="flagdot" aria-hidden="true">{flag(T.countryCode)}</span>
          <span className="next-main"><b>{T.name}</b><small>{shortDates(T)}{T.endDate && T.startDate ? `, ${T.startDate.slice(0, 4)}` : ''} · {T.members.length} {T.members.length === 1 ? 'person' : 'people'}</small></span>
          <span className="chip">{now ? `Day ${dayN} of ${total}` : days === 1 ? 'Tomorrow' : `${days} days`}</span>
        </span>
        {note && <span className="next-note">{note}</span>}
        <span className="next-stats">
          <span><small>Spent</small><b>{peso(tripTotalPHP(T))}</b></span>
          <span><small>Your share</small><b>{share === null ? '—' : peso(share)}</b></span>
          {T.checklist.length > 0
            ? <span><small>Checklist</small><b>{done} of {T.checklist.length}</b></span>
            : <span><small>Where</small><b>{where}</b></span>}
        </span>
      </Link>
    </section>
  );
}

/** Other trips coming up after the one in the countdown. */
function ComingUp({ list }: { list: Trip[] }) {
  const today = todayYmd();
  const up = list.filter(T => T.startDate > today).sort((a, b) => a.startDate.localeCompare(b.startDate)).slice(1, 4);
  if (!up.length) return null;
  return (
    <section className="card">
      <h2>Also coming up</h2>
      <div className="list">
        {up.map(T => {
          const days = Math.round((ymdToMs(T.startDate) - ymdToMs(today)) / 864e5);
          return (
            <Link key={T.id} href={`/trip?id=${encodeURIComponent(T.id)}`} className="item" style={{ textDecoration: 'none', color: 'inherit' }}>
              <span className="lead" aria-hidden="true">{flag(T.countryCode)}</span>
              <span className="t">{T.name}</span>
              <span className="s">{shortDates(T)} · {T.members.length} {T.members.length === 1 ? 'person' : 'people'}</span>
              <span className="v">{days < 31 ? `${days} days` : `${Math.round(days / 7)} weeks`}</span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

/** The latest expenses from all your trips. */
function RecentExpenses({ list }: { list: Trip[] }) {
  const rows = list.flatMap(T => T.expenses.map(e => ({ T, e }))).sort((a, b) => (b.e.at || 0) - (a.e.at || 0)).slice(0, 5);
  if (!rows.length) return null;
  return (
    <section className="card">
      <h2>Recent expenses</h2>
      <div className="list">
        {rows.map(({ T, e }) => (
          <Link key={T.id + e.id} href={`/trip?id=${encodeURIComponent(T.id)}`} className="item" style={{ textDecoration: 'none', color: 'inherit' }}>
            <span className="lead"><span className="dot" style={{ background: categoryOf(e.category).color }} /></span>
            <span className="t">{e.desc}</span>
            <span className="s">{T.name} · {e.paid ? `${e.paid} paid` : categoryOf(e.category).label}{e.at ? ` · ${new Date(e.at).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })}` : ''}</span>
            <span className="v">{money(T, e.amt, e.cur)}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

/** What you owe and are owed across all your trips, in pesos. */
function MoneySummary({ list }: { list: Trip[] }) {
  let owe = 0, owed = 0;
  const oweTo = new Set<string>(), owedBy = new Set<string>();
  for (const T of list) {
    if (!T.me) continue;
    for (const [f, t, c] of settle(T)) {
      const php = conv(T, c / 100, T.view, 'PHP');
      if (f === T.me) { owe += php; oweTo.add(t); }
      if (t === T.me) { owed += php; owedBy.add(f); }
    }
  }
  if (owe < 1 && owed < 1) return null;
  const who = (s: Set<string>, pre: string) => (s.size === 1 ? `${pre} ${[...s][0]}` : `${pre} ${s.size} people`);
  return (
    <section className="moneysum">
      <div><small>You owe</small><b className={owe >= 1 ? 'neg' : ''}>{peso(Math.round(owe))}</b><small>{owe >= 1 ? who(oweTo, 'to') : 'All paid'}</small></div>
      <div><small>You&apos;re owed</small><b className={owed >= 1 ? 'pos' : ''}>{peso(Math.round(owed))}</b><small>{owed >= 1 ? who(owedBy, 'from') : 'Nothing pending'}</small></div>
    </section>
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
  const spentAll = list.reduce((s, T) => s + tripTotalPHP(T), 0);
  const upcoming = list.filter(T => T.startDate > todayYmd()).length;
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
          <h1>Trips</h1>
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
      <MoneySummary list={list} />
      <Countdown list={list} />

      <div className="stats">
        <Link href="/map" className="stat hl"><span className="k">Countries</span><span className="v">{abroad}</span><small>visited abroad</small></Link>
        <div className="stat"><span className="k">Trips</span><span className="v">{list.length}</span><small>{upcoming ? `${upcoming} upcoming` : 'all time'}</small></div>
        <div className="stat"><span className="k">Spent in {year}</span><span className="v sm">{peso(spentThisYear).replace(/\.\d\d$/, '')}</span><small>{peso(spentAll).replace(/\.\d\d$/, '')} all time</small></div>
      </div>

      <div className="entry-row">
        <Link href="/calendar" className="cal-entry">📅 <b>Calendar</b></Link>
        <Link href="/spending" className="cal-entry">📊 <b>Spending</b></Link>
        <Link href="/convert" className="cal-entry">💱 <b>Converter</b></Link>
        <Link href="/guides" className="cal-entry">📖 <b>Guides</b></Link>
      </div>
      <ComingUp list={list} />
      <MonthChart trips={list} year={year} />
      <RecentExpenses list={list} />

      {list.some(T => tripYear(T) === year) && (
        <Link href="/wrapped" className="wrapped-banner"><span><b>Your {year} in travel</b><br /><span style={{ opacity: .8, fontSize: 'var(--fs-s)' }}>Trips, countries, days away, top buddy</span></span><span className="go">Open Insights</span></Link>
      )}

      {snap.sync === 'offline' && <p className="note">You&apos;re offline. Changes are saved on this phone and will sync later.</p>}

      {!snap.loaded ? (
        <p className="empty">Loading your trips…</p>
      ) : list.length ? (
        [...byYear.entries()].map(([y, ts]) => (
          <section key={y} className="stack" style={{ gap: 10 }}>
            <div className="section-h"><h2 className="lbl">{y}</h2><span className="hint num">{peso(ts.reduce((s, T) => s + tripTotalPHP(T), 0))}</span></div>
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
