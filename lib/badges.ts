// Travel badges, worked out from your trips. Nothing is stored: they're earned the moment the trips show it.
import { balances, settle, tripDays, tripStatus, type Trip } from './ledger';
import type { Profile } from './profile';
import { countryVisits, provinceVisits } from './travel';

export interface Badge { id: string; icon: string; name: string; how: string; got: boolean; progress?: [number, number] }

// PSGC region of a province code: Luzon, Visayas or Mindanao.
const ISLAND: Record<string, 'L' | 'V' | 'M'> = {
  '1': 'L', '2': 'L', '3': 'L', '4': 'L', '5': 'L', '13': 'L', '14': 'L', '17': 'L',
  '6': 'V', '7': 'V', '8': 'V', '18': 'V',
  '9': 'M', '10': 'M', '11': 'M', '12': 'M', '16': 'M', '19': 'M',
};
const islandOf = (code: string) => ISLAND[code.slice(0, code.length - 8)];

export function badges(trips: Trip[], profile: Profile): Badge[] {
  const done = trips.filter(t => tripStatus(t) !== 'upcoming');
  const home = profile.nationality || 'PH';
  const countries = [...countryVisits(trips, profile).keys()].filter(c => c !== home).length;
  const provs = [...provinceVisits(trips, profile).keys()];
  const islands = new Set(provs.map(islandOf).filter(Boolean));
  const byYear = new Map<number, number>();
  for (const t of done) { const y = t.startDate ? +t.startDate.slice(0, 4) : new Date(t.createdAt).getFullYear(); byYear.set(y, (byYear.get(y) || 0) + 1); }
  const bestYear = Math.max(0, ...byYear.values());
  const myExpenses = trips.reduce((n, t) => n + t.expenses.filter(e => e.paid === t.me).length, 0);
  const allExpenses = trips.reduce((n, t) => n + t.expenses.length, 0);
  const longest = Math.max(0, ...done.map(tripDays));
  const crew = Math.max(0, ...trips.map(t => t.members.length));
  const journal = trips.reduce((n, t) => n + Object.keys(t.journal).length, 0);
  const flights = trips.flatMap(t => t.flights.filter(f => !f.who.length || f.who.includes(t.me)));
  const early = flights.some(f => f.dep && f.dep < '06:00');
  const diverted = flights.some(f => f.status === 'diverted');
  const treasurer = trips.some(t => t.fund?.holder === t.me);
  const settled = trips.some(t => t.members.length >= 3 && t.expenses.length > 0 && settle(t).length === 0 && tripStatus(t) !== 'upcoming');
  const topPayer = trips.some(t => {
    if (t.members.length < 3 || !t.me) return false;
    const { paid } = balances(t);
    return Object.entries(paid).every(([m, v]) => m === t.me || v <= paid[t.me]) && paid[t.me] > 0;
  });
  const weekend = done.some(t => { const d = tripDays(t); return d >= 2 && d <= 3; });

  const b = (id: string, icon: string, name: string, how: string, have: number, need: number): Badge =>
    ({ id, icon, name, how, got: have >= need, progress: need > 1 ? [Math.min(have, need), need] : undefined });
  return [
    b('first', '✈️', 'First Trip', 'Log your first trip', done.length, 1),
    b('stamp', '🛂', 'Passport Stamped', 'Travel abroad', countries, 1),
    b('globe5', '🌏', 'Globetrotter', 'Visit 5 countries', countries, 5),
    b('globe10', '🗺️', 'World Explorer', 'Visit 10 countries', countries, 10),
    b('prov5', '🏝️', 'Island Hopper', 'Visit 5 PH provinces', provs.length, 5),
    b('prov20', '🇵🇭', 'Province Collector', 'Visit 20 PH provinces', provs.length, 20),
    b('lvm', '⛵', 'Luzon, Visayas, Mindanao', 'Visit all three island groups', islands.size, 3),
    b('jet', '🛫', 'Jetsetter', 'Take 3 trips in one year', bestYear, 3),
    b('long', '🧳', 'Long Haul', 'Go on a trip of 7 days or more', longest, 7),
    b('weekend', '🎒', 'Weekend Warrior', 'Take a 2 or 3 day trip', weekend ? 1 : 0, 1),
    b('squad', '👯', 'Squad Goals', 'Travel with 8 or more people', crew, 8),
    b('payer', '💳', 'Always Pays First', 'Pay the most on a group trip', topPayer ? 1 : 0, 1),
    b('treasurer', '💰', 'Treasurer', 'Hold a trip’s common fund', treasurer ? 1 : 0, 1),
    b('settled', '🤝', 'All Settled', 'Settle a group trip completely', settled ? 1 : 0, 1),
    b('ledger', '🧾', 'Ledger Keeper', 'Log 50 expenses', allExpenses, 50),
    b('mine20', '🧮', 'Big Spender', 'Pay for 20 expenses yourself', myExpenses, 20),
    b('journal', '📔', 'Storyteller', 'Write journal entries for 5 days', journal, 5),
    b('early', '🌅', 'Early Bird', 'Fly before 6 AM', early ? 1 : 0, 1),
    b('diverted', '🔀', 'Plot Twist', 'Have a flight diverted', diverted ? 1 : 0, 1),
  ];
}
