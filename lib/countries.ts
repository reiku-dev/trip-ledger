import { COUNTRIES } from './countries-data';
import { PH_PROVINCES as RAW_PROVINCES } from './ph-provinces-data';

// Friendlier names for the PSGC entries that aren't plain provinces.
const RENAME: Record<string, string> = {
  '1303900000': 'Metro Manila: City of Manila',
  '1307400000': 'Metro Manila: QC, Pasig, Marikina, Mandaluyong, San Juan',
  '1307500000': 'Metro Manila: Caloocan, Malabon, Navotas, Valenzuela',
  '1307600000': 'Metro Manila: Makati, Taguig, Pasay, Parañaque, Las Piñas, Muntinlupa, Pateros',
  '990100000': 'Isabela City (Basilan)',
  '1999900000': 'BARMM Special Geographic Area',
};
const REGION: Record<string, string> = { 'Bangsamoro Autonomous Region In Muslim Mindanao': 'BARMM', 'MIMAROPA Region': 'MIMAROPA' };

/** Popular spots and old names, so searching "Boracay" finds Aklan. */
const ALIASES: Record<string, string> = {
  '1303900000': 'ncr metro manila intramuros binondo ermita malate',
  '1307400000': 'ncr metro manila quezon city qc pasig marikina mandaluyong san juan ortigas cubao',
  '1307500000': 'ncr metro manila caloocan malabon navotas valenzuela camanava',
  '1307600000': 'ncr metro manila makati taguig bgc pasay paranaque las pinas muntinlupa pateros alabang moa naia airport',
  '600400000': 'boracay kalibo caticlan', '1606700000': 'siargao general luna surigao city bucas grande', '1401100000': 'baguio la trinidad',
  '1705300000': 'el nido coron puerto princesa san vicente port barton balabac', '402100000': 'tagaytay kawit',
  '102900000': 'vigan', '1404400000': 'mt mt. province sagada bontoc', '1402700000': 'banaue batad rice terraces',
  '103300000': 'san juan elyu san fernando', '701200000': 'panglao tagbilaran chocolate hills anda', '702200000': 'cebu city mactan lapu-lapu moalboal oslob bantayan malapascua',
  '603000000': 'iloilo city islas de gigantes', '1804500000': 'bacolod silay sipalay', '1804600000': 'dumaguete apo island',
  '1102400000': 'davao city', '1004300000': 'cagayan de oro cdo', '907300000': 'zamboanga city pagadian',
  '500500000': 'legazpi mayon daraga', '506200000': 'donsol bulusan matnog', '501700000': 'naga caramoan cwc pili', '501600000': 'daet bagasbas calaguas',
  '307700000': 'baler', '307100000': 'subic olongapo anawangin', '305400000': 'clark angeles san fernando', '1705200000': 'puerto galera calapan',
  '401000000': 'anilao nasugbu batangas city lipa', '803700000': 'tacloban ormoc', '102800000': 'laoag pagudpud paoay', '105500000': 'hundred islands alaminos dagupan',
  '405800000': 'antipolo', '405600000': 'lucena', '403400000': 'los banos calamba pagsanjan', '301400000': 'malolos', '1108200000': 'compostela valley',
  '1908700000': 'maguindanao cotabato city', '1908800000': 'maguindanao', '1903600000': 'marawi', '1206300000': 'general santos gensan koronadal lake sebu',
  '200900000': 'basco ivatan', '201500000': 'tuguegarao palaui sta ana', '203100000': 'ilagan', '1704000000': 'boac', '1705900000': 'sibuyan',
  '1001800000': 'mambajao', '1806100000': 'larena', '607900000': 'jordan', '1001300000': 'malaybalay dahilayan', '1608500000': 'san jose',
};

export const PH_PROVINCES = RAW_PROVINCES.map(p => ({ ...p, name: RENAME[p.code] || p.name, region: REGION[p.region] || p.region, alias: ALIASES[p.code] || '' }));
/** Regions from north to south, for grouping the province list. */
export const PH_REGIONS = ['National Capital Region', 'Ilocos Region', 'Cordillera Administrative Region', 'Cagayan Valley', 'Central Luzon', 'CALABARZON', 'MIMAROPA', 'Bicol Region',
  'Western Visayas', 'Negros Island Region', 'Central Visayas', 'Eastern Visayas', 'Zamboanga Peninsula', 'Northern Mindanao', 'Davao Region', 'SOCCSKSARGEN', 'Caraga', 'BARMM'];

export { COUNTRIES };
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
