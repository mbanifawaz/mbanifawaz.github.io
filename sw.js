// Makes the site installable as an app. Pages always come from the network so updates show straight away;
// the homepage (with the two stylesheets it needs to lay out its plain list of modes) is kept as a fallback for
// when the device is offline. Bump CACHE when this list changes.
const CACHE = 'mbf-v2';
const SHELL = ['/', '/chooser.css', '/shared/shared.css', '/assets/img/favicon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {})); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const shell = url.origin === location.origin && SHELL.includes(url.pathname);
  if (req.mode === 'navigate') {
    // network first; a fresh copy of the homepage also refreshes the offline fallback
    e.respondWith(fetch(req).then(res => {
      if (res.ok && url.pathname === '/') { const copy = res.clone(); caches.open(CACHE).then(c => c.put('/', copy)).catch(() => {}); }
      return res;
    }).catch(() => caches.match('/')));
  } else if (shell) {
    e.respondWith(fetch(req).catch(() => caches.match(url.pathname))); // the fallback page's own styles, network first
  }
  // everything else (assets, media with range requests, CDNs) goes straight to the network
});
