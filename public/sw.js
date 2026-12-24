/*
 * Al Midrar LMS service worker.
 * Security: it never stores a page or an API answer, because those hold a signed-in person's data
 * (a shared phone must not show the last user's courses). It keeps only the public offline page and
 * the app icons, and shows the offline page when a page cannot load without internet.
 */
const CACHE = 'almidrar-app-v2';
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

// Phone notifications. The server sends { title, body, url, tag }; a tap opens that page of this site only.
self.addEventListener('push', (event) => {
  let d = {};
  try {
    d = event.data ? event.data.json() : {};
  } catch {
    d = {};
  }
  const title = typeof d.title === 'string' && d.title ? d.title.slice(0, 80) : 'Al Midrar';
  const url = typeof d.url === 'string' && d.url.startsWith('/') && !d.url.startsWith('//') ? d.url : '/dashboard';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: typeof d.body === 'string' ? d.body.slice(0, 180) : '',
      icon: '/app/icon-192.png',
      badge: '/app/icon-192.png',
      tag: typeof d.tag === 'string' ? d.tag : undefined,
      data: { url },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const path = (event.notification.data && event.notification.data.url) || '/dashboard';
  const target = new URL(path, self.location.origin);
  if (target.origin !== self.location.origin) return;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (new URL(c.url).origin === self.location.origin && 'focus' in c) {
          c.navigate(target.href);
          return c.focus();
        }
      }
      return self.clients.openWindow(target.href);
    })
  );
});
