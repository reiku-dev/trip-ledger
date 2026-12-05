'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useApp } from '@/app/providers';
import { Icon } from './ui';
import Avatar from './Avatar';

const ITEMS = [
  { href: '/', label: 'Trips', I: Icon.trips },
  { href: '/map', label: 'Travel map', I: Icon.map },
  { href: '/wrapped', label: 'Insights', I: Icon.chart },
  { href: '/profile', label: 'Profile', I: Icon.user },
];

/** Left-hand menu on computers and big tablets (the phone uses the bottom bar). */
export default function SideNav() {
  const path = usePathname();
  const { snap, profile, user } = useApp();
  const trips = Object.values(snap.trips).sort((a, b) => (b.startDate || '').localeCompare(a.startDate || '') || b.updatedAt - a.updatedAt).slice(0, 8);
  const here = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('id') : null;
  const name = profile.displayName || (user?.user_metadata?.full_name as string) || '';
  return (
    <nav className="sidenav" aria-label="Main">
      <Link href="/" className="brand"><img src="/icons/icon-192.png" alt="" width={32} height={32} /><span>Trip Ledger</span></Link>
      <Link href="/new" className="btn block side-new"><Icon.plus />New trip</Link>
      <ul>
        {ITEMS.map(({ href, label, I }) => (
          <li key={href}><Link href={href} aria-current={path === href ? 'page' : undefined}><I />{label}</Link></li>
        ))}
      </ul>
      {trips.length > 0 && (
        <>
          <span className="side-h">Your trips</span>
          <ul className="side-trips">
            {trips.map(T => (
              <li key={T.id}><Link href={`/trip?id=${encodeURIComponent(T.id)}`} aria-current={path === '/trip' && here === T.id ? 'page' : undefined}>
                <span className="side-flag" aria-hidden="true">{T.countryCode ? String.fromCodePoint(...[...T.countryCode.toUpperCase()].map(c => 127397 + c.charCodeAt(0))) : '✈'}</span>
                <span className="side-t">{T.name}</span></Link></li>
            ))}
          </ul>
        </>
      )}
      <Link href="/profile" className="side-me"><Avatar /><span>{name || 'Profile'}</span></Link>
    </nav>
  );
}
