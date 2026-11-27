// descargas.ts — Sesión 37: descarga de fichas para usarlas sin conexión.
// La misma función la usa la página (plan B) y el Service Worker (evento sync),
// porque Vite empaqueta ambos y no hay que duplicar la lógica.

import { marcarDescargaLista, obtenerDescargas } from './datos/db.ts'

export const ETIQUETA_SYNC = 'descargar-modelos'
export const CACHE_MODELOS = 'modelos-3d'
export const MODELOS_IDS = ['mvc', 'capas', 'microservicios']

// BASE_URL vale «/» en local y «/nombre-del-repo/» en GitHub Pages: nunca
// escribas rutas absolutas a mano.
export const urlDeModelo = (id: string) => `${import.meta.env.BASE_URL}modelos/${id}.json`

/** Detalle ampliado de una pieza, tal como viaja en la ficha JSON. */
export interface PiezaFicha {
  responsabilidad: string
  hablaCon?: string[]
}

/** La explicación larga de un modelo: se descarga, no viaja en el código. */
export interface Ficha {
  id: string
  nombre: string
  resumen: string
  cuandoUsarla: string
  riesgo: string
  piezas: Record<string, PiezaFicha>
}

export type AlProgresar = (hechos: number, total: number) => void | Promise<void>

/**
 * Descarga, una por una, las fichas que están «pendiente». Si una falla LANZA:
 * las anteriores ya quedaron marcadas como «listo» (no se vuelven a pedir) y
 * el navegador reintentará solo las que faltan.
 * Devuelve cuántas se descargaron en esta pasada.
 */
export async function descargarPendientes(db: IDBDatabase, alProgresar: AlProgresar): Promise<number> {
  const todas = await obtenerDescargas(db)
  const total = todas.length
  let hechos = todas.filter(d => d.estado === 'listo').length
  const cache = await caches.open(CACHE_MODELOS)
  let descargadas = 0

  for (const descarga of todas.filter(d => d.estado === 'pendiente')) {
    // cache: "reload" evita que la caché HTTP del navegador responda por la red.
    const respuesta = await fetch(urlDeModelo(descarga.modeloId), { cache: 'reload' })
    if (!respuesta.ok) {
      throw new Error(`${descarga.modeloId}: el servidor respondió ${respuesta.status}`)
    }
    await cache.put(urlDeModelo(descarga.modeloId), respuesta)
    await marcarDescargaLista(db, descarga.modeloId)
    hechos++
    descargadas++
    await alProgresar(hechos, total)
  }

  return descargadas
}

/** Lee una ficha: primero la caché (sin conexión), después la red, y si no, null. */
export async function leerFicha(id: string): Promise<Ficha | null> {
  try {
    const cache = await caches.open(CACHE_MODELOS)
    const guardada = await cache.match(urlDeModelo(id))
    if (guardada) return (await guardada.json()) as Ficha
  } catch {
    /* sin Cache Storage: se intenta la red */
  }

  try {
    const respuesta = await fetch(urlDeModelo(id))
    if (respuesta.ok) return (await respuesta.json()) as Ficha
  } catch {
    /* sin red */
  }

  return null
}
