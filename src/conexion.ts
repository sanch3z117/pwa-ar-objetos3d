// conexion.ts — Sesión 41: saber si hay conexión sin prometer de más.
// navigator.onLine en false es fiable; en true solo dice «hay alguna red».

/** Escucha online/offline y avisa también con el estado inicial. Devuelve la función para dejar de escuchar. */
export function iniciarConexion(alCambiar: (enLinea: boolean) => void): () => void {
  const alSubir = () => alCambiar(true)
  const alBajar = () => alCambiar(false)

  window.addEventListener('online', alSubir)
  window.addEventListener('offline', alBajar)
  alCambiar(navigator.onLine)

  return () => {
    window.removeEventListener('online', alSubir)
    window.removeEventListener('offline', alBajar)
  }
}
