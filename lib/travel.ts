// Places visited, combining trips in the app with places marked in the profile.
import { tripCountries, tripStatus, type Trip } from './ledger';
import type { Profile } from './profile';

/** Upcoming trips don't count until they start.
 * country code -> number of trips there (0 = marked as visited before using the app) */
export function countryVisits(trips: Trip[], profile: Profile) {
  const m = new Map<string, number>();
  for (const c of profile.visitedCountries) m.set(c, 0);
  for (const t of trips) if (tripStatus(t) !== 'upcoming') for (const c of tripCountries(t)) m.set(c, (m.get(c) || 0) + 1);
  return m;
}

/** PH province code -> number of local trips that went there (0 = marked in profile) */
export function provinceVisits(trips: Trip[], profile: Profile) {
  const m = new Map<string, number>();
  for (const c of profile.visitedProvinces) m.set(c, 0);
  for (const t of trips) if (t.countryCode === 'PH' && tripStatus(t) !== 'upcoming') for (const p of t.provinces) m.set(p, (m.get(p) || 0) + 1);
  return m;
}

/** Countries visited abroad (excludes the home country). */
export const abroadCount = (visits: Map<string, number>, home: string) => [...visits.keys()].filter(c => c !== home).length;

/** Fill level 0..3 for a visit count, or -1 if never visited. */
export const level = (n: number | undefined) => (n === undefined ? -1 : n === 0 ? 0 : n === 1 ? 1 : n === 2 ? 2 : 3);
export const LEVEL_FILL = ['var(--map-v0)', 'var(--map-v1)', 'var(--map-v2)', 'var(--map-v3)'];
