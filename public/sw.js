/* Keeps a copy of the page on the device, so lessons, solo play and passing the
 * phone work without a connection. The network always comes first: an update
 * shows at once, and the copy is only used when nothing answers. */
const COPY = 'last-feather';
self.addEventListener('install', (e) => {
  const files = ['./', 'css/style.css', 'icon.png', 'icon-512.png', 'manifest.webmanifest', 'fonts/shrikhand.woff2', 'fonts/figtree.woff2',
    ...['env', 'engine', 'bots', 'table', 'art', 'qr', 'demo', 'sound', 'relay', 'net', 'ui'].map((x) => `js/${x}.js`)];
  e.waitUntil(caches.open(COPY).then((c) => c.addAll(files)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(COPY).then((c) => c.put(e.request, copy))); }
    return r;
  }, () => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('./'))));
});
