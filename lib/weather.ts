// Daily weather for a trip from Open-Meteo (free, no key): forecast up to 16 days ahead,
// recent days from the same service, older days from its archive. Cached on the phone for 3 hours.
import { geoCentroid } from 'd3-geo';
import type { Feature, Geometry } from 'geojson';
import { geocode, type LonLat } from './geo';
import { loadMap } from '@/components/MapView';
import { todayYmd, ymdToMs, type Trip } from './ledger';

export interface DayWx { code: number; hi: number; lo: number; rain: number | null }

const ICON: [number[], string, string][] = [
  [[0], '☀️', 'Clear'], [[1], '🌤️', 'Mostly clear'], [[2], '⛅', 'Partly cloudy'], [[3], '☁️', 'Cloudy'],
  [[45, 48], '🌫️', 'Fog'], [[51, 53, 55, 56, 57], '🌦️', 'Drizzle'], [[61, 63, 80, 81], '🌧️', 'Rain'], [[65, 82], '🌧️', 'Heavy rain'],
  [[66, 67], '🌧️', 'Freezing rain'], [[71, 73, 75, 77, 85, 86], '🌨️', 'Snow'], [[95, 96, 99], '⛈️', 'Thunderstorm'],
];
export const wxIcon = (code: number) => ICON.find(i => i[0].includes(code)) ?? [[code], '🌡️', 'Weather'];

/** Where the trip's weather comes from: its first place, else its first province or country. */
export async function tripSpot(T: Trip): Promise<LonLat | null> {
  const cc = T.countryCode || 'PH';
  for (const p of T.places.slice(0, 3)) { try { const c = await geocode(cc, p); if (c) return c; } catch { /* offline */ } }
  const kind = cc === 'PH' && T.provinces.length ? 'ph' : 'world';
  const id = kind === 'ph' ? T.provinces[0] : cc;
  const feats = (await loadMap(kind)) as (Feature<Geometry> & { id: string })[];
  const f = feats.find(x => x.id === id);
  return f ? (geoCentroid(f) as LonLat) : null;
}

const day = 864e5;
const key = (lon: number, lat: number, a: string, b: string) => `tl.wx.${lon.toFixed(2)},${lat.toFixed(2)},${a},${b}`;

export async function tripWeather(T: Trip, days: string[]): Promise<Record<string, DayWx>> {
  if (!days.length) return {};
  const today = ymdToMs(todayYmd());
  const want = days.filter(d => ymdToMs(d) <= today + 15 * day);
  if (!want.length) return {};
  const spot = await tripSpot(T);
  if (!spot) return {};
  const [lon, lat] = spot;
  const a = want[0], b = want[want.length - 1];
  const k = key(lon, lat, a, b);
  try { const c = JSON.parse(localStorage.getItem(k) || 'null'); if (c && Date.now() - c.at < 3 * 36e5) return c.data; } catch { /* ignore */ }
  // The forecast service covers about the last 3 months and the next 16 days; older dates need the archive.
  const recent = ymdToMs(a) >= today - 85 * day;
  const vars = recent ? 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' : 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum';
  const host = recent ? 'https://api.open-meteo.com/v1/forecast' : 'https://archive-api.open-meteo.com/v1/archive';
  const r = await fetch(`${host}?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&daily=${vars}&timezone=auto&start_date=${a}&end_date=${b}`);
  if (!r.ok) throw new Error('weather');
  const j = await r.json();
  const d = j.daily || {};
  const out: Record<string, DayWx> = {};
  (d.time || []).forEach((t: string, i: number) => {
    if (d.weather_code?.[i] == null) return;
    out[t] = { code: d.weather_code[i], hi: Math.round(d.temperature_2m_max[i]), lo: Math.round(d.temperature_2m_min[i]),
      rain: recent ? d.precipitation_probability_max?.[i] ?? null : null };
  });
  try { localStorage.setItem(k, JSON.stringify({ at: Date.now(), data: out })); } catch { /* full */ }
  return out;
}
