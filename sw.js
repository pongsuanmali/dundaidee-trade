// Service worker: เนเธซเนเธ•เธดเธ”เธ•เธฑเนเธเธฅเธเธซเธเนเธฒเธเธญเนเธฎเธกเนเธ”เน เนเธฅเธฐเน€เธเธดเธ”เนเธญเธเนเธ”เนเนเธกเนเธญเธญเธเนเธฅเธเน
// เนเธเน "เน€เธเธฃเธทเธญเธเนเธฒเธขเธเนเธญเธ เนเธฅเนเธงเธเนเธญเธขเนเธเนเธ—เธตเนเนเธเธ" เน€เธเธทเนเธญเนเธซเนเนเธ”เนเน€เธงเธญเธฃเนเธเธฑเธเนเธซเธกเนเน€เธชเธกเธญเน€เธกเธทเนเธญเธกเธตเน€เธเนเธ•
// เนเธกเนเนเธเธเธเธณเธเธญเนเธ Apps Script / Telegram (เธเนเธญเธกเธนเธฅเธฅเนเธฒเธชเธธเธ”เนเธญเธเน€เธเนเธเนเธ localStorage เน€เธญเธ)
const CACHE = 'dundaidee-v11';
const CDN = ['https://unpkg.com/'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(['./', 'index.html', 'support.js', 'manifest.json', 'icon-192.png', 'icon-512.png'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const ok = url.origin === self.location.origin || CDN.some(p => req.url.startsWith(p));
  if (!ok) return;
  e.respondWith(
    (url.origin === self.location.origin ? fetch(req.url, { cache: 'no-cache' }) : fetch(req)).then(res => {
      if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then(hit => hit || (req.mode === 'navigate' ? caches.match('index.html') : Response.error())))
  );
});
