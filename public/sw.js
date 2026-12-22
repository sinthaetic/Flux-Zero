// Service worker: gör appen installerbar och startbar offline efter första besöket.
// - Filer i assets/ har en unik kod i namnet och ändras aldrig: tas direkt ur cachen.
// - Allt annat hämtas från nätet först. Svarar nätet inte i tid (tåg, dåligt wifi) används den sparade kopian.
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
const PAGE_WAIT = 2500; // ms innan den sparade sidan används
const FILE_WAIT = 4000;
const isAsset = (url) => url.pathname.includes('/assets/');
/** Sidan är densamma oavsett ?ref= och liknande: spara den under en enda adress. */
const keyOf = (req) => {
  if (req.mode !== 'navigate') return req.url;
  const u = new URL(req.url);
  return u.origin + u.pathname;
};
async function store(key, res) {
  try {
    const c = await caches.open(CACHE);
    await c.put(key, res);
    // spara spelets två senaste versioner, inte alla
    const m = key.match(/\/assets\/index-[^/]*\.(js|css)$/);
    if (!m) return;
    const old = (await c.keys()).filter((r) => new RegExp('/assets/index-[^/]*\\.' + m[1] + '$').test(r.url));
    await Promise.all(old.slice(0, -2).map((r) => c.delete(r)));
  } catch {
    /* fullt lagringsutrymme: spelet fungerar ändå */
  }
}
async function fromNet(req, key, e) {
  let res = await fetch(req);
  if (empty(res)) {
    const u = new URL(req.url);
    u.searchParams.set('fz', String(Date.now()));
    res = await fetch(u.toString(), { cache: 'reload', credentials: 'same-origin' });
    if (empty(res)) throw new Error('empty');
  }
  if (res.status === 200) e.waitUntil(store(key, res.clone()));
  return res;
}
async function get(e) {
  const req = e.request;
  const key = keyOf(req);
  const saved = await caches.match(key).catch(() => undefined);
  if (saved && isAsset(new URL(req.url))) return saved;
  const net = fromNet(req, key, e);
  if (!saved) return net;
  e.waitUntil(net.catch(() => undefined)); // ett sent svar uppdaterar cachen till nästa gång
  const late = new Promise((r) => setTimeout(r, req.mode === 'navigate' ? PAGE_WAIT : FILE_WAIT, saved));
  return Promise.race([net.then((r) => (r.status >= 500 ? saved : r), () => saved), late]);
}
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.location.origin) || req.headers.has('range') || req.url.includes('.apk')) return;
  e.respondWith(get(e).catch(() => fetch(req)));
});
