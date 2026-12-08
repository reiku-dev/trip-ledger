import { describe, expect, it } from 'vitest';
import { normalize } from '../lib/ledger';
import { normalizeProfile } from '../lib/profile';
import { passportForTrip, visaFor } from '../lib/visa';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const trip = (t: any) => normalize({ name: 'x', members: ['Rey'], cur: 'JPY', rate: 0.38, countryCode: 'JP', startDate: '2027-03-02', endDate: '2027-03-09', ...t });

describe('passport and visas', () => {
  it('keeps only the passport country and expiry', () => {
    const p = normalizeProfile({ passport: { fullName: 'REY P', number: 'P123', country: 'PH', issueDate: '2020-01-01', expiryDate: '2030-01-01' } });
    expect(p.passport).toEqual({ country: 'PH', expiryDate: '2030-01-01' });
  });
  it('checks 6 months of validity after the trip', () => {
    const T = trip({});
    expect(passportForTrip(T, normalizeProfile({ passport: { expiryDate: '2027-06-01' } })).state).toBe('short');
    expect(passportForTrip(T, normalizeProfile({ passport: { expiryDate: '2027-03-05' } })).state).toBe('expired');
    expect(passportForTrip(T, normalizeProfile({ passport: { expiryDate: '2030-01-01' } })).state).toBe('ok');
    expect(passportForTrip(T, normalizeProfile({})).state).toBe('none');
  });
  it('gives a visa outlook per country, using saved visas', () => {
    const T = trip({ more: [{ code: 'SG', cur: 'SGD', rate: 43 }, { code: 'FR', cur: 'EUR', rate: 63 }, { code: 'PE', cur: 'PEN', rate: 15 }] });
    const p = normalizeProfile({ nationality: 'PH', visas: [{ id: 'v', country: 'DE', type: 'Schengen', expiry: '2027-12-31' }] });
    expect(visaFor(T, p).map(v => [v.code, v.status])).toEqual([['JP', 'needed'], ['SG', 'free'], ['FR', 'have'], ['PE', 'check']]);
    const ph = normalizeProfile({ nationality: 'PH', visas: [{ id: 'v', country: 'JP', type: 'Tourist', expiry: '2027-03-01' }] });
    expect(visaFor(trip({}), ph)[0].status).toBe('needed'); // expires before the trip ends
  });
});

import { formsFor } from '../lib/arrival';
describe('travel forms', () => {
  it('eTravel plus each destination’s arrival card', () => {
    expect(formsFor(['TW', 'KR'], 'PH').map(f => f.name)).toEqual(['eTravel (Philippines)', 'Taiwan Arrival Card (TWAC)', 'Korea e-Arrival Card']);
    expect(formsFor(['PH'], 'PH')).toEqual([]);
    expect(formsFor(['PH'], 'US').map(f => f.url)).toEqual(['https://etravel.gov.ph']);
  });
});

import { noFormCountries } from '../lib/arrival';
describe('more forms', () => {
  it('Vietnam, China and Maldives have forms; others are listed as none known', () => {
    expect(formsFor(['VN', 'CN', 'MV'], 'PH').map(f => f.code)).toEqual(['PH', 'VN', 'CN', 'MV']);
    expect(noFormCountries(['HK', 'FR', 'US', 'JP'], 'PH')).toEqual(['HK', 'FR', 'US']);
  });
});
