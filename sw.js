// Service worker: aplicația merge și offline după prima deschidere.
const V = 'pt-v2';
const CORE = ['./', 'index.html', 'app.css?v=2', 'core.js?v=2', 'tests.js?v=2', 'models.json', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
  'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => Promise.all(CORE.map(u => c.add(u).catch(()=>{}))))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.hostname === 'speed.cloudflare.com' || u.pathname.endsWith('.php')) return;
  // rețea întâi (ca să primești mereu ultima versiune), cache dacă ești offline
  e.respondWith(fetch(e.request).then(r => { if (r.ok || r.type === 'opaque') { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); } return r; })
    .catch(() => caches.match(e.request, {ignoreSearch: u.origin === location.origin && !u.search.includes('v=')})));
});
