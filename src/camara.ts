// camara.ts — Sesión 36: la cámara como fondo vivo del visor.
// Es la base de la realidad aumentada, no la RA: el modelo todavía no está anclado al mundo.

/** Abre la cámara trasera, conecta el flujo al video y lo reproduce. */
export async function iniciarCamaraDeFondo(video: HTMLVideoElement): Promise<MediaStream> {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: {
      facingMode: { ideal: 'environment' },
      width: { ideal: 1280 },
      height: { ideal: 720 },
    },
    audio: false,
  })

  video.srcObject = stream

  try {
    await video.play()
  } catch (error) {
    stream.getTracks().forEach((pista) => pista.stop())
    video.srcObject = null
    throw error
  }

  return stream
}

/** Detiene todas las pistas y deja el video sin fuente. */
export function detenerCamaraDeFondo(video: HTMLVideoElement, stream: MediaStream | null): void {
  stream?.getTracks().forEach((pista) => pista.stop())
  video.srcObject = null
}

/** Traduce los errores de getUserMedia a mensajes que el usuario entiende. */
export function describirErrorCamara(error: unknown): string {
  const nombre = (error as { name?: string } | null)?.name

  switch (nombre) {
    case 'NotAllowedError':
      return 'Bloqueaste el permiso de cámara. Habilítalo desde el candado de la barra de direcciones.'
    case 'NotFoundError':
      return 'Este dispositivo no tiene cámara disponible.'
    case 'NotReadableError':
      return 'La cámara está siendo usada por otra aplicación.'
    case 'OverconstrainedError':
      return 'La cámara no soporta la configuración pedida.'
    case 'SecurityError':
      return 'El navegador tiene deshabilitado el acceso a la cámara en este documento.'
    case 'TypeError':
      return 'La cámara solo funciona en HTTPS o en localhost.'
    default:
      return `No se pudo abrir la cámara (${nombre ?? 'error desconocido'}).`
  }
}
