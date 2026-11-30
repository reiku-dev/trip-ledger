// Destinations offered when starting a new trip.
// rate = pesos (PHP) per 1 unit of the local currency. Approximate reference
// rates (BSP / bank rates, late Nov 2026); each trip keeps and can edit its own.
export const RATES_AS_OF = 'Nov 27, 2026';

export interface Destination {
  id: string;
  country: string;
  cur: string;
  sym: string;
  rate: number;
}

export const DESTINATIONS: Destination[] = [
  { id: 'PH', country: 'Philippines (local trip)', cur: 'PHP', sym: '₱', rate: 1 },
  { id: 'TW', country: 'Taiwan', cur: 'TWD', sym: 'NT$', rate: 1.945 },
  { id: 'JP', country: 'Japan', cur: 'JPY', sym: '¥', rate: 0.4 },
  { id: 'KR', country: 'South Korea', cur: 'KRW', sym: '₩', rate: 0.0476 },
  { id: 'HK', country: 'Hong Kong', cur: 'HKD', sym: 'HK$', rate: 8.13 },
  { id: 'SG', country: 'Singapore', cur: 'SGD', sym: 'S$', rate: 49.35 },
  { id: 'TH', country: 'Thailand', cur: 'THB', sym: '฿', rate: 1.871 },
  { id: 'VN', country: 'Vietnam', cur: 'VND', sym: '₫', rate: 0.00246 },
  { id: 'US', country: 'United States', cur: 'USD', sym: 'US$', rate: 63.68 },
  { id: 'AE', country: 'United Arab Emirates', cur: 'AED', sym: 'AED ', rate: 17.34 },
  { id: 'SA', country: 'Saudi Arabia', cur: 'SAR', sym: 'SAR ', rate: 16.98 },
  { id: 'EU', country: 'Europe (euro countries)', cur: 'EUR', sym: '€', rate: 69.8 },
  { id: 'GB', country: 'United Kingdom', cur: 'GBP', sym: '£', rate: 83.4 },
  { id: 'AU', country: 'Australia', cur: 'AUD', sym: 'A$', rate: 42.25 },
  { id: 'OTHER', country: 'Other country (enter currency)', cur: '', sym: '', rate: 0 },
];
