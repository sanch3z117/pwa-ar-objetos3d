// avisos.ts — Sesión 37: notificaciones locales del Atlas 3D.
// El Atlas no tiene servidor, así que no hay push: solo avisos locales que se
// muestran a través del Service Worker (registration.showNotification).

const BASE = import.meta.env.BASE_URL

export type EstadoAvisos = 'granted' | 'denied' | 'default' | 'no-soportado'

/** Estado actual del permiso, sin mostrar ningún aviso. */
export function estadoAvisos(): EstadoAvisos {
  if (!('Notification' in window)) return 'no-soportado'
  return Notification.permission
}

/** Pide permiso. Solo debe llamarse desde un gesto del usuario. */
export async function pedirPermisoAvisos(): Promise<EstadoAvisos> {
  if (!('Notification' in window)) return 'no-soportado'
  return Notification.requestPermission()
}

/** Muestra una notificación a través del Service Worker (funciona también en Android). */
export async function mostrarAviso(
  titulo: string,
  cuerpo: string,
  url = BASE,
  tag = 'atlas-aviso'
): Promise<boolean> {
  if (estadoAvisos() !== 'granted') return false
  const reg = await navigator.serviceWorker.ready
  await reg.showNotification(titulo, {
    body: cuerpo,
    icon: `${BASE}iconos/atlas-192.png`,
    badge: `${BASE}iconos/atlas-192.png`,
    tag,
    data: { url },
  })
  return true
}
