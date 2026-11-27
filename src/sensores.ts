// sensores.ts — Sesión 35: control del visor con la orientación del dispositivo.
// Los sensores son mejora progresiva: OrbitControls sigue siendo el control de respaldo.

const GRADOS_A_RAD = Math.PI / 180

export interface ControlOrientacion {
  calibrar(): void
  detener(): void
}

export type PermisoOrientacion = 'granted' | 'denied' | 'no-necesario' | 'no-soportado'

/** Pide permiso en iOS; en Android/Chromium el permiso es implícito. */
export async function pedirPermisoOrientacion(): Promise<PermisoOrientacion> {
  if (!('DeviceOrientationEvent' in window)) return 'no-soportado'

  const constructor = DeviceOrientationEvent as typeof DeviceOrientationEvent & {
    requestPermission?: () => Promise<'granted' | 'denied'>
  }

  if (typeof constructor.requestPermission === 'function') {
    try {
      return await constructor.requestPermission()
    } catch {
      return 'denied' // p. ej. NotAllowedError por no venir de un clic
    }
  }

  return 'no-necesario'
}

/** Espera una lectura real; un computador dispara un evento con beta/gamma en null. */
export function hayOrientacionReal(timeoutMs = 1000): Promise<boolean> {
  return new Promise((resolve) => {
    const alRecibir = (evento: DeviceOrientationEvent) => {
      if (typeof evento.beta === 'number' && typeof evento.gamma === 'number') {
        limpiar()
        resolve(true)
      }
    }

    const limpiar = () => {
      window.removeEventListener('deviceorientation', alRecibir)
      clearTimeout(temporizador)
    }

    const temporizador = setTimeout(() => {
      limpiar()
      resolve(false)
    }, timeoutMs)

    window.addEventListener('deviceorientation', alRecibir)
  })
}

function limitar(valor: number, minimo: number, maximo: number): number {
  return Math.min(maximo, Math.max(minimo, valor))
}

/**
 * Convierte los ángulos absolutos en una rotación relativa a la primera lectura.
 * beta → eje X, gamma → eje Y; se limita a ±90° para evitar saltos de Euler.
 */
export function iniciarControlOrientacion(
  onRotacion: (rotX: number, rotY: number) => void,
  intervaloMs = 33
): ControlOrientacion {
  let referencia: { beta: number; gamma: number } | null = null
  let ultimaLectura: { beta: number; gamma: number } | null = null
  let ultimoAviso = 0

  const manejador = (evento: DeviceOrientationEvent) => {
    if (typeof evento.beta !== 'number' || typeof evento.gamma !== 'number') return

    ultimaLectura = { beta: evento.beta, gamma: evento.gamma }
    if (!referencia) referencia = { ...ultimaLectura }

    const ahora = performance.now()
    if (ahora - ultimoAviso < intervaloMs) return
    ultimoAviso = ahora

    const dBeta = limitar(evento.beta - referencia.beta, -90, 90)
    const dGamma = limitar(evento.gamma - referencia.gamma, -90, 90)
    onRotacion(dBeta * GRADOS_A_RAD, dGamma * GRADOS_A_RAD)
  }

  window.addEventListener('deviceorientation', manejador)

  return {
    calibrar() {
      referencia = ultimaLectura ? { ...ultimaLectura } : null
      onRotacion(0, 0) // vuelve a neutro de inmediato, sin esperar otra lectura
    },
    detener() {
      window.removeEventListener('deviceorientation', manejador)
    },
  }
}
