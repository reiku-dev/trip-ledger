// Coordinates for places on a trip. Known spots come from a small built-in table;
// anything else is looked up once online and remembered on this phone.
export type LonLat = [number, number];

const KNOWN: Record<string, LonLat> = {
  'TW|taipei': [121.565, 25.033], 'TW|new taipei': [121.465, 25.012], 'TW|jiufen': [121.844, 25.109], 'TW|shifen': [121.775, 25.048],
  'TW|yehliu': [121.69, 25.206], 'TW|taichung': [120.679, 24.148], 'TW|sun moon lake': [120.916, 23.857], 'TW|tainan': [120.213, 22.999],
  'TW|kaohsiung': [120.302, 22.627], 'TW|hualien': [121.601, 23.987], 'TW|taroko': [121.621, 24.159], 'TW|kenting': [120.801, 21.946],
  'TW|alishan': [120.813, 23.508], 'TW|taoyuan': [121.301, 24.993], 'TW|hsinchu': [120.969, 24.804], 'TW|yilan': [121.753, 24.757],
  'TW|ximending': [121.507, 25.042], 'TW|tamsui': [121.445, 25.17], 'TW|beitou': [121.509, 25.137], 'TW|keelung': [121.739, 25.128],
  'TW|pingxi': [121.738, 25.026], 'TW|raohe': [121.577, 25.051], 'TW|shilin': [121.524, 25.088], 'TW|taipei 101': [121.564, 25.034],
  'TW|yangmingshan': [121.546, 25.155], 'TW|wulai': [121.55, 24.865], 'TW|houtong': [121.827, 25.087], 'TW|jinguashi': [121.857, 25.107],
  'JP|tokyo': [139.692, 35.69], 'JP|osaka': [135.502, 34.694], 'JP|kyoto': [135.768, 35.012], 'JP|nara': [135.805, 34.685], 'JP|kobe': [135.196, 34.69],
  'JP|hiroshima': [132.455, 34.385], 'JP|fukuoka': [130.402, 33.59], 'JP|sapporo': [141.354, 43.062], 'JP|nagoya': [136.907, 35.181],
  'JP|yokohama': [139.638, 35.444], 'JP|hakone': [139.107, 35.232], 'JP|mt. fuji': [138.727, 35.361], 'JP|okinawa': [127.681, 26.212],
  'JP|kanazawa': [136.656, 36.561], 'JP|nikko': [139.598, 36.72],
  'KR|seoul': [126.978, 37.566], 'KR|busan': [129.075, 35.18], 'KR|jeju': [126.531, 33.499], 'KR|incheon': [126.705, 37.456], 'KR|gyeongju': [129.225, 35.856],
  'KR|daegu': [128.601, 35.871], 'KR|nami island': [127.525, 37.79], 'KR|sokcho': [128.592, 38.207], 'KR|jeonju': [127.148, 35.824],
  'HK|hong kong island': [114.17, 22.27], 'HK|kowloon': [114.18, 22.32], 'HK|tsim sha tsui': [114.172, 22.298], 'HK|mong kok': [114.169, 22.319],
  'HK|lantau': [113.95, 22.26], 'HK|disneyland': [114.042, 22.313], 'HK|ocean park': [114.174, 22.246],
  'SG|marina bay': [103.859, 1.283], 'SG|sentosa': [103.83, 1.25], 'SG|orchard': [103.832, 1.304], 'SG|chinatown': [103.844, 1.283],
  'SG|little india': [103.85, 1.307], 'SG|jurong': [103.707, 1.333],
  'TH|bangkok': [100.502, 13.756], 'TH|chiang mai': [98.993, 18.788], 'TH|phuket': [98.392, 7.88], 'TH|pattaya': [100.877, 12.927], 'TH|krabi': [98.907, 8.086],
  'TH|ayutthaya': [100.568, 14.353], 'TH|koh samui': [100.013, 9.512], 'TH|chiang rai': [99.84, 19.91], 'TH|hua hin': [99.958, 12.568],
  'VN|hanoi': [105.834, 21.028], 'VN|ho chi minh city': [106.63, 10.823], 'VN|da nang': [108.22, 16.054], 'VN|hoi an': [108.335, 15.88],
  'VN|ha long bay': [107.18, 20.91], 'VN|hue': [107.59, 16.463], 'VN|nha trang': [109.196, 12.238], 'VN|da lat': [108.458, 11.94], 'VN|sapa': [103.844, 22.336], 'VN|phu quoc': [103.967, 10.289],
  'MY|kuala lumpur': [101.687, 3.139], 'MY|penang': [100.333, 5.414], 'MY|malacca': [102.249, 2.189], 'MY|langkawi': [99.8, 6.35],
  'MY|kota kinabalu': [116.073, 5.98], 'MY|genting': [101.793, 3.423], 'MY|johor bahru': [103.741, 1.493], 'MY|cameron highlands': [101.38, 4.47],
  'PH|legazpi': [123.744, 13.139], 'PH|mayon': [123.685, 13.257], 'PH|daraga': [123.712, 13.149], 'PH|cagsawa': [123.718, 13.166], 'PH|donsol': [123.598, 12.908],
  'PH|bulusan': [124.093, 12.753], 'PH|sorsogon city': [124.007, 12.971], 'PH|naga': [123.181, 13.624], 'PH|caramoan': [123.863, 13.771],
  'PH|boracay': [121.925, 11.968], 'PH|baguio': [120.596, 16.402], 'PH|el nido': [119.39, 11.196], 'PH|coron': [120.205, 12.001],
  'PH|puerto princesa': [118.736, 9.74], 'PH|siargao': [126.05, 9.85], 'PH|tagaytay': [120.962, 14.115], 'PH|vigan': [120.387, 17.574],
  'PH|sagada': [120.902, 17.084], 'PH|panglao': [123.794, 9.58], 'PH|cebu city': [123.894, 10.316], 'PH|manila': [120.984, 14.599],
};

const KEY = 'tl.geo.v1';
let store: Record<string, LonLat | null> | null = null;
function mem() {
  if (!store) { try { store = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { store = {}; } }
  return store!;
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* full or blocked */ } }
const k = (cc: string, name: string) => `${cc.toUpperCase()}|${name.trim().toLowerCase()}`;

export function knownCoord(cc: string, name: string): LonLat | null | undefined {
  const key = k(cc, name);
  if (KNOWN[key]) return KNOWN[key];
  const m = mem();
  return key in m ? m[key] : undefined;
}

let chain: Promise<unknown> = Promise.resolve();
const pending = new Map<string, Promise<LonLat | null>>();

async function lookup(cc: string, name: string): Promise<LonLat | null> {
  try {
    const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=5&language=en&format=json&countryCode=${cc}`);
    if (r.ok) {
      const j = await r.json();
      const hit = (j.results || []).find((x: { country_code?: string }) => (x.country_code || '').toUpperCase() === cc.toUpperCase()) || null;
      if (hit) return [hit.longitude, hit.latitude];
    }
  } catch { /* try the next one */ }
  // OpenStreetMap knows landmarks and districts too. One request at a time, as its rules ask.
  const go = async () => {
    await new Promise(r => setTimeout(r, 1100));
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=${cc.toLowerCase()}&q=${encodeURIComponent(name)}`, { headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error('lookup');
    const j = await r.json();
    return j[0] ? [+j[0].lon, +j[0].lat] as LonLat : null;
  };
  const p = chain.then(go, go);
  chain = p.catch(() => null);
  return p;
}

/** Coordinates for a place, or null if it can't be found. Offline: rejects, so it's retried later. */
export function geocode(cc: string, name: string): Promise<LonLat | null> {
  const known = knownCoord(cc, name);
  if (known !== undefined) return Promise.resolve(known);
  const key = k(cc, name);
  if (!pending.has(key)) {
    pending.set(key, lookup(cc, name).then(v => {
      mem()[key] = v; save(); return v;
    }).finally(() => pending.delete(key)));
  }
  return pending.get(key)!;
}
