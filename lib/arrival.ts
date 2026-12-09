// Online travel forms to fill in before flying: the Philippines' eTravel and the destination's arrival card.
// Official, free government sites only (each warns about look-alike sites that charge a fee). Checked Dec 2026.
export interface TravelForm { code: string; name: string; url: string; when: string; optional?: boolean }

export const ETRAVEL: TravelForm = {
  code: 'PH', name: 'eTravel (Philippines)', url: 'https://etravel.gov.ph',
  when: 'Filipinos fill it in before flying out and again before coming home, within 72 hours of each flight. Also on the eGovPH app.',
};

export const FORMS: TravelForm[] = [
  { code: 'TW', name: 'Taiwan Arrival Card (TWAC)', url: 'https://twac.immigration.gov.tw', when: 'Within 7 days before you arrive.' },
  { code: 'KR', name: 'Korea e-Arrival Card', url: 'https://www.e-arrivalcard.go.kr', when: 'Within 3 days before you arrive. Not needed with a K-ETA.' },
  { code: 'JP', name: 'Visit Japan Web', url: 'https://services.digital.go.jp/en/visit-japan-web/', when: 'Immigration and customs QR codes. Optional, but it makes arrival faster.', optional: true },
  { code: 'TH', name: 'Thailand Digital Arrival Card (TDAC)', url: 'https://tdac.immigration.go.th', when: 'Within 3 days before you arrive.' },
  { code: 'MY', name: 'Malaysia Digital Arrival Card (MDAC)', url: 'https://imigresen-online.imi.gov.my/mdac/main', when: 'Within 3 days before you arrive.' },
  { code: 'SG', name: 'SG Arrival Card', url: 'https://eservices.ica.gov.sg/sgarrivalcard', when: 'Within 3 days before you arrive.' },
  { code: 'ID', name: 'All Indonesia', url: 'https://allindonesia.imigrasi.go.id', when: 'Arrival declaration before you land. Also as an app.' },
  { code: 'KH', name: 'Cambodia e-Arrival', url: 'https://arrival.gov.kh', when: 'Arrival form before you land.' },
  { code: 'VN', name: 'Vietnam Pre-arrival Information', url: 'https://prearrival.immigration.gov.vn', when: 'Within 3 days before you arrive. Gives a QR code to show at immigration.' },
  { code: 'CN', name: 'China Digital Arrival Card', url: 'https://s.nia.gov.cn/ArrivalCardFillingPC/', when: 'Within 3 days before you arrive. Also in the NIA 12367 app.' },
  { code: 'MV', name: 'Maldives Traveller Declaration (IMUGA)', url: 'https://imuga.immigration.gov.mv/traveller', when: 'Within 96 hours before you arrive. Your visa is sent to the email you enter.' },
  { code: 'NZ', name: 'New Zealand Traveller Declaration', url: 'https://www.travellerdeclaration.govt.nz', when: 'Before you fly to New Zealand.' },
];

/** Countries on the trip that have no online arrival form we know of. */
export function noFormCountries(countries: string[], nationality: string) {
  return countries.filter(c => c !== nationality && c !== 'PH' && !FORMS.some(f => f.code === c));
}

/** The forms for a trip: eTravel (when you're Filipino and going abroad) and each destination's arrival card. */
export function formsFor(countries: string[], nationality: string): TravelForm[] {
  const abroad = countries.filter(c => c !== nationality);
  if (!abroad.length) return [];
  const out = nationality === 'PH' ? [ETRAVEL] : [];
  for (const c of abroad) { const f = FORMS.find(x => x.code === c); if (f) out.push(f); }
  if (nationality !== 'PH' && countries.includes('PH')) out.push({ ...ETRAVEL, when: 'Everyone arriving in the Philippines fills it in within 72 hours before landing.' });
  return out;
}
