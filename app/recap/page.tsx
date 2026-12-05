'use client';

import { Suspense, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useApp, useRequireUser } from '../providers';
import { tripCountries, categoryTotals, grandTotal, isLocal, money, myStats, settle, tripDates, tripDays, type Trip } from '@/lib/ledger';
import { countryName, flag, provinceName } from '@/lib/countries';
import { categoryOf } from '@/lib/categories';
import { airlineBy, flightCode } from '@/lib/flights';
import { useSignedUrl } from '@/lib/media';
import { saveAndShare, toJpeg } from '@/lib/shareImage';
import { MOODS } from '@/components/TripDays';
import { sortFlights } from '@/components/Flights';
import MiniMap from '@/components/MiniMap';

const MOOD_RANK = MOODS.map(m => m[0]);

/** The journal entry worth quoting: the happiest day with something written. */
function bestMoment(T: Trip) {
  const days = Object.entries(T.journal).filter(([, j]) => j.note.trim());
  if (!days.length) return null;
  days.sort((a, b) => (MOOD_RANK.indexOf(a[1].mood) + 1 || 99) - (MOOD_RANK.indexOf(b[1].mood) + 1 || 99) || b[1].note.length - a[1].note.length);
  const [d, j] = days[0];
  const text = j.note.length > 150 ? j.note.slice(0, 147).replace(/\s+\S*$/, '') + '…' : j.note;
  return { d, mood: j.mood, text };
}

function Card({ T }: { T: Trip }) {
  const { sb } = useApp();
  const cover = useSignedUrl(sb, T.cover);
  const L = isLocal(T);
  const V = T.view;
  const total = grandTotal(T);
  const days = tripDays(T);
  const mine = T.me ? myStats(T, T.me) : null;
  const cats = categoryTotals(T);
  const catSum = cats.reduce((s, c) => s + c[1], 0) || 1;
  const where = L ? T.provinces.map(provinceName).slice(0, 3).join(' · ') || 'Philippines' : [...tripCountries(T).map(countryName), ...T.places.slice(0, 3)].join(' · ');
  const moment = bestMoment(T);
  const flights = sortFlights(T.flights).slice(0, 3);
  const settled = T.expenses.length > 0 && settle(T).length === 0;
  const short = (n: number) => money(T, n, V).replace(/\.\d\d$/, '');
  return (
    <>
      <div className="rc-hero" style={cover ? { backgroundImage: `linear-gradient(180deg, rgba(0,0,0,.05) 30%, rgba(8,16,12,.92)), url("${cover}")` } : undefined}>
        <div className="rc-kicker">Trip Ledger · Trip recap</div>
        <div className="rc-title"><span className="rc-flag">{tripCountries(T).map(flag).join('')}</span>{T.name}</div>
        <div className="rc-sub">{where}</div>
        <div className="rc-sub">{tripDates(T)}{days ? ` · ${days} day${days === 1 ? '' : 's'}` : ''}</div>
      </div>
      <div className="rc-body">
        <div className="rc-stats">
          <div><b>{short(total)}</b><span>group total</span></div>
          {mine && <div><b>{short((mine.own + mine.grp) / 100)}</b><span>my share</span></div>}
          {days > 0 && <div><b>{short(total / days)}</b><span>per day</span></div>}
          <div><b>{T.members.length}</b><span>people</span></div>
        </div>

        {(L ? T.provinces.length > 0 : !!T.countryCode) && (
          L ? <MiniMap kind="ph" visited={T.provinces} /> : <MiniMap kind="world" visited={['PH', ...tripCountries(T)]} />
        )}

        {cats.length > 0 && (
          <div className="rc-sec">
            <div className="w-stack">{cats.map(([id, v]) => <i key={id} style={{ flexGrow: v, background: categoryOf(id).color }} />)}</div>
            <div className="w-legend">{cats.slice(0, 4).map(([id, v]) => <span key={id}><i style={{ background: categoryOf(id).color }} />{categoryOf(id).label} {Math.round((v / catSum) * 100)}%</span>)}</div>
          </div>
        )}

        {flights.length > 0 && (
          <div className="rc-flights">
            {flights.map(f => (
              <span key={f.id}>✈ <b>{flightCode(airlineBy(f.airline)?.code ?? '', f.number)}</b> {f.from} → {f.status === 'diverted' && f.landedAt ? <>{f.landedAt} <em>(diverted)</em></> : f.to}</span>
            ))}
          </div>
        )}

        {moment && (
          <blockquote className="rc-quote">
            <span className="rc-mood">{moment.mood || '📔'}</span>
            <p>“{moment.text}”</p>
            <small>{new Date(moment.d + 'T12:00:00').toLocaleDateString('en-PH', { weekday: 'long', month: 'short', day: 'numeric' })}</small>
          </blockquote>
        )}

        <div className="rc-crew">{T.members.slice(0, 12).map(m => <span key={m}>{m}</span>)}{T.members.length > 12 && <span>+{T.members.length - 12}</span>}</div>
        {settled && <div className="rc-settled">🤝 All settled</div>}
        <div className="w-foot">mytrip-ledger.vercel.app</div>
      </div>
    </>
  );
}

function RecapScreen() {
  const id = useSearchParams().get('id') || '';
  const user = useRequireUser();
  const { snap, toast } = useApp();
  const ref = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  if (!user) return <p className="empty center">Loading…</p>;
  const T = snap.trips[id];
  if (!T) return snap.loaded ? <div className="emptybox"><b>Trip not found.</b><Link href="/">Back to my trips</Link></div> : <p className="empty center">Loading trip…</p>;

  async function share() {
    if (!ref.current) return;
    setBusy(true);
    try {
      const blob = await toJpeg(ref.current);
      await saveAndShare(blob, `${T.name.replace(/[^\w\- ]+/g, '').trim() || 'trip'} recap.jpg`, T.name);
      toast('Saved to your phone.');
    } catch { toast('Couldn’t create the image. Take a screenshot instead.'); }
    setBusy(false);
  }

  return (
    <>
      <header className="topbar"><Link className="back" href={`/trip?id=${encodeURIComponent(T.id)}`}>‹ {T.name}</Link></header>
      <div ref={ref} className="recap-card"><Card T={T} /></div>
      <button type="button" className="btn mango block" disabled={busy} onClick={share}>{busy ? 'Creating image…' : 'Save & share recap'}</button>
      <p className="hint center">Saves a JPEG to your phone and opens the share menu.</p>
    </>
  );
}

export default function RecapPage() {
  return <Suspense fallback={<p className="empty center">Loading…</p>}><RecapScreen /></Suspense>;
}
