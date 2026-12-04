import { COUNTRIES } from './countries-data';
import { PH_PROVINCES } from './ph-provinces-data';

export { COUNTRIES, PH_PROVINCES };
export type Country = (typeof COUNTRIES)[number];

const byCode = new Map(COUNTRIES.map(c => [c.code, c]));
const byName = new Map(COUNTRIES.map(c => [c.name.toLowerCase(), c]));
const provByCode = new Map(PH_PROVINCES.map(p => [p.code, p]));

export const countryByCode = (code: string) => byCode.get(code);
export const countryName = (code: string) => byCode.get(code)?.name ?? code;
export const provinceName = (code: string) => provByCode.get(code)?.name ?? code;

/** Best-effort match for trips created before country codes existed. */
export function countryCodeFromName(name: string): string {
  const n = name.toLowerCase().trim();
  if (!n) return '';
  if (n.startsWith('philippines')) return 'PH';
  return byName.get(n)?.code ?? COUNTRIES.find(c => n.includes(c.name.toLowerCase()))?.code ?? '';
}

/** Regional-indicator flag emoji for an ISO alpha-2 code. */
export function flag(code: string) {
  if (!/^[A-Z]{2}$/.test(code) || code === 'XK') return '';
  return String.fromCodePoint(...[...code].map(ch => 0x1f1e6 + ch.charCodeAt(0) - 65));
}

/** Short symbol for a currency, e.g. TWD -> NT$, JPY -> ¥. */
export function currencySymbol(cur: string) {
  const fixed: Record<string, string> = { PHP: '₱', TWD: 'NT$', HKD: 'HK$', SGD: 'S$', AUD: 'A$', USD: 'US$', CAD: 'C$', NZD: 'NZ$', MOP: 'MOP$' };
  if (fixed[cur]) return fixed[cur];
  try {
    const p = new Intl.NumberFormat('en', { style: 'currency', currency: cur, currencyDisplay: 'narrowSymbol' }).formatToParts(0);
    const s = p.find(x => x.type === 'currency')?.value || cur;
    return /^[A-Z]{3}$/.test(s) ? s + ' ' : s;
  } catch {
    return cur + ' ';
  }
}

/** Fallback pesos-per-unit when the live rate can't be fetched (approximate, late Nov 2026). */
export const FALLBACK_RATES: Record<string, number> = {
  TWD: 1.945, JPY: 0.4, KRW: 0.0476, HKD: 8.13, SGD: 49.35, THB: 1.871, VND: 0.00246, USD: 63.68,
  AED: 17.34, SAR: 16.98, EUR: 69.8, GBP: 83.4, AUD: 42.25,
};

/** Popular picks shown first in the destination list. */
export const POPULAR = ['PH', 'JP', 'KR', 'TW', 'HK', 'SG', 'TH', 'VN', 'MY', 'ID', 'CN', 'US', 'AE', 'AU'];
