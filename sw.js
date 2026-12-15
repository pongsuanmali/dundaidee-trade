// Service worker: ให้ติดตั้งลงหน้าจอโฮมได้ และเปิดแอปได้แม้ออฟไลน์
// ใช้ "เครือข่ายก่อน แล้วค่อยใช้ที่แคช" เพื่อให้ได้เวอร์ชันใหม่เสมอเมื่อมีเน็ต
// ไม่แคชคำขอไป Apps Script / Telegram (ข้อมูลล่าสุดแอปเก็บใน localStorage เอง)
const CACHE = 'dundaidee-v1';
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
    fetch(req).then(res => {
      if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then(hit => hit || (req.mode === 'navigate' ? caches.match('index.html') : Response.error())))
  );
});
