'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon } from './ui';

const ITEMS = [
  { href: '/', label: 'Trips', I: Icon.trips },
  { href: '/new', label: 'New trip', I: Icon.plus },
  { href: '/map', label: 'Map', I: Icon.map },
  { href: '/profile', label: 'Profile', I: Icon.user },
];

export default function BottomNav() {
  const path = usePathname();
  return (
    <nav className="bottomnav" aria-label="Main">
      <ul>
        {ITEMS.map(({ href, label, I }) => (
          <li key={href}>
            <Link href={href} aria-current={path === href ? 'page' : undefined}>
              <span className="pill"><I /></span>
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
