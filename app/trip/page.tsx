'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useApp, useRequireUser } from '../providers';
import TripLedger from '@/components/TripLedger';

// One page for every trip (/trip?id=...), so the installed app can open any trip offline.
function TripScreen() {
  const id = useSearchParams().get('id') || '';
  const user = useRequireUser();
  const { snap } = useApp();
  if (!user) return <p className="empty center">Loading…</p>;
  const trip = snap.trips[id];
  if (!trip) {
    return snap.loaded ? (
      <>
        <header className="topbar"><Link className="back" href="/">‹ My trips</Link></header>
        <div className="emptybox"><b>Trip not found.</b><span>It may have been deleted on another device.</span></div>
      </>
    ) : (
      <p className="empty center">Loading trip…</p>
    );
  }
  return <TripLedger key={trip.id} trip={trip} />;
}

export default function TripPage() {
  return (
    <Suspense fallback={<p className="empty center">Loading…</p>}>
      <TripScreen />
    </Suspense>
  );
}
