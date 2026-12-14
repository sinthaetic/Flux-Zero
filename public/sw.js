// Service worker: nätverk först, cache som reserv (gör appen installerbar och startbar offline efter första besöket).
// Skydd mot tomma svar: GitHub Pages servernät har ibland skickat filer med 0 byte. Då hämtas filen igen förbi
// servernätets cache (med en unik fråga i adressen), och i sista hand används den sparade kopian.
const CACHE = 'flux-zero-v2';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  ),
);
const empty = (res) => res.ok && res.status !== 204 && res.headers.get('content-length') === '0';
async function get(req) {
  let res = await fetch(req);
  if (empty(res)) {
    const u = new URL(req.url);
    u.searchParams.set('fz', String(Date.now()));
    res = await fetch(u.toString(), { cache: 'reload', credentials: 'same-origin' });
    if (empty(res)) throw new Error('empty');
  }
  if (res.ok) {
    const copy = res.clone();
    caches.open(CACHE).then((c) => c.put(req, copy));
  }
  return res;
}
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.location.origin)) return;
  e.respondWith(get(e.request).catch(async () => (await caches.match(e.request)) || fetch(e.request)));
});
