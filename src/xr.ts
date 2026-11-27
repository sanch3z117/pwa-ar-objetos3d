// xr.ts — Sesiones 38 y 39: detección y arranque de realidad aumentada con WebXR.
// La sesión immersive-ar la muestra el navegador y el sistema; la página solo dibuja.

export type SoporteAR = 'disponible' | 'contexto-inseguro' | 'sin-webxr' | 'sin-ar'

export interface DiagnosticoAR {
  estado: SoporteAR
  lineas: string[]
}

type SesionARExt = XRSession & {
  domOverlayState?: unknown
  enabledFeatures?: string[]
  requestHitTestSource?: unknown
}

/** Comprueba, una por una, si este dispositivo puede abrir AR. No abre nada. */
export async function diagnosticarAR(): Promise<DiagnosticoAR> {
  const lineas: string[] = []

  const seguro = window.isSecureContext
  lineas.push(`Contexto seguro (HTTPS o localhost): ${seguro ? 'sí' : 'NO'}`)
  if (!seguro) return { estado: 'contexto-inseguro', lineas }

  lineas.push(`navigator.xr: ${navigator.xr ? 'presente' : 'AUSENTE'}`)
  if (!navigator.xr) return { estado: 'sin-webxr', lineas }

  try {
    // Responde si el DISPOSITIVO puede abrir ese modo; no pide permiso ni abre nada.
    const soportado = await navigator.xr.isSessionSupported('immersive-ar')
    lineas.push(`isSessionSupported("immersive-ar"): ${soportado}`)
    return { estado: soportado ? 'disponible' : 'sin-ar', lineas }
  } catch (error) {
    const nombre = error instanceof Error ? error.name : String(error)
    lineas.push(`isSessionSupported("immersive-ar") lanzó: ${nombre}`)
    return { estado: 'sin-ar', lineas }
  }
}

/** Texto para cada uno de los cuatro estados de soporte. */
export function mensajeSoporteAR(estado: SoporteAR): string {
  switch (estado) {
    case 'disponible':
      return 'Este dispositivo puede abrir una sesión de realidad aumentada.'
    case 'contexto-inseguro':
      return 'La realidad aumentada exige HTTPS o localhost.'
    case 'sin-webxr':
      return 'Este navegador no ofrece WebXR (por ejemplo, Safari en iPhone o Firefox). El visor 3D sigue funcionando.'
    case 'sin-ar':
      return 'Este dispositivo no admite realidad aumentada en el navegador (por ejemplo, un computador de escritorio sin el emulador activado).'
  }
}

/**
 * Pide la sesión AR. DEBE llamarse desde un clic: sin gesto del usuario, el
 * navegador la rechaza con SecurityError.
 *
 * `hit-test` se pide como REQUERIDA: con ella opcional, algunos teléfonos la
 * concedían sin entregar nunca una superficie. Si el dispositivo no la ofrece
 * (NotSupportedError), se reintenta con todo opcional y la app usa su plan B.
 */
export function pedirSesionAR(overlay: HTMLElement | null): Promise<XRSession> {
  const abrir = (requeridas: string[], opcionales: string[]): Promise<XRSession> => {
    const opciones = {
      requiredFeatures: requeridas,
      optionalFeatures: opcionales,
    } as XRSessionInit & { domOverlay?: { root: Element } }
    if (overlay) opciones.domOverlay = { root: overlay }
    return navigator.xr!.requestSession('immersive-ar', opciones)
  }

  return abrir(['local', 'hit-test'], ['dom-overlay', 'anchors']).catch((error: DOMException) => {
    if (error.name !== 'NotSupportedError') throw error
    return abrir(['local'], ['dom-overlay', 'hit-test', 'anchors'])
  })
}

/** Traduce los errores de requestSession a mensajes útiles. */
export function describirErrorAR(error: unknown): string {
  const nombre = (error as { name?: string } | null)?.name
  switch (nombre) {
    case 'NotSupportedError':
      return 'Este dispositivo no puede abrir realidad aumentada con las funciones que pide la app.'
    case 'SecurityError':
      return 'El navegador rechazó la sesión de realidad aumentada: se denegó el permiso o la petición no vino de un toque del usuario.'
    case 'NotAllowedError':
      return 'No se permitió abrir la realidad aumentada. Revisa los permisos de cámara.'
    default:
      return 'No se pudo iniciar la realidad aumentada. Inténtalo de nuevo.'
  }
}

export interface CapacidadesAR {
  overlay: boolean // dom-overlay: botones HTML y dedos sobre la cámara
  hitTest: boolean // hit-test: preguntar «¿dónde hay una superficie en esta dirección?»
  anclas: boolean // anchors: fijar un punto del mundo real que el sistema sigue corrigiendo
}

/** Pedir una función opcional no garantiza recibirla: se comprueba lo concedido. */
export function capacidadesDe(sesion: XRSession): CapacidadesAR {
  const sesionExt = sesion as SesionARExt
  const concedidas = sesionExt.enabledFeatures
  const tiene = (nombre: string, respaldo: boolean) =>
    Array.isArray(concedidas) ? concedidas.includes(nombre) : respaldo

  return {
    overlay: Boolean(sesionExt.domOverlayState),
    hitTest: tiene('hit-test', typeof sesionExt.requestHitTestSource === 'function'),
    anclas: tiene('anchors', typeof XRFrame !== 'undefined' && 'createAnchor' in XRFrame.prototype),
  }
}
