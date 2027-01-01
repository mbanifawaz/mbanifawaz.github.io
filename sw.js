// Makes the site installable as an app. Pages always come from the network so updates show straight away;
// the homepage (with the two stylesheets it needs to lay out its plain list of modes) is kept as a fallback for
// when the device is offline. Bump CACHE when this list changes.
const CACHE = 'mbf-v3';
const SHELL = ['/', '/chooser.css', '/shared/shared.css', '/assets/img/favicon.png'];
// install: fetch past the HTTP cache (GitHub Pages lets browsers keep files 10 minutes), so the fallback is current
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).catch(() => {})); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
// every good network copy of a shell file replaces the saved one, so the offline page and its styles stay in step
const keep = (key, res) => { if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(key, copy)).catch(() => {}); } return res; };
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // CDNs go straight to the network
  if (req.mode === 'navigate') {
    // network first; a fresh copy of the homepage also refreshes the offline fallback
    e.respondWith(fetch(req).then(res => (url.pathname === '/' || url.pathname === '/index.html' ? keep('/', res) : res))
      .catch(() => caches.match('/').then(r => r || Response.error())));
  } else if (SHELL.includes(url.pathname)) {
    e.respondWith(fetch(req).then(res => keep(url.pathname, res)).catch(() => caches.match(url.pathname).then(r => r || Response.error())));
  }
  // everything else (assets, media with range requests) goes straight to the network
});
