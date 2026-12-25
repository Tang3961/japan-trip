// 日本旅遊手帳：離線快取
const V = 'v2';
const SHELL = 'shell-' + V;
const TILES = 'tiles-v1';
const FILES = [
  './', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './apple-touch-icon.png', './picks.json', './extra.json',
  'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css',
  'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js',
  'https://cdn.jsdelivr.net/npm/topojson-client@3.1.0/dist/topojson-client.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js',
  'https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-50m.json'
];
const TILE_HOSTS = ['cyberjapandata.gsi.go.jp', 'tile.openstreetmap.org'];
const LIB_HOSTS = ['cdnjs.cloudflare.com', 'cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => Promise.all(FILES.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('shell-') && k !== SHELL).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

// 先用網路拿最新版；沒網路或超過 3 秒沒回應，就先用手機裡存的
function netFirst(e, key) {
  const net = fetch(e.request).then(async r => {
    if (r.ok) { const cp = r.clone(); const c = await caches.open(SHELL); await c.put(key, cp); }
    return r;
  });
  e.waitUntil(net.catch(() => {}));
  const saved = () => caches.open(SHELL).then(c => c.match(key)).then(r => r || caches.match(key, { ignoreSearch: true }));
  const slow = new Promise(res => setTimeout(res, 3000)).then(saved).then(r => r || net);
  return Promise.race([net.catch(() => saved().then(r => r || Response.error())), slow]);
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // 程式本身與精選資料
  if (url.origin === location.origin && (req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('index.html'))) {
    e.respondWith(netFirst(e, './index.html'));
    return;
  }
  if (url.origin === location.origin && url.pathname.endsWith('.json') && !url.pathname.endsWith('manifest.json')) {
    e.respondWith(netFirst(e, req.url.split('?')[0]));
    return;
  }

  // 地圖圖磚：先用快取（含離線包），沒有再上網並存起來
  if (TILE_HOSTS.includes(url.hostname)) {
    e.respondWith(caches.open(TILES).then(c => c.match(req.url).then(hit => hit || fetch(req).then(r => {
      if (r.ok) c.put(req.url, r.clone());
      return r;
    }))));
    return;
  }

  // 函式庫、字型與自己的其他檔案（含城市店家資料）：先用快取
  if (LIB_HOSTS.includes(url.hostname) || url.origin === location.origin) {
    e.respondWith(caches.match(req, { ignoreSearch: url.origin === location.origin }).then(hit => hit || fetch(req).then(r => {
      if (r.ok || r.type === 'opaque') { const cp = r.clone(); caches.open(SHELL).then(c => c.put(req, cp)); }
      return r;
    })));
  }
});
