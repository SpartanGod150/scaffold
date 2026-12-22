/* Scaffold web: keeps the app available offline (the newest copy is used whenever there is a connection), and shows
   notifications. __VERSION__ is filled in by tools/build-web.sh so every release replaces the old worker. */
const V = 'scaffold-web-__VERSION__';
self.addEventListener('install', (e) => { self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;   // Firebase, Google: never cached
  e.respondWith(fetch(r).then((res) => { if (res.ok) { const c = res.clone(); caches.open(V).then((k) => k.put(r, c)); } return res; }).catch(() => caches.match(r).then((m) => m || caches.match('./'))));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    const c = cs[0];
    if (c) { c.postMessage({ type: 'open' }); return c.focus(); }
    return self.clients.openWindow('./#notif');
  }));
});
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data.json(); } catch (x) {}
  e.waitUntil(self.registration.showNotification(d.title || 'Scaffold', { body: d.body || '', tag: d.tag || undefined, icon: 'icon-192.png' }));
});
