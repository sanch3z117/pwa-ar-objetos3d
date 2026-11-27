// db.ts — IndexedDB del Atlas 3D: el progreso del usuario.
// Sesión 33: esquema, CRUD, consultas con índice/cursor y nota de estudio
// cifrada (reutiliza cripto.ts, el patrón de la Sesión 22).
// Sesión 37: store `descargas` para la bandeja de fichas descargadas.
// Sesión 40: migración de los identificadores de la demo (modelo-demo-N) a los reales.

import { cifrarTexto, descifrarTexto } from './cripto.ts'

export interface RegistroProgreso {
  modeloId: string
  favorito: boolean
  ultimaVisita: number | null
  notaCifrada: ArrayBuffer | null
  notaIv: Uint8Array | null
}

/** Estado de la descarga de una ficha de modelo. */
export interface Descarga {
  modeloId: string
  estado: 'pendiente' | 'listo'
}

/** Sesión 40: correspondencia entre los identificadores viejos y los nuevos. */
export const RENOMBRES_V3: Record<string, string> = {
  'modelo-demo-1': 'mvc',
  'modelo-demo-2': 'capas',
  'modelo-demo-3': 'microservicios',
}

const NOMBRE_DB = 'atlas3d-progreso-db'
const VERSION_DB = 3

/** Abre (o migra) la base de datos del progreso. Los stores e índices solo se tocan aquí. */
export function abrirBaseDeDatos(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const peticion = indexedDB.open(NOMBRE_DB, VERSION_DB)

    peticion.onupgradeneeded = event => {
      const db = (event.target as IDBOpenDBRequest).result
      const tx = (event.target as IDBOpenDBRequest).transaction!

      // Migración por tramos (Sesión 22/26): quien viene de una versión anterior
      // conserva su progreso y solo recibe lo nuevo.
      if (event.oldVersion < 1) {
        const store = db.createObjectStore('progreso', { keyPath: 'modeloId' })
        store.createIndex('porFavorito', 'favorito', { unique: false })
        store.createIndex('porUltimaVisita', 'ultimaVisita', { unique: false })
        db.createObjectStore('config', { keyPath: 'clave' })
      }

      if (event.oldVersion < 2) {
        // Sesión 37: cola de descargas de fichas.
        db.createObjectStore('descargas', { keyPath: 'modeloId' })
      }

      if (event.oldVersion >= 1 && event.oldVersion < 3) {
        // Sesión 40: la clave de un registro no se puede cambiar: se lee cada
        // registro viejo, se escribe con la clave nueva y se borra el viejo,
        // todo dentro de la transacción de la migración.
        migrarIdentificadores(tx.objectStore('progreso'), false)
        migrarIdentificadores(tx.objectStore('descargas'), true)
      }
    }

    peticion.onsuccess = event => resolve((event.target as IDBOpenDBRequest).result)
    peticion.onerror = event => reject((event.target as IDBOpenDBRequest).error)
  })
}

/**
 * Reescribe los registros con identificador viejo. En `descargas` vuelven a
 * «pendiente»: la caché de modelos aún no tiene los archivos nuevos.
 */
function migrarIdentificadores(store: IDBObjectStore, reiniciarDescarga: boolean): void {
  for (const [viejo, nuevo] of Object.entries(RENOMBRES_V3)) {
    const lectura = store.get(viejo)
    lectura.onsuccess = () => {
      const registro = lectura.result as Record<string, unknown> | undefined
      if (!registro) return
      store.delete(viejo)
      store.put({
        ...registro,
        modeloId: nuevo,
        ...(reiniciarDescarga ? { estado: 'pendiente' } : {}),
      })
    }
  }
}

/** Marca un modelo como visto. put(): crea el registro la primera vez, actualiza después. */
export function marcarModeloVisto(db: IDBDatabase, modeloId: string): Promise<RegistroProgreso> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('progreso', 'readwrite')
    const store = tx.objectStore('progreso')
    const peticion = store.get(modeloId)

    peticion.onsuccess = () => {
      const registro: RegistroProgreso = (peticion.result as RegistroProgreso | undefined) || {
        modeloId,
        favorito: false,
        ultimaVisita: null,
        notaCifrada: null,
        notaIv: null,
      }
      registro.ultimaVisita = Date.now()
      const escritura = store.put(registro)
      escritura.onsuccess = () => resolve(registro)
      escritura.onerror = () => reject(escritura.error)
    }
    peticion.onerror = () => reject(peticion.error)
  })
}

/** Alterna el favorito de un modelo y devuelve su nuevo estado. */
export function alternarFavorito(db: IDBDatabase, modeloId: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('progreso', 'readwrite')
    const store = tx.objectStore('progreso')
    const peticion = store.get(modeloId)

    peticion.onsuccess = () => {
      const registro: RegistroProgreso = (peticion.result as RegistroProgreso | undefined) || {
        modeloId,
        favorito: false,
        ultimaVisita: null,
        notaCifrada: null,
        notaIv: null,
      }
      registro.favorito = !registro.favorito
      const escritura = store.put(registro)
      escritura.onsuccess = () => resolve(registro.favorito)
      escritura.onerror = () => reject(escritura.error)
    }
    peticion.onerror = () => reject(peticion.error)
  })
}

/** Devuelve los modelos favoritos del store. */
export function obtenerFavoritos(db: IDBDatabase): Promise<RegistroProgreso[]> {
  return new Promise(resolve => {
    const store = db.transaction('progreso', 'readonly').objectStore('progreso')

    // Nota: IndexedDB no admite valores booleanos como clave, así que el índice
    // porFavorito no puede contener registros (IDBKeyRange.only(true) lanza
    // DataError). Se recorre el store y se filtra por el campo favorito.
    const todos = store.getAll()
    todos.onsuccess = () => resolve((todos.result as RegistroProgreso[]).filter(r => r.favorito))
    todos.onerror = () => resolve([])
  })
}

/** Todo el progreso (para las tarjetas del catálogo: favorito y última visita por modelo). */
export function obtenerTodoElProgreso(db: IDBDatabase): Promise<RegistroProgreso[]> {
  return new Promise((resolve, reject) => {
    const peticion = db.transaction('progreso', 'readonly').objectStore('progreso').getAll()
    peticion.onsuccess = () => resolve(peticion.result as RegistroProgreso[])
    peticion.onerror = () => reject(peticion.error)
  })
}

/** Guarda la sal del cifrado (no es secreta; la contraseña nunca se guarda). */
export function guardarConfig(db: IDBDatabase, clave: string, valor: unknown): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('config', 'readwrite')
    const peticion = tx.objectStore('config').put({ clave, valor })
    peticion.onsuccess = () => resolve()
    peticion.onerror = () => reject(peticion.error)
  })
}

/** Lee un valor de configuración. Devuelve undefined si no existe. */
export function obtenerConfig<T>(db: IDBDatabase, clave: string): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('config', 'readonly')
    const peticion = tx.objectStore('config').get(clave)
    peticion.onsuccess = () => resolve(peticion.result ? ((peticion.result as { valor: T }).valor) : undefined)
    peticion.onerror = () => reject(peticion.error)
  })
}

/** Guarda (cifrada) la nota de estudio de un modelo. El resto del registro queda plano. */
export async function guardarNotaDeEstudio(db: IDBDatabase, clave: CryptoKey, modeloId: string, texto: string): Promise<void> {
  const { cifrado, iv } = await cifrarTexto(clave, texto)
  return new Promise((resolve, reject) => {
    const tx = db.transaction('progreso', 'readwrite')
    const store = tx.objectStore('progreso')
    const lectura = store.get(modeloId)

    lectura.onsuccess = () => {
      const registro: RegistroProgreso = (lectura.result as RegistroProgreso | undefined) || {
        modeloId,
        favorito: false,
        ultimaVisita: null,
        notaCifrada: null,
        notaIv: null,
      }
      registro.notaCifrada = cifrado
      registro.notaIv = iv
      const escritura = store.put(registro)
      escritura.onsuccess = () => resolve()
      escritura.onerror = () => reject(escritura.error)
    }
    lectura.onerror = () => reject(lectura.error)
  })
}

/** Descifra la nota de estudio de un registro. */
export function leerNotaDeEstudio(clave: CryptoKey, registro: RegistroProgreso): Promise<string> {
  return descifrarTexto(clave, { cifrado: registro.notaCifrada!, iv: registro.notaIv! })
}

// --- Sesión 37: cola de descargas de fichas ------------------------------

/** Anota (o reinicia a «pendiente») la descarga de varios modelos. */
export function encolarDescargas(db: IDBDatabase, ids: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('descargas', 'readwrite')
    const store = tx.objectStore('descargas')
    ids.forEach(modeloId => store.put({ modeloId, estado: 'pendiente' } satisfies Descarga))
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

/** Todas las entradas de la cola de descargas. */
export function obtenerDescargas(db: IDBDatabase): Promise<Descarga[]> {
  return new Promise((resolve, reject) => {
    const peticion = db.transaction('descargas', 'readonly').objectStore('descargas').getAll()
    peticion.onsuccess = () => resolve(peticion.result as Descarga[])
    peticion.onerror = () => reject(peticion.error)
  })
}

/** Marca una ficha como descargada. */
export function marcarDescargaLista(db: IDBDatabase, modeloId: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('descargas', 'readwrite')
    tx.objectStore('descargas').put({ modeloId, estado: 'listo' } satisfies Descarga)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}
