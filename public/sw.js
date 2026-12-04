// Offline support for the installed app. Trip data itself is cached by the app
// (localStorage) and syncs to Supabase when the phone is back online.
const CACHE = 'tripledger-v6';
const PAGES = ['/', '/new', '/trip', '/map', '/profile', '/wrapped', '/report', '/recap', '/login', '/maps/world.json', '/maps/ph-provinces.json'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(PAGES)).catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const put = (key, res) => { const copy = res.clone(); caches.open(CACHE).then(c => c.put(key, copy)); return res; };

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Fonts: cache first.
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.match(req).then(r => r || fetch(req).then(res => put(req, res))));
    return;
  }
  if (url.origin !== location.origin || url.pathname.startsWith('/auth/')) return;

  // Built JS/CSS and icons never change at the same URL: cache first.
  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/') || url.pathname.startsWith('/maps/')) {
    e.respondWith(caches.match(req).then(r => r || fetch(req).then(res => put(req, res))));
    return;
  }

  // Pages: network first, cached copy when offline. /trip?id=... shares one cached page.
  if (req.mode === 'navigate') {
    const key = url.origin + url.pathname;
    e.respondWith(fetch(req).then(res => (res.ok ? put(key, res) : res))
      .catch(() => caches.match(key).then(r => r || caches.match('/'))));
  }
});
