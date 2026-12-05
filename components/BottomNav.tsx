'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon } from './ui';

/** Ask the open trip to start a new expense (the + in the middle of the bar). */
export const ADD_EVENT = 'tl-add-expense';

const LEFT = [
  { href: '/', label: 'Trips', I: Icon.trips },
  { href: '/map', label: 'Map', I: Icon.map },
];
const RIGHT = [
  { href: '/wrapped', label: 'Insights', I: Icon.chart },
  { href: '/profile', label: 'Profile', I: Icon.user },
];

/** The phone's bottom bar, the same on every page. Inside a trip, + adds an expense; elsewhere it starts a new trip. */
export default function BottomNav() {
  const path = usePathname();
  const inTrip = path === '/trip';
  const item = ({ href, label, I }: (typeof LEFT)[number]) => {
    const on = href === '/' ? path === '/' || inTrip : path === href;
    return (
      <li key={href}>
        <Link href={href} aria-current={on ? 'page' : undefined}><span className="pill"><I /></span><span className="lbl">{label}</span></Link>
      </li>
    );
  };
  return (
    <nav className="bottomnav" aria-label="Main">
      <ul>
        {LEFT.map(item)}
        <li className="add">
          {inTrip
            ? <button type="button" aria-label="Add expense" onClick={() => window.dispatchEvent(new Event(ADD_EVENT))}><Icon.plus /><span className="lbl">Add expense</span></button>
            : <Link href="/new" aria-label="New trip"><Icon.plus /><span className="lbl">New trip</span></Link>}
        </li>
        {RIGHT.map(item)}
      </ul>
    </nav>
  );
}
