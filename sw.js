// Service Worker: Das Spiel läuft nach dem ersten Aufruf auch offline.
// Strategie: Antwort sofort aus dem Cache, im Hintergrund neue Version laden.
// Bei Änderungen an den Dateien VERSION erhöhen, dann räumt der Worker alte Caches weg.
const VERSION = 'labyrinth-v1';
const DATEIEN = [
  './',
  'index.html',
  'manifest.json',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-180.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(DATEIEN)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(namen => Promise.all(namen.filter(n => n !== VERSION).map(n => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const anfrage = e.request;
  if (anfrage.method !== 'GET' || new URL(anfrage.url).origin !== self.location.origin) return;
  e.respondWith(caches.open(VERSION).then(async cache => {
    const gespeichert = await cache.match(anfrage, { ignoreSearch: true });
    const netz = fetch(anfrage)
      .then(antwort => { if (antwort.ok) cache.put(anfrage, antwort.clone()); return antwort; })
      .catch(() => gespeichert);
    if (gespeichert) { e.waitUntil(netz); return gespeichert; }
    return netz;
  }));
});
