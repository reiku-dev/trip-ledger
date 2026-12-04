// Airlines and airports offered when adding a flight. Anything else can be typed in.
export interface Airline { code: string; name: string; bg: string; fg: string }
export const AIRLINES: Airline[] = [
  { code: '5J', name: 'Cebu Pacific', bg: '#FFD200', fg: '#1a1a1a' },
  { code: 'PR', name: 'Philippine Airlines', bg: '#1B3C87', fg: '#fff' },
  { code: 'Z2', name: 'AirAsia Philippines', bg: '#E31837', fg: '#fff' },
  { code: 'DG', name: 'Cebgo', bg: '#FFD200', fg: '#1a1a1a' },
  { code: '2P', name: 'PAL Express', bg: '#1B3C87', fg: '#fff' },
  { code: 'JX', name: 'Starlux', bg: '#1E1B18', fg: '#C9A96A' },
  { code: 'BR', name: 'EVA Air', bg: '#0B6E4F', fg: '#fff' },
  { code: 'CI', name: 'China Airlines', bg: '#C8467F', fg: '#fff' },
  { code: 'IT', name: 'Tigerair Taiwan', bg: '#F37021', fg: '#fff' },
  { code: 'CX', name: 'Cathay Pacific', bg: '#006564', fg: '#fff' },
  { code: 'UO', name: 'HK Express', bg: '#6B2C91', fg: '#fff' },
  { code: 'JL', name: 'Japan Airlines', bg: '#CC0000', fg: '#fff' },
  { code: 'NH', name: 'ANA', bg: '#13448F', fg: '#fff' },
  { code: 'MM', name: 'Peach', bg: '#D4157D', fg: '#fff' },
  { code: 'GK', name: 'Jetstar Japan', bg: '#FF5F00', fg: '#fff' },
  { code: 'KE', name: 'Korean Air', bg: '#00A0E2', fg: '#fff' },
  { code: 'OZ', name: 'Asiana', bg: '#5E4B3C', fg: '#fff' },
  { code: '7C', name: 'Jeju Air', bg: '#FF5000', fg: '#fff' },
  { code: 'LJ', name: 'Jin Air', bg: '#4B2C83', fg: '#fff' },
  { code: 'TW', name: "T'way Air", bg: '#D71920', fg: '#fff' },
  { code: 'SQ', name: 'Singapore Airlines', bg: '#1D2C5C', fg: '#F7B500' },
  { code: 'TR', name: 'Scoot', bg: '#FFD100', fg: '#1a1a1a' },
  { code: 'AK', name: 'AirAsia', bg: '#E31837', fg: '#fff' },
  { code: 'MH', name: 'Malaysia Airlines', bg: '#00205B', fg: '#fff' },
  { code: 'TG', name: 'Thai Airways', bg: '#5C2D91', fg: '#fff' },
  { code: 'FD', name: 'Thai AirAsia', bg: '#E31837', fg: '#fff' },
  { code: 'VJ', name: 'VietJet Air', bg: '#E31F26', fg: '#FFD200' },
  { code: 'VN', name: 'Vietnam Airlines', bg: '#00677F', fg: '#fff' },
  { code: 'EK', name: 'Emirates', bg: '#D71921', fg: '#fff' },
  { code: 'QR', name: 'Qatar Airways', bg: '#5C0632', fg: '#fff' },
  { code: 'EY', name: 'Etihad', bg: '#BD8B13', fg: '#fff' },
];
export const airlineBy = (code: string) => AIRLINES.find(a => a.code === code.toUpperCase());

export const AIRPORTS: [string, string][] = [
  ['MNL', 'Manila (NAIA)'], ['CRK', 'Clark'], ['CEB', 'Cebu (Mactan)'], ['DVO', 'Davao'], ['ILO', 'Iloilo'], ['BCD', 'Bacolod'],
  ['KLO', 'Kalibo'], ['MPH', 'Caticlan (Boracay)'], ['TAG', 'Bohol (Panglao)'], ['PPS', 'Puerto Princesa'], ['USU', 'Coron (Busuanga)'],
  ['ENI', 'El Nido'], ['IAO', 'Siargao'], ['DRP', 'Bicol (Daraga)'], ['WNP', 'Naga'], ['VRC', 'Virac'], ['TAC', 'Tacloban'],
  ['CGY', 'Cagayan de Oro (Laguindingan)'], ['ZAM', 'Zamboanga'], ['GES', 'General Santos'], ['DGT', 'Dumaguete'], ['LAO', 'Laoag'],
  ['TUG', 'Tuguegarao'], ['BSO', 'Basco (Batanes)'], ['BXU', 'Butuan'], ['CYZ', 'Cauayan'], ['SJI', 'San Jose (Mindoro)'], ['TDG', 'Tandag'],
  ['TPE', 'Taipei (Taoyuan)'], ['TSA', 'Taipei (Songshan)'], ['KHH', 'Kaohsiung'], ['RMQ', 'Taichung'],
  ['NRT', 'Tokyo (Narita)'], ['HND', 'Tokyo (Haneda)'], ['KIX', 'Osaka (Kansai)'], ['NGO', 'Nagoya'], ['FUK', 'Fukuoka'], ['CTS', 'Sapporo'], ['OKA', 'Okinawa'],
  ['ICN', 'Seoul (Incheon)'], ['GMP', 'Seoul (Gimpo)'], ['PUS', 'Busan'], ['CJU', 'Jeju'],
  ['HKG', 'Hong Kong'], ['MFM', 'Macau'], ['SIN', 'Singapore'], ['BKK', 'Bangkok (Suvarnabhumi)'], ['DMK', 'Bangkok (Don Mueang)'],
  ['HKT', 'Phuket'], ['CNX', 'Chiang Mai'], ['SGN', 'Ho Chi Minh City'], ['HAN', 'Hanoi'], ['DAD', 'Da Nang'], ['PQC', 'Phu Quoc'],
  ['KUL', 'Kuala Lumpur'], ['BKI', 'Kota Kinabalu'], ['PEN', 'Penang'], ['DPS', 'Bali'], ['CGK', 'Jakarta'], ['PNH', 'Phnom Penh'], ['REP', 'Siem Reap'],
  ['PEK', 'Beijing'], ['PVG', 'Shanghai (Pudong)'], ['CAN', 'Guangzhou'], ['XMN', 'Xiamen'], ['SZX', 'Shenzhen'],
  ['DXB', 'Dubai'], ['DOH', 'Doha'], ['AUH', 'Abu Dhabi'], ['RUH', 'Riyadh'], ['JED', 'Jeddah'],
  ['SYD', 'Sydney'], ['MEL', 'Melbourne'], ['BNE', 'Brisbane'], ['AKL', 'Auckland'], ['GUM', 'Guam'], ['HNL', 'Honolulu'],
  ['LAX', 'Los Angeles'], ['SFO', 'San Francisco'], ['JFK', 'New York (JFK)'], ['SEA', 'Seattle'], ['YVR', 'Vancouver'], ['YYZ', 'Toronto'],
  ['LHR', 'London (Heathrow)'], ['CDG', 'Paris'], ['FRA', 'Frankfurt'], ['AMS', 'Amsterdam'], ['FCO', 'Rome'], ['IST', 'Istanbul'],
];
export const airportName = (code: string) => AIRPORTS.find(a => a[0] === code.toUpperCase())?.[1] || '';

/** "5J 5310" from airline and number, tolerating a number typed with the airline in it. */
export function flightCode(airline: string, number: string) {
  const n = number.trim().toUpperCase().replace(/\s+/g, '');
  const a = airline.trim().toUpperCase();
  if (!a) return n;
  return n.startsWith(a) ? `${a} ${n.slice(a.length)}` : `${a} ${n}`;
}
