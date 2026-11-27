// sw.ts — Sesión 37: Service Worker propio del Atlas 3D (injectManifest).
//
// Workbox sigue haciendo el precaché (la lista se inyecta donde está el
// marcador), pero las rutas y la lógica de `sync` son nuestras. Vite empaqueta
// este archivo como cualquier otro módulo: no hay importScripts ni copiar
// bibliotecas a mano.

import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching'
import { registerRoute } from 'workbox-routing'
import { CacheFirst, NetworkFirst } from 'workbox-strategies'
import { ExpirationPlugin } from 'workbox-expiration'
import { clientsClaim } from 'workbox-core'
import { abrirBaseDeDatos } from './datos/db.ts'
import { descargarPendientes, ETIQUETA_SYNC } from './descargas.ts'

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ revision: string | null; url: string }>
}

// Background Sync no está en los tipos estándar: se declara lo mínimo que usamos.
interface SyncEvent extends ExtendableEvent {
  readonly tag: string
  readonly lastChance: boolean
}

interface NotificationEventLike extends ExtendableEvent {
  readonly notification: { close(): void; data?: { url?: string } }
}

interface AvisoOpciones {
  body?: string
  icon?: string
  badge?: string
  tag?: string
  data?: { url?: string }
}

// Ruta base de la app: «/» en local, «/nombre-del-repo/» en GitHub Pages.
const BASE = import.meta.env.BASE_URL

/** `showNotification` no está en los tipos de WebWorker: se declara lo justo. */
const registro = self.registration as unknown as {
  showNotification(titulo: string, opciones: AvisoOpciones): Promise<void>
}

// Con registerType:"autoUpdate" y un Service Worker propio, activar la versión
// nueva es TU trabajo (con generateSW lo hacía el plugin).
self.skipWaiting()
clientsClaim()
cleanupOutdatedCaches()
precacheAndRoute(self.__WB_MANIFEST) // ← aquí Workbox inyecta la lista

// Íconos: casi nunca cambian → Cache First con expiración real.
registerRoute(
  ({ url }) => url.pathname.startsWith(`${BASE}iconos/`),
  new CacheFirst({
    cacheName: 'imagenes',
    plugins: [new ExpirationPlugin({ maxEntries: 60, maxAgeSeconds: 30 * 24 * 60 * 60 })],
  })
)

// API: debe verse al día cuando hay red → Network First, con respaldo en caché.
registerRoute(
  ({ url, request }) => url.pathname.startsWith(`${BASE}api/`) && request.method === 'GET',
  new NetworkFirst({ cacheName: 'api-atlas3d' })
)

// Las fichas /modelos/*.json NO están en el precaché (se excluyeron en
// vite.config.ts): solo entran a la caché «modelos-3d» cuando el usuario las
// descarga. Mientras no estén ahí, esta ruta las pide a la red; si ya están,
// responde desde la caché aunque no haya conexión.
registerRoute(
  ({ url }) => url.pathname.startsWith(`${BASE}modelos/`),
  async ({ request }) => {
    const guardada = await caches.match(request, { cacheName: 'modelos-3d' })
    return guardada ?? fetch(request)
  }
)

// ── Aviso a las ventanas abiertas ─────────────────────────────────────────
async function avisarALasVentanas(mensaje: unknown): Promise<readonly WindowClient[]> {
  const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  ventanas.forEach(v => v.postMessage(mensaje))
  return ventanas
}

// ── Background Sync: vaciar la cola de descargas ──────────────────────────
self.addEventListener('sync', (event: Event) => {
  const syncEvent = event as SyncEvent
  if (syncEvent.tag !== ETIQUETA_SYNC) return

  syncEvent.waitUntil(
    (async () => {
      const db = await abrirBaseDeDatos()
      try {
        const descargadas = await descargarPendientes(db, async (hechos, total) => {
          await avisarALasVentanas({ tipo: 'progreso', hechos, total })
        })

        if (descargadas === 0) return

        const ventanas = await avisarALasVentanas({ tipo: 'descarga-completa' })
        // Notificación solo si NO hay ninguna ventana visible.
        if (!ventanas.some(v => v.visibilityState === 'visible')) {
          await registro.showNotification('Modelos listos', {
            body: 'Las fichas ya están en tu dispositivo: puedes consultarlas sin conexión.',
            icon: `${BASE}iconos/atlas-192.png`,
            tag: 'atlas-descarga',
            data: { url: BASE },
          })
        }
      } catch (err) {
        // lastChance: el navegador ya no reintentará. Es el momento de decirle
        // al usuario que NO pudo completarse (si no, el fallo sería silencioso).
        if (syncEvent.lastChance) {
          await registro.showNotification('No se pudo completar la descarga', {
            body: 'Abre el Atlas con conexión y vuelve a pulsar «Descargar».',
            icon: `${BASE}iconos/atlas-192.png`,
            tag: 'atlas-descarga',
            data: { url: BASE },
          })
        }
        throw err // relanzar: así el navegador sabe que falló y reintenta
      } finally {
        db.close()
      }
    })()
  )
})

// ── Clic en una notificación: enfocar la app abierta o abrirla ────────────
self.addEventListener('notificationclick', (event: Event) => {
  const notificacion = (event as NotificationEventLike).notification
  notificacion.close()
  const destino = new URL(notificacion.data?.url ?? BASE, self.location.origin).href

  ;(event as NotificationEventLike).waitUntil(
    (async () => {
      const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const abierta = ventanas.find(v => new URL(v.url).origin === self.location.origin)
      if (abierta) return abierta.focus()
      return self.clients.openWindow(destino)
    })()
  )
})
