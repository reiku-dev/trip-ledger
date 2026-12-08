// Travel documents for a trip: is the passport valid long enough, and is a visa usually needed?
// Visa rules change, so this only says what's been stable for years and always links to where to confirm.
import type { Profile } from './profile';
import { tripCountries, type Trip } from './ledger';

export type VisaStatus = 'free' | 'needed' | 'have' | 'check';
export interface VisaInfo { code: string; status: VisaStatus; note: string }

// Philippine passport holders. ASEAN countries let each other's citizens visit without a visa;
// Hong Kong and Macau have allowed Filipinos in visa-free for many years.
const PH_FREE = new Set(['BN', 'KH', 'ID', 'LA', 'MY', 'MM', 'SG', 'TH', 'VN', 'HK', 'MO']);
// Long-standing visa requirements for Filipino tourists.
const PH_NEEDED = new Set(['JP', 'KR', 'US', 'GB', 'CA', 'AU', 'NZ', 'IE',
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IS', 'IT', 'LV', 'LI', 'LT', 'LU', 'MT', 'NL', 'NO', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'CH']);
const SCHENGEN = new Set(['AT', 'BE', 'BG', 'HR', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IS', 'IT', 'LV', 'LI', 'LT', 'LU', 'MT', 'NL', 'NO', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'CH']);

/** Wikipedia keeps an up-to-date, sourced list per nationality. */
const DEMONYM: Record<string, string> = { PH: 'Philippine', US: 'United_States', JP: 'Japanese', KR: 'South_Korean', SG: 'Singaporean', MY: 'Malaysian', ID: 'Indonesian', TH: 'Thai', VN: 'Vietnamese', IN: 'Indian', CN: 'Chinese', AU: 'Australian', GB: 'British', CA: 'Canadian' };
export const visaRulesUrl = (nationality: string) =>
  DEMONYM[nationality] ? `https://en.wikipedia.org/wiki/Visa_requirements_for_${DEMONYM[nationality]}_citizens` : 'https://en.wikipedia.org/wiki/Visa_requirements';

/** The last day of the trip (or the first, if only that is set). */
const lastDay = (T: Trip) => T.endDate || T.startDate || '';

/** A trip outside your own country. */
export const isAbroad = (T: Trip, p: Profile) => tripCountries(T).some(c => c !== p.nationality);

/** Visa outlook for each country of the trip that isn't your own. */
export function visaFor(T: Trip, p: Profile): VisaInfo[] {
  const end = lastDay(T);
  return tripCountries(T).filter(c => c !== p.nationality).map(code => {
    const held = p.visas.find(v => (v.country === code || (SCHENGEN.has(code) && SCHENGEN.has(v.country))) && (!v.expiry || !end || v.expiry >= end));
    if (held) return { code, status: 'have', note: held.expiry ? `Your ${held.type || 'visa'} is valid until ${held.expiry}` : `You saved a ${held.type || 'visa'} for it` };
    if (p.nationality === 'PH' && PH_FREE.has(code)) return { code, status: 'free', note: 'Usually no visa needed for Filipino tourists. Check how many days you can stay.' };
    if (p.nationality === 'PH' && PH_NEEDED.has(code)) return { code, status: 'needed', note: SCHENGEN.has(code) ? 'Filipino tourists need a Schengen visa. Apply weeks ahead.' : 'Filipino tourists need a visa. Apply weeks ahead.' };
    return { code, status: 'check', note: 'Check whether you need a visa before booking.' };
  });
}

export type PassportCheck = { state: 'none' | 'ok' | 'short' | 'expired'; monthsLeft: number | null };
/** Many countries want 6 months of passport validity left when you arrive (we check against the trip's end). */
export function passportForTrip(T: Trip, p: Profile): PassportCheck {
  const end = lastDay(T);
  if (!p.passport.expiryDate || !end) return { state: 'none', monthsLeft: null };
  const days = Math.round((Date.parse(p.passport.expiryDate) - Date.parse(end)) / 864e5);
  const monthsLeft = Math.floor(days / 30.4);
  if (days < 0) return { state: 'expired', monthsLeft };
  if (days < 183) return { state: 'short', monthsLeft };
  return { state: 'ok', monthsLeft };
}
