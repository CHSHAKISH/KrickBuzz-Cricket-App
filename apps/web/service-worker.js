/*
 * Keeps the app itself on the phone, so it opens without a network. The match is kept by
 * the app (see src/match/saved-match.ts). The build puts VERSION and FILES above this.
 */
const CACHE = `krikbuzz-${VERSION}`;
/** On a very slow network, the saved page opens after this long. */
const PAGE_WAIT_MS = 3_000;

self.addEventListener('install', (event) => {
  // Names in /assets/ change with their content, so the copy the page has just downloaded is
  // right. For the others, `reload` skips the browser's own cache, which may be older.
  const requests = FILES.map(
    (path) => new Request(path, { cache: path.startsWith('/assets/') ? 'default' : 'reload' }),
  );
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(requests))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => names.filter((name) => name.startsWith('krikbuzz-') && name !== CACHE))
      .then((old) => Promise.all(old.map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // Scores, chat and accounts always come from the server, never from a copy.
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') event.respondWith(openPage(request));
  else event.respondWith(caches.match(request).then((saved) => saved ?? fetch(request)));
});

/** The newest page if the network answers in time, or else the saved one. */
async function openPage(request) {
  const saved = await caches.match('/');
  const fresh = fetch(request);
  if (!saved) return fresh;
  const late = new Promise((resolve) => {
    setTimeout(() => resolve(saved), PAGE_WAIT_MS);
  });
  return Promise.race([fresh.then((page) => (page.ok ? page : saved)), late]).catch(() => saved);
}

self.addEventListener('push', (event) => {
  const { title, body } = event.data.json();
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/icon-192.png',
      // A new wicket takes the place of the last one, so they never pile up.
      tag: 'wicket',
      renotify: true,
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window' })
      .then(([open]) => (open ? open.focus() : self.clients.openWindow('/'))),
  );
});
