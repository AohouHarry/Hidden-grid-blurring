'use strict';
// A project on GitHub Pages can share its origin with other projects.
// Keep caches scoped to this repository. Never cache a user-selected file.
const base = self.registration.scope;
const prefix = 'yinge:' + base + ':';
const cacheName = prefix + 'v2';
const files = ['index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png']
  .map(name => new URL(name, base).href);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll(files.map(url => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = event.request.url === base ? files[0] : event.request.url;
  if (!files.includes(url)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return (await cache.match(url)) || fetch(event.request);
  })());
});
