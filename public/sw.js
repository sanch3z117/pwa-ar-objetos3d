// sw.js — Service Worker del Atlas 3D de Arquitectura de Software.
// Sesión 28: registro y ciclo de vida — install, activate y un fetch que deja pasar la petición.

const CACHE_NAME = 'atlas3d-v1';
const CORE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(CORE_ASSETS))
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', event => {
  event.respondWith(fetch(event.request));
});
