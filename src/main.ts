import './style.css'
import { registerSW } from 'virtual:pwa-register'
import {
  abrirBaseDeDatos,
  alternarFavorito,
  encolarDescargas,
  guardarNotaDeEstudio,
  leerNotaDeEstudio,
  marcarModeloVisto,
  obtenerDescargas,
  obtenerTodoElProgreso,
  type RegistroProgreso,
} from './datos/db.ts'
import { derivarClaveDesdeContrasena } from './datos/cripto.ts'
import { crearVisor, type EstadoAR } from './visor.ts'
import { CATALOGO, modeloPorId } from './modelos/index.ts'
import { ROLES, type DefinicionModelo } from './modelos/tipos.ts'
import {
  hayOrientacionReal,
  iniciarControlOrientacion,
  pedirPermisoOrientacion,
  type ControlOrientacion,
} from './sensores.ts'
import { describirErrorCamara, detenerCamaraDeFondo, iniciarCamaraDeFondo } from './camara.ts'
import { estadoAvisos, mostrarAviso, pedirPermisoAvisos } from './avisos.ts'
import { descargarPendientes, ETIQUETA_SYNC, leerFicha, MODELOS_IDS, type Ficha } from './descargas.ts'
import {
  estadoInstalacion,
  iniciarInstalacion,
  instalacionRechazada,
  pedirInstalacion,
  TEXTO_INSTALACION,
} from './instalar.ts'
import { iniciarConexion } from './conexion.ts'
import { describirErrorAR, diagnosticarAR, mensajeSoporteAR, pedirSesionAR } from './xr.ts'
import { describirRastro } from './rastro.ts'

registerSW({
  immediate: true,
  onRegisteredSW(swUrl, registration) {
    console.log('SW de Workbox registrado:', swUrl, registration)
  },
  onOfflineReady() {
    estadoDescarga.textContent = '✓ La app ya funciona sin conexión.'
  },
  onRegisterError(error) {
    console.error('Error al registrar el SW de Workbox:', error)
  },
})

// ── Plantilla de la interfaz ──────────────────────────────────────────────
document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
  <p id="estado-conexion" class="estado-conexion" role="status" hidden></p>

  <main class="contenido">
    <section class="visor-zona">
      <div class="visor-barra">
        <button type="button" id="btn-orientacion">📱 Rotar con el teléfono</button>
        <button type="button" id="btn-calibrar" disabled>Calibrar</button>
        <button type="button" id="btn-camara">📷 Cámara de fondo</button>
        <button type="button" id="btn-ar" disabled>🥽 Ver en AR</button>
        <span id="lectura-visor" class="lectura-visor"></span>
      </div>
      <p id="aviso-visor" class="aviso-visor" role="status" hidden></p>
      <div id="visor" class="visor">
        <video id="fondo-camara" class="fondo-camara" playsinline muted hidden></video>
      </div>

      <section class="modelo-panel" aria-label="Modelo de arquitectura">
        <div class="modelo-tabs" id="tabs-modelo" role="group" aria-label="Elegir modelo"></div>
        <p id="modelo-resumen" class="modelo-resumen"></p>
        <div id="leyenda" class="leyenda" aria-label="Leyenda de colores"></div>
        <div id="chips-piezas" class="chips" role="group" aria-label="Piezas del modelo"></div>
        <div id="pieza-detalle" class="pieza-detalle" aria-live="polite"></div>
      </section>

      <p id="estado-ar" class="estado-ar" role="status"></p>
      <details class="diag-ar">
        <summary>Diagnóstico de realidad aumentada</summary>
        <pre id="diag-ar" class="diag-ar-texto"></pre>
        <button type="button" id="btn-recomprobar">Comprobar de nuevo</button>
      </details>
      <p class="aviso-demo">Toca una pieza para ver qué hace; arrastra para girar la vista. Con la cámara de fondo NO es realidad aumentada: el modelo solo se dibuja encima del video. El botón «Ver en AR» abre una sesión WebXR real: el anillo verde busca una superficie, tocas para apoyar el modelo y lo mueves, giras y escalas con los dedos; con ◀ ▶ recorres sus piezas.</p>
    </section>

    <section class="instalar-zona" aria-labelledby="titulo-instalar">
      <h2 id="titulo-instalar">Instalar la app</h2>
      <div class="instalar-barra">
        <button type="button" id="btn-instalar" hidden>⬇ Instalar Atlas 3D</button>
        <span id="estado-instalacion" class="estado-instalacion" role="status"></span>
      </div>
    </section>

    <section class="descargas-zona" aria-labelledby="titulo-descargas">
      <h2 id="titulo-descargas">Uso sin conexión</h2>
      <div class="descargas-barra">
        <button type="button" id="btn-avisos">🔔 Activar avisos</button>
        <button type="button" id="btn-descargar">⬇ Descargar fichas para usar sin conexión</button>
        <span id="estado-avisos" class="estado-avisos"></span>
      </div>
      <progress id="progreso-descarga" hidden></progress>
      <p id="estado-descarga" class="estado-descarga" role="status"></p>
    </section>
  </main>

  <div id="xr-overlay" class="xr-overlay">
    <p id="xr-estado"></p>
    <p id="xr-datos" class="xr-datos"></p>
    <div class="xr-piezas">
      <button type="button" id="btn-pieza-ant" aria-label="Pieza anterior">◀</button>
      <p id="xr-pieza" class="xr-pieza"></p>
      <button type="button" id="btn-pieza-sig" aria-label="Pieza siguiente">▶</button>
    </div>
    <button type="button" id="btn-salir-ar">Salir de AR</button>
  </div>

  <div class="atlas-demo">
    <h1>Atlas 3D de Arquitectura de Software</h1>
    <p class="aviso-demo">Marca cada modelo como visto, guárdalo como favorito o escribe una nota de estudio (se cifra en tu dispositivo).</p>
    <div class="modelos-grid" id="modelos-grid"></div>
  </div>
`

// ── Elementos ──────────────────────────────────────────────────────────────
const estadoConexion = document.querySelector<HTMLParagraphElement>('#estado-conexion')!
const visorEl = document.querySelector<HTMLElement>('#visor')!
const videoFondo = document.querySelector<HTMLVideoElement>('#fondo-camara')!
const overlayAR = document.querySelector<HTMLElement>('#xr-overlay')!
const xrEstado = document.querySelector<HTMLParagraphElement>('#xr-estado')!
const xrDatos = document.querySelector<HTMLParagraphElement>('#xr-datos')!
const xrPieza = document.querySelector<HTMLParagraphElement>('#xr-pieza')!
const btnPiezaAnt = document.querySelector<HTMLButtonElement>('#btn-pieza-ant')!
const btnPiezaSig = document.querySelector<HTMLButtonElement>('#btn-pieza-sig')!
const btnSalirAR = document.querySelector<HTMLButtonElement>('#btn-salir-ar')!
const tabsModelo = document.querySelector<HTMLDivElement>('#tabs-modelo')!
const modeloResumen = document.querySelector<HTMLParagraphElement>('#modelo-resumen')!
const leyendaEl = document.querySelector<HTMLDivElement>('#leyenda')!
const chipsPiezas = document.querySelector<HTMLDivElement>('#chips-piezas')!
const piezaDetalle = document.querySelector<HTMLDivElement>('#pieza-detalle')!
const btnOrientacion = document.querySelector<HTMLButtonElement>('#btn-orientacion')!
const btnCalibrar = document.querySelector<HTMLButtonElement>('#btn-calibrar')!
const btnCamara = document.querySelector<HTMLButtonElement>('#btn-camara')!
const btnAR = document.querySelector<HTMLButtonElement>('#btn-ar')!
const lecturaVisor = document.querySelector<HTMLSpanElement>('#lectura-visor')!
const avisoVisorEl = document.querySelector<HTMLParagraphElement>('#aviso-visor')!
const estadoAREl = document.querySelector<HTMLParagraphElement>('#estado-ar')!
const detallesAR = document.querySelector<HTMLDetailsElement>('.diag-ar')!
const diagAR = document.querySelector<HTMLPreElement>('#diag-ar')!
const btnRecomprobar = document.querySelector<HTMLButtonElement>('#btn-recomprobar')!
const btnAvisos = document.querySelector<HTMLButtonElement>('#btn-avisos')!
const btnDescargar = document.querySelector<HTMLButtonElement>('#btn-descargar')!
const estadoAvisosEl = document.querySelector<HTMLSpanElement>('#estado-avisos')!
const progresoDescarga = document.querySelector<HTMLProgressElement>('#progreso-descarga')!
const estadoDescarga = document.querySelector<HTMLParagraphElement>('#estado-descarga')!
const btnInstalar = document.querySelector<HTMLButtonElement>('#btn-instalar')!
const estadoInstalacionEl = document.querySelector<HTMLSpanElement>('#estado-instalacion')!
const modelosGrid = document.querySelector<HTMLDivElement>('#modelos-grid')!

// ── Estado ────────────────────────────────────────────────────────────────
let db: IDBDatabase | null = null
let modeloActualId: string | null = null
let piezaActual: string | null = null
let fichaActual: Ficha | null = null
let sesionAR: XRSession | null = null
let controlOrientacion: ControlOrientacion | null = null
let streamFondo: MediaStream | null = null
let claveSesion: CryptoKey | null = null
let progresoActual = new Map<string, RegistroProgreso>()
let descargados = new Set<string>()
let yaDesplazado = false

const GRADOS_A_RAD = Math.PI / 180
const MODELO_DESTACADO = new URLSearchParams(location.search).get('modelo')

function avisarVisor(mensaje: string): void {
  avisoVisorEl.textContent = mensaje
  avisoVisorEl.hidden = mensaje.length === 0
}

const visor = crearVisor(visorEl, {
  overlay: overlayAR,
  alCambiar: mostrarEstadoAR,
  alTerminar() {
    sesionAR = null
    btnAR.disabled = false
    overlayAR.classList.remove('activa')
    estadoAREl.textContent = 'La sesión de realidad aumentada terminó.'
    xrEstado.textContent = 'Sesión terminada'
    xrDatos.textContent = ''
  },
})
visor.alSeleccionar((id) => sincronizarPieza(id))

// ── Modelos y piezas ──────────────────────────────────────────────────────
function elegirModelo(id: string): void {
  const def = modeloPorId(id)
  if (!def) return
  modeloActualId = id
  piezaActual = null
  fichaActual = null
  visor.mostrarModelo(def)

  tabsModelo.innerHTML = CATALOGO.map(
    (m) => `<button type="button" class="tab" data-id="${m.id}" aria-pressed="${m.id === id}">${m.nombre}</button>`
  ).join('')
  tabsModelo.querySelectorAll<HTMLButtonElement>('.tab').forEach((b) => {
    b.addEventListener('click', () => elegirModelo(b.dataset.id!))
  })

  modeloResumen.textContent = def.resumen
  const roles = [...new Set(def.piezas.map((p) => p.rol))]
  leyendaEl.innerHTML = roles
    .map((r) => `<span class="leyenda-item"><i style="background:${ROLES[r].css}"></i>${ROLES[r].nombre}</span>`)
    .join('')
  chipsPiezas.innerHTML = def.piezas
    .map(
      (p) =>
        `<button type="button" class="chip" data-id="${p.id}" aria-pressed="false"><i style="background:${ROLES[p.rol].css}"></i>${p.nombre}</button>`
    )
    .join('')
  chipsPiezas.querySelectorAll<HTMLButtonElement>('.chip').forEach((b) => {
    b.addEventListener('click', () => {
      const nueva = piezaActual === b.dataset.id ? null : b.dataset.id!
      sincronizarPieza(nueva)
    })
  })

  pintarDetalle()
  pintarPiezaAR()
  void leerFicha(id).then((ficha) => {
    if (modeloActualId !== id) return
    fichaActual = ficha
    pintarDetalle()
    pintarPiezaAR()
  })
}

function sincronizarPieza(id: string | null): void {
  piezaActual = id
  visor.seleccionar(id)
  chipsPiezas.querySelectorAll<HTMLButtonElement>('.chip').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.id === id))
  })
  pintarDetalle()
  pintarPiezaAR()
}

function nombresDe(def: DefinicionModelo, ids: string[]): string {
  return ids.map((x) => def.piezas.find((p) => p.id === x)?.nombre ?? x).join(', ')
}

function pintarDetalle(): void {
  const def = modeloActualId ? modeloPorId(modeloActualId) : undefined
  if (!def) {
    piezaDetalle.innerHTML = ''
    return
  }
  if (!piezaActual) {
    const extra = fichaActual
      ? `<p><b>Cuándo usarlo.</b> ${fichaActual.cuandoUsarla}</p><p><b>Riesgo.</b> ${fichaActual.riesgo}</p>`
      : '<p class="nota-ficha">Detalle ampliado no disponible: descarga las fichas (abajo) para leerlo sin conexión.</p>'
    piezaDetalle.innerHTML = `<p>Toca una pieza del modelo, o elígela en la lista, para ver qué hace. Toca la misma pieza otra vez para soltarla.</p>${extra}`
    return
  }
  const pieza = def.piezas.find((p) => p.id === piezaActual)
  if (!pieza) return
  const extra = fichaActual?.piezas[pieza.id]
  const detalleExtra = extra
    ? `<p><b>Responsabilidad.</b> ${extra.responsabilidad}</p><p><b>Habla con:</b> ${nombresDe(def, extra.hablaCon ?? [])}.</p>`
    : !fichaActual
      ? '<p class="nota-ficha">Detalle ampliado no disponible: descarga las fichas (abajo) para leerlo sin conexión.</p>'
      : ''
  piezaDetalle.innerHTML = `<h3><i style="background:${ROLES[pieza.rol].css}"></i>${pieza.nombre} <small>${ROLES[pieza.rol].nombre}</small></h3><p>${pieza.resumen}</p>${detalleExtra}`
}

function pintarPiezaAR(): void {
  const def = modeloActualId ? modeloPorId(modeloActualId) : undefined
  if (!def) {
    xrPieza.textContent = ''
    return
  }
  if (!piezaActual) {
    xrPieza.textContent = `${def.nombre}. Usa ◀ ▶ para recorrer sus piezas.`
    return
  }
  const pieza = def.piezas.find((p) => p.id === piezaActual)
  const extra = fichaActual?.piezas[piezaActual]
  xrPieza.textContent = pieza ? `${pieza.nombre}: ${extra?.responsabilidad ?? pieza.resumen}` : ''
}

function recorrerPiezas(paso: number): void {
  if (!modeloActualId) return
  const def = modeloPorId(modeloActualId)
  if (!def) return
  const ids: (string | null)[] = [null, ...def.piezas.map((p) => p.id)]
  const i = ids.indexOf(piezaActual)
  const siguiente = ids[(i + paso + ids.length) % ids.length] ?? null
  sincronizarPieza(siguiente)
}

// ── Sensores (Sesión 35) ──────────────────────────────────────────────────
const apagarSensores = () => {
  controlOrientacion?.detener()
  controlOrientacion = null
  visor.controlPorSensores(false)
  btnCalibrar.disabled = true
  btnOrientacion.textContent = '📱 Rotar con el teléfono'
  lecturaVisor.textContent = ''
}

btnOrientacion.addEventListener('click', async () => {
  if (controlOrientacion) {
    apagarSensores()
    avisarVisor('Control manual restaurado. Puedes girar el modelo con el ratón o el dedo.')
    return
  }
  const permiso = await pedirPermisoOrientacion()
  if (permiso === 'denied') {
    avisarVisor('Denegaste el acceso a los sensores. Sigue disponible el control con ratón o dedo.')
    return
  }
  if (permiso === 'no-soportado' || !(await hayOrientacionReal())) {
    avisarVisor('Este dispositivo no tiene sensores de orientación. Usa el ratón o el dedo para girar el visor.')
    return
  }
  visor.controlPorSensores(true)
  controlOrientacion = iniciarControlOrientacion((x, y) => {
    visor.rotarHacia(x, y)
    lecturaVisor.textContent = `Rotación X ${Math.round(x / GRADOS_A_RAD)}° · Y ${Math.round(y / GRADOS_A_RAD)}°`
  })
  btnCalibrar.disabled = false
  btnOrientacion.textContent = '📱 Sensores: ACTIVOS (toca para apagar)'
  avisarVisor('Inclina el teléfono para girar el modelo. Usa «Calibrar» para tomar la posición actual como neutra.')
})

btnCalibrar.addEventListener('click', () => {
  if (!controlOrientacion) return
  controlOrientacion.calibrar()
  avisarVisor('Posición actual tomada como neutra.')
})

// ── Cámara de fondo (Sesión 36) ───────────────────────────────────────────
const apagarCamara = () => {
  detenerCamaraDeFondo(videoFondo, streamFondo)
  streamFondo = null
  videoFondo.hidden = true
  visor.fondoTransparente(false)
  btnCamara.textContent = '📷 Cámara de fondo'
}

const activarCamara = async () => {
  try {
    streamFondo = await iniciarCamaraDeFondo(videoFondo)
    videoFondo.hidden = false
    visor.fondoTransparente(true)
    btnCamara.textContent = '📷 Cámara: ACTIVA (toca para apagar)'
    avisarVisor('Modelo dibujado sobre la cámara. Esto es la base de la RA, no RA todavía.')
  } catch (error) {
    apagarCamara()
    avisarVisor(describirErrorCamara(error))
  }
}

btnCamara.addEventListener('click', () => {
  if (streamFondo) {
    apagarCamara()
    avisarVisor('Cámara apagada. El visor sigue funcionando sin ella.')
  } else {
    void activarCamara()
  }
})

document.addEventListener('visibilitychange', () => {
  if (document.hidden && streamFondo) {
    apagarCamara()
    avisarVisor('La cámara se apagó al salir de la página. Vuelve a activarla cuando quieras.')
  }
})

// ── Realidad aumentada (Sesiones 38-39) ──────────────────────────────────
function ayudaAR(e: EstadoAR): string {
  if (!e.hitTest) {
    return 'Este dispositivo no ofrece hit-test: el modelo está a 1,5 m delante. Toca para traerlo delante de ti.'
  }
  switch (e.fase) {
    case 'buscando':
      return e.sinSuperficie
        ? 'No encuentro superficies. Prueba con una zona con textura y buena luz, o toca la pantalla para colocar el modelo delante de ti.'
        : 'Mueve el teléfono despacio hasta ver el anillo verde sobre una superficie.'
    case 'listo':
      return 'Toca la pantalla para colocar el modelo.'
    case 'colocado':
      return e.overlay
        ? 'Arrastra para moverlo, gira con dos dedos, pellizca para el tamaño. Toca otro punto para recolocarlo.'
        : 'Modelo colocado. Toca otro punto para recolocarlo.'
  }
}

function pintarEstadoAR(e: EstadoAR): void {
  const si = (v: boolean) => (v ? 'sí' : 'no')
  const { x, y, z } = e.posicion
  const pos = e.fase === 'colocado' ? `(${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}) m` : '—'
  const ayuda = ayudaAR(e)
  const datos = `hit-test: ${si(e.hitTest)} · anclas: ${si(e.anclas)} · anclado: ${si(e.anclado)} · fase: ${e.fase} · escala: ${e.escala.toFixed(2)} · giro: ${e.giroGrados}° · pos: ${pos} · consultas: ${e.consultas} · resultados: ${e.resultados} · poses: ${e.impactos}`
  if (xrEstado.textContent !== ayuda) xrEstado.textContent = ayuda
  if (xrDatos.textContent !== datos) xrDatos.textContent = datos
}

const INTERVALO_OVERLAY_MS = 200
let ultimoPintado = 0
let pendienteAR: EstadoAR | null = null
let temporizadorAR = 0

function mostrarEstadoAR(e: EstadoAR): void {
  if (performance.now() - ultimoPintado >= INTERVALO_OVERLAY_MS) {
    ultimoPintado = performance.now()
    pintarEstadoAR(e)
    return
  }
  pendienteAR = e
  if (temporizadorAR) return
  temporizadorAR = window.setTimeout(() => {
    temporizadorAR = 0
    ultimoPintado = performance.now()
    if (pendienteAR) pintarEstadoAR(pendienteAR)
    pendienteAR = null
  }, INTERVALO_OVERLAY_MS)
}

async function comprobarAR(): Promise<void> {
  const { estado, lineas } = await diagnosticarAR()
  estadoAREl.textContent = mensajeSoporteAR(estado)
  diagAR.textContent = [...lineas, describirRastro()].join('\n')
  if (!sesionAR) btnAR.disabled = estado !== 'disponible'
  detallesAR.open = estado !== 'disponible'
}

void comprobarAR()
btnRecomprobar.addEventListener('click', () => void comprobarAR())
navigator.xr?.addEventListener('devicechange', () => void comprobarAR())

btnAR.addEventListener('click', async () => {
  avisarVisor('')
  apagarCamara()
  apagarSensores()
  try {
    // La petición ocurre DENTRO del clic: es el «gesto del usuario» que exige WebXR.
    const sesion = await pedirSesionAR(overlayAR)
    sesionAR = sesion
    btnAR.disabled = true
    overlayAR.classList.add('activa')
    await visor.entrarEnAR(sesion)
    const conOverlay = Boolean((sesion as XRSession & { domOverlayState?: unknown }).domOverlayState)
    estadoAREl.textContent = conOverlay
      ? 'Sesión de realidad aumentada activa. Usa «Salir de AR» sobre la cámara.'
      : 'Sesión de realidad aumentada activa. Este navegador no mostró el botón sobre la cámara: sal con el gesto de salida del sistema.'
  } catch (error) {
    void sesionAR?.end().catch(() => undefined)
    sesionAR = null
    overlayAR.classList.remove('activa')
    btnAR.disabled = false
    avisarVisor(describirErrorAR(error))
  }
})

btnSalirAR.addEventListener('click', () => {
  void sesionAR?.end()
})
btnSalirAR.addEventListener('beforexrselect', (e) => e.preventDefault())
btnPiezaAnt.addEventListener('beforexrselect', (e) => e.preventDefault())
btnPiezaSig.addEventListener('beforexrselect', (e) => e.preventDefault())
btnPiezaAnt.addEventListener('click', () => recorrerPiezas(-1))
btnPiezaSig.addEventListener('click', () => recorrerPiezas(1))

// ── Avisos y descargas (Sesión 37) ───────────────────────────────────────
function pintarAvisos(): void {
  const estado = estadoAvisos()
  btnAvisos.disabled = estado !== 'default'
  estadoAvisosEl.textContent =
    estado === 'granted'
      ? 'Avisos activos.'
      : estado === 'denied'
        ? 'Avisos bloqueados (cámbialo en la configuración del sitio).'
        : estado === 'no-soportado'
          ? 'Este navegador no soporta notificaciones.'
          : 'Avisos sin activar.'
}

btnAvisos.addEventListener('click', async () => {
  if (estadoAvisos() !== 'default') return
  const nuevo = await pedirPermisoAvisos()
  if (nuevo === 'granted') await mostrarAviso('Avisos activados', 'Te avisaremos cuando las fichas estén listas.')
  pintarAvisos()
})

function pintarProgreso(hechos: number, total: number): void {
  progresoDescarga.hidden = false
  progresoDescarga.max = total
  progresoDescarga.value = hechos
  estadoDescarga.textContent =
    hechos >= total
      ? `✓ ${hechos} de ${total} fichas guardadas: ya puedes consultarlas sin conexión.`
      : `Descargando… ${hechos} de ${total} fichas.`
}

async function recargarProgreso(): Promise<void> {
  if (!db) return
  const [todo, descargas] = await Promise.all([obtenerTodoElProgreso(db), obtenerDescargas(db)])
  progresoActual = new Map(todo.map((p) => [p.modeloId, p]))
  descargados = new Set(descargas.filter((d) => d.estado === 'listo').map((d) => d.modeloId))
  renderCatalogo()
  const total = descargados.size
  if (total === 0) estadoDescarga.textContent = ''
  else if (total >= MODELOS_IDS.length) estadoDescarga.textContent = `✓ ${total} de ${MODELOS_IDS.length} fichas guardadas: ya puedes consultarlas sin conexión.`
  else estadoDescarga.textContent = `${total} de ${MODELOS_IDS.length} fichas guardadas.`
}

btnDescargar.addEventListener('click', async () => {
  if (!db) return
  await encolarDescargas(db, MODELOS_IDS)
  pintarProgreso(0, MODELOS_IDS.length)
  btnDescargar.disabled = true
  try {
    let enSegundoPlano = false
    if ('serviceWorker' in navigator && 'SyncManager' in window) {
      try {
        const reg = await navigator.serviceWorker.ready
        await (reg as ServiceWorkerRegistration & { sync: { register(tag: string): Promise<void> } }).sync.register(
          ETIQUETA_SYNC
        )
        enSegundoPlano = true
        estadoDescarga.textContent = 'Descarga solicitada: el navegador la completará en cuanto haya conexión.'
      } catch {
        // Tener SyncManager no basta: register() falla si el permiso está bloqueado.
        enSegundoPlano = false
      }
    }
    if (!enSegundoPlano) {
      await descargarPendientes(db, pintarProgreso)
      await recargarProgreso()
    }
  } catch (error) {
    estadoDescarga.textContent =
      'No se pudo completar la descarga: ' + (error instanceof Error ? error.message : String(error))
  } finally {
    btnDescargar.disabled = false
  }
})

navigator.serviceWorker?.addEventListener('message', (evento: MessageEvent) => {
  const datos = evento.data as { tipo?: string; hechos?: number; total?: number }
  if (datos?.tipo === 'progreso' && typeof datos.hechos === 'number' && typeof datos.total === 'number') {
    pintarProgreso(datos.hechos, datos.total)
  }
  if (datos?.tipo === 'descarga-completa') void recargarProgreso()
})

// ── Instalación (Sesión 41) ──────────────────────────────────────────────
function pintarInstalacion(): void {
  const estado = estadoInstalacion()
  btnInstalar.hidden = estado !== 'instalable'
  estadoInstalacionEl.textContent =
    estado === 'instalada'
      ? TEXTO_INSTALACION.instalada
      : estado === 'recien-instalada'
        ? TEXTO_INSTALACION.recienInstalada
        : estado === 'instalable'
          ? TEXTO_INSTALACION.instalable
          : estado === 'ios'
            ? TEXTO_INSTALACION.ios
            : instalacionRechazada()
              ? TEXTO_INSTALACION.rechazada
              : TEXTO_INSTALACION.noDisponible
}

btnInstalar.addEventListener('click', async () => {
  btnInstalar.disabled = true
  try {
    await pedirInstalacion()
  } finally {
    btnInstalar.disabled = false
  }
})
iniciarInstalacion(pintarInstalacion)

// ── Conexión (Sesión 41) ─────────────────────────────────────────────────
let estuvoSinConexion = false
let temporizadorConexion: number | undefined
iniciarConexion((enLinea) => {
  window.clearTimeout(temporizadorConexion)
  if (!enLinea) {
    estuvoSinConexion = true
    estadoConexion.hidden = false
    estadoConexion.textContent = 'Sin conexión: los modelos y las fichas descargadas siguen disponibles.'
  } else if (estuvoSinConexion) {
    estuvoSinConexion = false
    estadoConexion.hidden = false
    estadoConexion.textContent = 'Volvió la conexión.'
    temporizadorConexion = window.setTimeout(() => {
      estadoConexion.hidden = true
    }, 3000)
  } else {
    estadoConexion.hidden = true
  }
})

// ── Catálogo con progreso y nota cifrada (Sesiones 33-34) ───────────────
const CLAVE_SAL = 'atlas3d-sal'

/** La sal no es secreta; se guarda en localStorage. Es la misma cada vez. */
function obtenerOCrearSal(): Uint8Array {
  const guardada = localStorage.getItem(CLAVE_SAL)
  if (guardada) return Uint8Array.from(atob(guardada), (c) => c.charCodeAt(0))
  const sal = crypto.getRandomValues(new Uint8Array(16))
  localStorage.setItem(CLAVE_SAL, btoa(String.fromCharCode(...sal)))
  return sal
}

async function obtenerClave(): Promise<CryptoKey | null> {
  if (claveSesion) return claveSesion
  const contrasena = window.prompt(
    'Contraseña para cifrar/descifrar la nota de estudio (la misma cada vez — no se guarda en ningún lado):'
  )
  if (!contrasena) return null
  claveSesion = await derivarClaveDesdeContrasena(contrasena, obtenerOCrearSal())
  return claveSesion
}

async function marcarVisto(id: string): Promise<void> {
  if (!db) return
  await marcarModeloVisto(db, id)
  await recargarProgreso()
}

async function alternarFav(id: string): Promise<void> {
  if (!db) return
  await alternarFavorito(db, id)
  await recargarProgreso()
}

async function guardarNota(id: string, texto: string): Promise<boolean> {
  if (!db || !texto.trim()) return false
  const clave = await obtenerClave()
  if (!clave) return false
  await guardarNotaDeEstudio(db, clave, id, texto)
  await recargarProgreso()
  return true
}

async function verNota(id: string): Promise<void> {
  const registro = progresoActual.get(id)
  if (!registro?.notaCifrada || !registro.notaIv) return
  const clave = await obtenerClave()
  if (!clave) return
  try {
    const texto = await leerNotaDeEstudio(clave, registro)
    window.alert(`Nota de estudio de "${modeloPorId(id)?.nombre ?? id}":\n\n${texto}`)
  } catch {
    window.alert('No se pudo descifrar — la contraseña ingresada no es la correcta.')
  }
}

function renderCatalogo(): void {
  modelosGrid.innerHTML = CATALOGO.map((m) => {
    const p = progresoActual.get(m.id)
    const ultima = p?.ultimaVisita ? new Date(p.ultimaVisita).toLocaleString() : 'nunca'
    const disponible = descargados.has(m.id) ? ' · <span class="disponible">✓ disponible sin conexión</span>' : ''
    const favorito = p?.favorito ? '★ Favorito' : '☆ Marcar favorito'
    const destacada = MODELO_DESTACADO === m.id ? ' destacada' : ''
    return `<article class="modelo-card${destacada}" id="tarjeta-${m.id}" data-id="${m.id}">
      <h2>${m.nombre}</h2>
      <p class="resumen-card">${m.resumen}</p>
      <p class="meta">Última visita: ${ultima}${disponible}</p>
      <div class="acciones">
        <button type="button" class="btn-ver3d" data-id="${m.id}">🧊 Ver en 3D</button>
        <button type="button" class="btn-visitar" data-id="${m.id}">Marcar como visto</button>
        <button type="button" class="btn-favorito" data-id="${m.id}">${favorito}</button>
      </div>
      <div class="nota-zona">
        <input type="text" class="nota-input" placeholder="Nota de estudio..." />
        <button type="button" class="btn-guardar-nota" data-id="${m.id}">🔒 Guardar nota</button>
        <button type="button" class="btn-ver-nota" data-id="${m.id}" ${p?.notaCifrada ? '' : 'disabled'}>👁 Ver nota</button>
      </div>
    </article>`
  }).join('')

  modelosGrid.querySelectorAll<HTMLButtonElement>('.btn-ver3d').forEach((b) => {
    b.addEventListener('click', () => {
      elegirModelo(b.dataset.id!)
      visorEl.scrollIntoView({ block: 'center', behavior: 'smooth' })
    })
  })
  modelosGrid.querySelectorAll<HTMLButtonElement>('.btn-visitar').forEach((b) => {
    b.addEventListener('click', () => void marcarVisto(b.dataset.id!))
  })
  modelosGrid.querySelectorAll<HTMLButtonElement>('.btn-favorito').forEach((b) => {
    b.addEventListener('click', () => void alternarFav(b.dataset.id!))
  })
  modelosGrid.querySelectorAll<HTMLButtonElement>('.btn-guardar-nota').forEach((b) => {
    b.addEventListener('click', () => {
      const input = b.closest('.modelo-card')?.querySelector<HTMLInputElement>('.nota-input')
      if (!input) return
      const texto = input.value
      void (async () => {
        if (await guardarNota(b.dataset.id!, texto)) input.value = ''
      })()
    })
  })
  modelosGrid.querySelectorAll<HTMLButtonElement>('.btn-ver-nota').forEach((b) => {
    b.addEventListener('click', () => void verNota(b.dataset.id!))
  })
}

// ── Arranque ─────────────────────────────────────────────────────────────
async function iniciar(): Promise<void> {
  try {
    db = await abrirBaseDeDatos()
  } catch (error) {
    console.error('Error al abrir IndexedDB:', error)
  }
  await recargarProgreso()
  elegirModelo(CATALOGO[0]!.id)
  pintarAvisos()
  pintarInstalacion()
  void comprobarAR()
  if (!yaDesplazado && MODELO_DESTACADO) {
    yaDesplazado = true
    document.getElementById(`tarjeta-${MODELO_DESTACADO}`)?.scrollIntoView({ block: 'center' })
  }
}

void iniciar()
