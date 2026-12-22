/*
 * Al Midrar LMS service worker.
 * Security: it never stores a page or an API answer, because those hold a signed-in person's data
 * (a shared phone must not show the last user's courses). It keeps only the public offline page and
 * the app icons, and shows the offline page when a page cannot load without internet.
 */
const CACHE = 'almidrar-app-v1';
const KEEP = ['/offline', '/app/icon-192.png', '/app/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(KEEP.map((u) => new Request(u, { cache: 'reload', credentials: 'omit' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  // Only full page loads on our own site; everything else goes to the network untouched.
  if (req.method !== 'GET' || req.mode !== 'navigate' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(req).catch(async () => (await caches.match('/offline')) || new Response('You are offline.', { status: 503, headers: { 'Content-Type': 'text/plain' } }))
  );
});
