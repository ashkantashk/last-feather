/* Keeps a copy of the page on the device, so lessons, solo play, passing the
 * phone and nearby tables work without a connection.
 *
 * The network comes first, so an update shows at once. But a Wi-Fi without
 * internet, such as a phone's hotspot on a plane, often does not refuse a
 * request: it just never answers. So the network gets a moment for the page
 * itself, and if it misses that, everything comes from the copy straight away. */
const COPY = 'last-feather', MOMENT = 2500, LONG = 12000, REST = 60000;
const FILES = ['./', 'css/style.css', 'icon.png', 'icon-512.png', ...['', '.da', '.fa'].map((x) => `manifest${x}.webmanifest`),
  ...['shrikhand', 'figtree', 'lalezar', 'vazirmatn'].map((x) => `fonts/${x}.woff2`),
  ...['env', 'lang', 'words', 'engine', 'bots', 'face', 'table', 'art', 'qr', 'demo', 'sound', 'music', 'relay', 'near', 'jsqr', 'net', 'ui'].map((x) => `js/${x}.js`)];
const FIXED = /(jsqr\.js|\.woff2|\.png|\.mp3)$/; // these never change: the copy will do. A tune is kept once it has been played, see music.js
let gone = 0; // until then, no need to ask the network

/** The whole set, or nothing: files of two versions do not go together. */
const save = () => caches.open(COPY).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'no-cache' }))));

self.addEventListener('install', (e) => e.waitUntil(save().then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const page = e.request.mode === 'navigate', key = u.origin + u.pathname;
  e.respondWith(caches.open(COPY).then(async (c) => {
    const copy = await c.match(key) || (page ? await c.match('./') : undefined);
    if (!copy) return fetch(e.request);
    if (FIXED.test(u.pathname) || Date.now() < gone) return copy;
    const stop = new AbortController();
    setTimeout(() => stop.abort(), 30000);
    const fresh = fetch(u.href, { cache: 'no-cache', signal: stop.signal }).then((r) => { if (!r.ok) throw new Error(r.status); return r; });
    const r = await Promise.race([fresh, new Promise((ok) => setTimeout(ok, page ? MOMENT : LONG))]).catch(() => null);
    if (r) { e.waitUntil(c.put(key, r.clone()).catch(() => {})); return r; }
    gone = Date.now() + REST;
    e.waitUntil(fresh.then(save).catch(() => {})); // only slow, then: the copy is renewed for next time
    return copy;
  }));
});
