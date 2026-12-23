// ตอนสร้างเว็บ __BUILD__ และ __FILES__ จะถูกแทนด้วยรหัสเวอร์ชันและรายชื่อไฟล์ (ดู vite.config.ts)
const CACHE = 'chatam-__BUILD__';
const FILES = __FILES__;

// redirect: 'error' กันหน้าล็อกอินของ Cloudflare Access ถูกเก็บแทนตัวแอป
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { redirect: 'error', cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name.startsWith('chatam-') && name !== CACHE) await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});

// เวอร์ชันใหม่รอจนเจ้าของกดอัปเดต
self.addEventListener('message', (event) => {
  if (event.data === 'UPDATE') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || /^\/(api|auth|cdn-cgi)\//.test(url.pathname)) return;
  const key = event.request.mode === 'navigate' ? '/' : url.pathname;
  event.respondWith(caches.open(CACHE).then(async (c) => (await c.match(key)) ?? fetch(event.request)));
});
