// sw.js — Service Worker del Atlas 3D de Arquitectura de Software.
// Sesión 28 (registro y ciclo de vida), Sesión 29 (intercepción con caches.match),
// Sesión 30 (put() manual de íconos + versionado atlas3d-v2) y
// Sesiones 31-32 (estrategias de caché enrutadas por tipo de recurso).

const CACHE_NAME = 'atlas3d-v2';
const CORE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
];
const ICON_ASSETS = [
  '/iconos/atlas-192.png',
  '/iconos/atlas-512.png',
  '/iconos/atlas-maskable.png',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async cache => {
      await cache.addAll(CORE_ASSETS);
      for (const url of ICON_ASSETS) {
        const respuesta = await fetch(url);
        await cache.put(url, respuesta);
      }
    })
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(nombres =>
      Promise.all(
        nombres.filter(nombre => nombre !== CACHE_NAME).map(nombre => caches.delete(nombre))
      )
    ).then(() => self.clients.claim())
  );
});

// Estrategia 1: Cache Only — nunca toca la red
function cacheOnly(peticion) {
  return caches.match(peticion);
}

// Estrategia 2: Network Only — nunca toca el caché
function networkOnly(peticion) {
  return fetch(peticion);
}

// Estrategia 3: Cache First — caché primero; si falta, red y se guarda con put()
function cacheFirst(peticion) {
  return caches.match(peticion).then(enCache => {
    if (enCache) return enCache;
    return fetch(peticion).then(respuesta => {
      const clon = respuesta.clone();
      caches.open(CACHE_NAME).then(cache => cache.put(peticion, clon));
      return respuesta;
    });
  });
}

// Estrategia 4: Network First — red primero; si falla, caché como respaldo
function networkFirst(peticion) {
  return fetch(peticion)
    .then(respuesta => {
      const clon = respuesta.clone();
      caches.open(CACHE_NAME).then(cache => cache.put(peticion, clon));
      return respuesta;
    })
    .catch(() => caches.match(peticion));
}

// Estrategia 5: Stale-While-Revalidate — responde del caché y actualiza en segundo plano
function staleWhileRevalidate(peticion) {
  return caches.open(CACHE_NAME).then(cache =>
    cache.match(peticion).then(enCache => {
      const actualizacion = fetch(peticion).then(respuesta => {
        cache.put(peticion, respuesta.clone());
        return respuesta;
      });
      return enCache || actualizacion;
    })
  );
}

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);

  if (url.pathname.startsWith('/iconos/')) {
    // Íconos y, más adelante, modelos .glb: inmutables -> Cache First
    event.respondWith(cacheFirst(event.request));
  } else if (url.pathname.startsWith('/api/')) {
    // Futuro catálogo de modelos: debe verse al día -> Network First
    event.respondWith(networkFirst(event.request));
  } else {
    // Shell (HTML, manifest): rápido, y se actualiza solo -> Stale-While-Revalidate
    event.respondWith(staleWhileRevalidate(event.request));
  }
});
