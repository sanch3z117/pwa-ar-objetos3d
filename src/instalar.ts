// instalar.ts — Sesión 41: instalación guiada de la PWA.
// El navegador decide CUÁNDO la app es instalable (beforeinstallprompt); la
// página decide CÓMO ofrecerlo, con un botón propio.

export type EstadoInstalacion =
  | 'instalada'
  | 'recien-instalada'
  | 'instalable'
  | 'ios'
  | 'no-disponible'

interface EventoInstalacion extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

export const TEXTO_INSTALACION = {
  instalada: '✓ Estás usando Atlas 3D como app instalada.',
  recienInstalada: '✓ Instalada. Ábrela desde su icono en la pantalla de inicio.',
  instalable: 'Puedes instalarla: se abre a pantalla completa, desde su icono, y funciona sin conexión.',
  ios: 'En iPhone y iPad no hay botón: en Safari toca Compartir y luego «Añadir a pantalla de inicio».',
  rechazada:
    'Cancelaste la instalación. Chrome decide cuándo volver a ofrecerla; mientras tanto, usa el menú ⋮ → «Instalar app».',
  noDisponible:
    'Este navegador no ofrece instalar desde la página. Si ya la instalaste, ábrela desde su icono; si no, usa el menú del navegador → «Instalar app».',
} as const

let evento: EventoInstalacion | null = null
let recienInstalada = false
let rechazada = false
let avisar: () => void = () => {}

/** iPhone/iPad; el iPad reciente se presenta como «Mac» con pantalla táctil. */
function esIOS(): boolean {
  const agente = navigator.userAgent
  return /iPhone|iPad|iPod/.test(agente) || (/Macintosh/.test(agente) && navigator.maxTouchPoints > 1)
}

/** Android/escritorio: display-mode; iOS: la propiedad no estándar `standalone`. */
export function estaInstalada(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

export function instalacionRechazada(): boolean {
  return rechazada
}

export function estadoInstalacion(): EstadoInstalacion {
  // `estaInstalada()` va primero: una app abierta desde su icono no debe invitar a
  // instalar lo que ya está instalado.
  if (estaInstalada()) return 'instalada'
  if (recienInstalada) return 'recien-instalada'
  if (evento) return 'instalable'
  if (esIOS()) return 'ios'
  return 'no-disponible'
}

/** Escucha los eventos de instalación y avisa en cada cambio de estado. */
export function iniciarInstalacion(alCambiar: () => void): void {
  avisar = alCambiar

  window.addEventListener('beforeinstallprompt', (e) => {
    // Sin esto, Chrome móvil muestra su propia barrita de «Instalar» y tu botón
    // compite con ella. Con preventDefault, la decisión de cuándo mostrar la
    // invitación pasa a la página.
    e.preventDefault()
    evento = e as EventoInstalacion
    rechazada = false
    avisar()
  })

  window.addEventListener('appinstalled', () => {
    evento = null
    recienInstalada = true
    avisar()
  })

  // Cambiar entre pestaña del navegador y ventana de app también cambia el modo.
  window.matchMedia('(display-mode: standalone)').addEventListener('change', () => avisar())
  avisar()
}

/** Usa el evento guardado. Debe llamarse dentro de un clic y el evento sirve UNA vez. */
export async function pedirInstalacion(): Promise<'accepted' | 'dismissed' | 'no-disponible'> {
  if (!evento) return 'no-disponible'
  const guardado = evento
  evento = null // un evento solo se puede usar una vez: se suelta antes de esperar
  await guardado.prompt()
  const { outcome } = await guardado.userChoice
  rechazada = outcome === 'dismissed'
  avisar()
  return outcome
}
