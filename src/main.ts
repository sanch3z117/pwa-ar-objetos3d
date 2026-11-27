import './style.css'
import { registerSW } from 'virtual:pwa-register'
import {
  abrirBaseDeDatos,
  alternarFavorito,
  encolarDescargas,
  marcarModeloVisto,
  obtenerDescargas,
  obtenerFavoritos,
} from './datos/db.ts'
import { crearVisor, type EstadoAR } from './visor.ts'
import { CATALOGO, modeloPorId } from './modelos/index.ts'
import { ROLES } from './modelos/tipos.ts'
import {
  hayOrientacionReal,
  iniciarControlOrientacion,
  pedirPermisoOrientacion,
  type ControlOrientacion,
} from './sensores.ts'
import { describirErrorCamara, detenerCamaraDeFondo, iniciarCamaraDeFondo } from './camara.ts'
import { estadoAvisos, mostrarAviso, pedirPermisoAvisos } from './avisos.ts'
import {
  descargarPendientes,
  ETIQUETA_SYNC,
  leerFicha,
  MODELOS_IDS,
  type Ficha,
} from './descargas.ts'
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

// Las ocho tarjetas del catálogo, en el mismo orden del HTML. Solo Capas, MVC y
// Microservicios tienen modelo 3D implementado (Sesión 40).
const TARJETAS_IDS = [
  'capas',
  'mvc',
  'arbol-binario',
  'cliente-servidor',
  'cliente-cache-servidor',
  'microservicios',
  'pub-sub',
  'repositorio',
]

const BASE = import.meta.env.BASE_URL

registerSW({
  immediate: true,
  onRegisteredSW(swUrl, registration) {
    console.log('SW de Workbox registrado:', swUrl, registration)
  },
  onRegisterError(error) {
    console.error('Error al registrar el SW de Workbox:', error)
  },
})

document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
  <header class="site-header">
    <a class="brand" href="#inicio" aria-label="Atlas 3D, inicio">
      <img src="${BASE}iconos/atlas-192.png" alt="" width="42" height="42">
      <span>Atlas <strong>3D</strong></span>
    </a>
    <nav class="main-nav" aria-label="Navegación principal">
      <a class="active" href="#inicio">Inicio</a>
      <a href="#visor-3d">Visor 3D</a>
      <a href="#catalogo">Catálogo</a>
    </nav>
    <span class="status"><i></i> Exploración 3D</span>
  </header>

  <main id="inicio">
    <section class="hero-section" aria-labelledby="hero-title">
      <div class="hero-copy">
        <p class="eyebrow">MAPA DE SISTEMAS · EDICIÓN 01</p>
        <h1 id="hero-title">Arquitecturas que<br><em>dan forma</em> al software.</h1>
        <p class="hero-description">Un atlas visual para entender cómo se organizan, conectan y evolucionan los sistemas de software.</p>
        <div class="hero-actions">
          <a class="primary-button" href="#visor-3d">Explorar en 3D <span>↗</span></a>
          <span class="hero-note">03 modelos 3D<br>+ realidad aumentada</span>
        </div>
      </div>
      <div class="hero-visual" aria-label="Representación visual de una arquitectura conectada">
        <div class="orbit orbit-one"></div>
        <div class="orbit orbit-two"></div>
        <div class="cube cube-back"></div>
        <div class="cube cube-front"><span></span><span></span><span></span></div>
        <div class="node node-one"></div>
        <div class="node node-two"></div>
        <div class="node node-three"></div>
        <p class="visual-label label-top">ESTRUCTURA</p>
        <p class="visual-label label-bottom">CONEXIÓN · FLUJO · ESCALA</p>
      </div>
    </section>

    <section class="visor-section" id="visor-3d" aria-labelledby="visor-title">
      <div class="visor-heading">
        <div>
          <p class="eyebrow">VISOR 3D · MODELOS Y REALIDAD AUMENTADA</p>
          <h2 id="visor-title">Toca una pieza,<br><em>léela en 3D.</em></h2>
        </div>
        <p class="visor-intro">Elige un modelo, gira la escena con el dedo o el ratón, y toca una pieza para ver qué hace. En un teléfono compatible puedes apoyarlo sobre tu mesa con realidad aumentada.</p>
      </div>

      <div class="visor-marco">
        <div id="visor" class="visor" aria-label="Visor 3D de arquitecturas de software">
          <video id="fondo-camara" class="fondo-camara" playsinline muted hidden></video>
          <div id="xr-overlay" class="xr-overlay">
            <p id="xr-estado">Sesión de realidad aumentada activa</p>
            <p id="xr-pieza" class="xr-pieza"></p>
            <p id="xr-datos" class="xr-datos"></p>
            <div class="xr-botones">
              <button id="btn-pieza-ant" type="button" aria-label="Pieza anterior">◀</button>
              <button id="btn-pieza-sig" type="button" aria-label="Pieza siguiente">▶</button>
              <button id="btn-salir-ar" type="button">Salir de AR</button>
            </div>
          </div>
        </div>

        <div class="modelo-panel">
          <div class="modelo-tabs" id="tabs-modelo" role="tablist" aria-label="Modelos de arquitectura"></div>
          <p id="resumen-modelo" class="modelo-resumen"></p>
          <div class="leyenda" id="leyenda"></div>
          <div class="chips" id="chips-piezas"></div>
          <div class="detalle" id="detalle" aria-live="polite"></div>
        </div>

        <div class="visor-controles">
          <button id="btn-orientacion" type="button">📱 Rotar con el teléfono</button>
          <button id="btn-calibrar" type="button" disabled>🎯 Calibrar</button>
          <button id="btn-camara" type="button">📷 Cámara de fondo</button>
          <button id="btn-ar" type="button">🕶 Ver en AR</button>
          <button id="btn-avisos" type="button">🔔 Activar avisos</button>
        </div>
        <p id="lectura-orientacion" class="visor-lectura" aria-live="polite"></p>
        <p id="estado-ar" class="visor-lectura" aria-live="polite"></p>
        <p id="estado-avisos" class="visor-lectura" aria-live="polite"></p>
        <p id="aviso-visor" class="visor-aviso" aria-live="polite"></p>

        <details class="diag-ar">
          <summary>Diagnóstico de realidad aumentada</summary>
          <pre id="diag-ar"></pre>
          <button id="btn-recomprobar" type="button">Comprobar de nuevo</button>
        </details>

        <div class="descargas">
          <button id="btn-descargar" type="button">⬇ Descargar fichas</button>
          <span id="estado-descarga" role="status">Fichas sin descargar.</span>
        </div>
      </div>
    </section>

    <section class="catalog-section" id="catalogo" aria-labelledby="catalog-title">
      <div class="section-heading">
        <div>
          <p class="eyebrow">EL CATÁLOGO</p>
          <h2 id="catalog-title">Ocho formas de<br><em>pensar un sistema.</em></h2>
        </div>
        <p class="section-intro">Cada arquitectura responde a una manera distinta de separar responsabilidades, coordinar componentes y hacer crecer una idea.</p>
      </div>
      <div class="pattern-grid">
        <article class="pattern-card featured"><span class="card-number">01</span><h3>Arquitectura<br>en Capas</h3><p>Orden vertical · Dependencias claras</p><span class="card-arrow">↗</span></article>
        <article class="pattern-card"><span class="card-number">02</span><h3>MVC</h3><p>Modelo · Vista · Controlador</p><span class="card-arrow">↗</span></article>
        <article class="pattern-card"><span class="card-number">03</span><h3>Árbol<br>Binario</h3><p>Jerarquía · Búsqueda · Recursión</p><span class="card-arrow">↗</span></article>
        <article class="pattern-card"><span class="card-number">04</span><h3>Cliente-<br>Servidor</h3><p>Solicitud · Respuesta · Red</p><span class="card-arrow">↗</span></article>
        <article class="pattern-card"><span class="card-number">05</span><h3>Cliente-<br>Caché-Servidor</h3><p>Velocidad · Memoria · Disponibilidad</p><span class="card-arrow">↗</span></article>
        <article class="pattern-card"><span class="card-number">06</span><h3>Micro-<br>servicios</h3><p>Autonomía · Escala · Resiliencia</p><span class="card-arrow">↗</span></article>
        <article class="pattern-card"><span class="card-number">07</span><h3>Publicador-<br>Suscriptor</h3><p>Eventos · Mensajes · Desacople</p><span class="card-arrow">↗</span></article>
        <article class="pattern-card"><span class="card-number">08</span><h3>Repositorio</h3><p>Datos · Acceso · Persistencia</p><span class="card-arrow">↗</span></article>
      </div>
    </section>

    <section class="instalar-zona" aria-labelledby="titulo-instalar">
      <h2 id="titulo-instalar">Instalar la app</h2>
      <div class="instalar-barra">
        <button id="btn-instalar" type="button" hidden>⬇ Instalar Atlas 3D</button>
        <span id="estado-instalacion" role="status"></span>
      </div>
    </section>

    <section class="atlas-footer" id="sobre-atlas">
      <span>ATLAS 3D / ARQUITECTURA DE SOFTWARE</span>
      <span>VISOR 3D · RA · FUNCIONA SIN CONEXIÓN</span>
    </section>
  </main>

  <div id="banda-conexion" class="banda-conexion" role="status" hidden></div>
`

// ── Elementos ──────────────────────────────────────────────────────────────
const visorEl = document.querySelector<HTMLElement>('#visor')!
const overlayAR = document.querySelector<HTMLElement>('#xr-overlay')!
const xrEstado = document.querySelector<HTMLParagraphElement>('#xr-estado')!
const xrPieza = document.querySelector<HTMLParagraphElement>('#xr-pieza')!
const xrDatos = document.querySelector<HTMLParagraphElement>('#xr-datos')!
const btnPiezaAnt = document.querySelector<HTMLButtonElement>('#btn-pieza-ant')!
const btnPiezaSig = document.querySelector<HTMLButtonElement>('#btn-pieza-sig')!
const btnSalirAR = document.querySelector<HTMLButtonElement>('#btn-salir-ar')!
const tabsModelo = document.querySelector<HTMLDivElement>('#tabs-modelo')!
const resumenModelo = document.querySelector<HTMLParagraphElement>('#resumen-modelo')!
const leyendaEl = document.querySelector<HTMLDivElement>('#leyenda')!
const chipsPiezas = document.querySelector<HTMLDivElement>('#chips-piezas')!
const detalleEl = document.querySelector<HTMLDivElement>('#detalle')!
const btnOrientacion = document.querySelector<HTMLButtonElement>('#btn-orientacion')!
const btnCalibrar = document.querySelector<HTMLButtonElement>('#btn-calibrar')!
const btnCamara = document.querySelector<HTMLButtonElement>('#btn-camara')!
const btnAR = document.querySelector<HTMLButtonElement>('#btn-ar')!
const btnAvisos = document.querySelector<HTMLButtonElement>('#btn-avisos')!
const lecturaOrientacion = document.querySelector<HTMLParagraphElement>('#lectura-orientacion')!
const estadoAREl = document.querySelector<HTMLParagraphElement>('#estado-ar')!
const estadoAvisosEl = document.querySelector<HTMLParagraphElement>('#estado-avisos')!
const avisoVisor = document.querySelector<HTMLParagraphElement>('#aviso-visor')!
const detallesAR = document.querySelector<HTMLDetailsElement>('.diag-ar')!
const diagAR = document.querySelector<HTMLPreElement>('#diag-ar')!
const btnRecomprobar = document.querySelector<HTMLButtonElement>('#btn-recomprobar')!
const btnDescargar = document.querySelector<HTMLButtonElement>('#btn-descargar')!
const estadoDescarga = document.querySelector<HTMLSpanElement>('#estado-descarga')!
const btnInstalar = document.querySelector<HTMLButtonElement>('#btn-instalar')!
const estadoInstalacionEl = document.querySelector<HTMLSpanElement>('#estado-instalacion')!
const bandaConexion = document.querySelector<HTMLDivElement>('#banda-conexion')!
const videoFondo = document.querySelector<HTMLVideoElement>('#fondo-camara')!

// ── Estado ────────────────────────────────────────────────────────────────
let db: IDBDatabase | null = null
let modeloActualId: string | null = null
let piezaActual: string | null = null
let fichaActual: Ficha | null = null
let sesionAR: XRSession | null = null
let controlOrientacion: ControlOrientacion | null = null
let streamFondo: MediaStream | null = null

const GRADOS_A_RAD = Math.PI / 180
const avisarVisor = (mensaje: string) => {
  avisoVisor.textContent = mensaje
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
  if (!def) {
    avisarVisor('Ese modelo todavía no está en el visor: las guías construyen Capas, MVC y Microservicios.')
    return
  }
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

  resumenModelo.textContent = def.resumen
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
  // La ficha ampliada llega de la caché (sin conexión) o de la red; si no hay, se usa el resumen del código.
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
    const activo = b.dataset.id === id
    b.setAttribute('aria-pressed', String(activo))
    b.classList.toggle('activo', activo)
  })
  pintarDetalle()
  pintarPiezaAR()
}

function pintarDetalle(): void {
  const def = modeloActualId ? modeloPorId(modeloActualId) : undefined
  if (!def) {
    detalleEl.innerHTML =
      '<p>Toca una pieza del modelo, o elígela en la lista, para ver qué hace.</p>'
    return
  }
  if (!piezaActual) {
    detalleEl.innerHTML = `<p class="detalle-modelo"><strong>${def.nombre}</strong> — ${def.resumen}</p><p>Toca una pieza del modelo, o elígela en la lista, para ver qué hace. Toca la misma pieza otra vez para soltarla.</p>`
    return
  }
  const pieza = def.piezas.find((p) => p.id === piezaActual)
  if (!pieza) return
  const fichaPieza = fichaActual?.piezas[pieza.id]
  const responsabilidad = fichaPieza?.responsabilidad ?? pieza.resumen
  const habla = fichaPieza?.hablaCon?.length
    ? `<p><strong>Habla con:</strong> ${fichaPieza.hablaCon.join(', ')}.</p>`
    : ''
  const aviso = fichaActual
    ? ''
    : '<p class="detalle-aviso">Detalle ampliado no disponible: descarga las fichas (abajo) para leerlo sin conexión.</p>'
  detalleEl.innerHTML = `<h3>${pieza.nombre} <span class="detalle-rol">${ROLES[pieza.rol].nombre}</span></h3><p>${pieza.resumen}</p><p class="detalle-resp"><strong>Responsabilidad.</strong> ${responsabilidad}</p>${habla}${aviso}`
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
  const fichaPieza = fichaActual?.piezas[piezaActual]
  xrPieza.textContent = pieza ? `${pieza.nombre}: ${fichaPieza?.responsabilidad ?? pieza.resumen}` : ''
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
  lecturaOrientacion.textContent = ''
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
    lecturaOrientacion.textContent = `Rotación X ${Math.round(x / GRADOS_A_RAD)}° · Y ${Math.round(y / GRADOS_A_RAD)}°`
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

// ── Avisos (Sesión 37) ────────────────────────────────────────────────────
function pintarAvisos(): void {
  const estado = estadoAvisos()
  btnAvisos.textContent = estado === 'granted' ? '🔔 Avisos: ACTIVOS' : '🔔 Activar avisos'
  estadoAvisosEl.textContent =
    estado === 'granted'
      ? 'Avisos activos.'
      : estado === 'denied'
        ? 'Avisos bloqueados; la app sigue funcionando igual.'
        : 'Avisos sin activar.'
}

btnAvisos.addEventListener('click', async () => {
  const permiso = await pedirPermisoAvisos()
  if (permiso === 'granted') {
    await mostrarAviso('Avisos activados', 'Así se verán las notificaciones del Atlas.')
  } else {
    avisarVisor('No se activaron los avisos. La app sigue funcionando igual.')
  }
  pintarAvisos()
})

// ── Descargas de fichas con Background Sync (Sesión 37) ──────────────────
function pintarProgreso(hechos: number, total: number): void {
  estadoDescarga.textContent = `Descargando fichas: ${hechos} de ${total}…`
}

async function refrescarDescargados(): Promise<void> {
  if (!db) return
  const descargas = await obtenerDescargas(db)
  const listas = descargas.filter((d) => d.estado === 'listo').length
  if (descargas.length === 0) {
    estadoDescarga.textContent = 'Fichas sin descargar.'
  } else if (listas === descargas.length) {
    estadoDescarga.textContent = `✓ ${listas} de ${descargas.length} fichas guardadas: ya puedes consultarlas sin conexión.`
  } else {
    estadoDescarga.textContent = `${listas} de ${descargas.length} fichas guardadas.`
  }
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
      await refrescarDescargados()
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
  if (datos?.tipo === 'descarga-completa') {
    void refrescarDescargados()
  }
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
    await pedirInstalacion() // el resultado lo pinta pintarInstalacion() vía iniciarInstalacion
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
    bandaConexion.hidden = false
    bandaConexion.textContent = 'Sin conexión: los modelos y las fichas descargadas siguen disponibles.'
  } else if (estuvoSinConexion) {
    estuvoSinConexion = false
    bandaConexion.hidden = false
    bandaConexion.textContent = 'Volvió la conexión.'
    temporizadorConexion = window.setTimeout(() => {
      bandaConexion.hidden = true
    }, 3000)
  } else {
    bandaConexion.hidden = true
  }
})

// ── Progreso del usuario (Sesión 33) + catálogo clicable ─────────────────
async function conectarProgreso(base: IDBDatabase): Promise<void> {
  const favoritos = new Set((await obtenerFavoritos(base)).map((registro) => registro.modeloId))
  const tarjetas = document.querySelectorAll<HTMLElement>('.pattern-card')

  tarjetas.forEach((tarjeta, indice) => {
    const modeloId = TARJETAS_IDS[indice]
    if (!modeloId) return

    const estrella = document.createElement('button')
    estrella.type = 'button'
    estrella.className = 'card-fav' + (favoritos.has(modeloId) ? ' activo' : '')
    estrella.title = 'Marcar como favorito'
    estrella.textContent = '★'
    estrella.addEventListener('click', async (evento) => {
      evento.stopPropagation()
      const esFavorito = await alternarFavorito(base, modeloId)
      estrella.classList.toggle('activo', esFavorito)
    })
    tarjeta.append(estrella)

    tarjeta.addEventListener('click', () => {
      marcarModeloVisto(base, modeloId).catch((error) => console.error('Error al guardar el progreso:', error))
      if (modeloPorId(modeloId)) {
        elegirModelo(modeloId)
        document.querySelector('#visor-3d')?.scrollIntoView({ behavior: 'smooth' })
      } else {
        avisarVisor('Ese modelo todavía no está en el visor: las guías construyen Capas, MVC y Microservicios.')
      }
    })
  })
}

// ── Arranque ─────────────────────────────────────────────────────────────
async function iniciar(): Promise<void> {
  try {
    db = await abrirBaseDeDatos()
  } catch (error) {
    console.error('Error al abrir IndexedDB:', error)
  }
  await refrescarDescargados()
  if (db) await conectarProgreso(db)
  elegirModelo(CATALOGO[0]!.id)
  pintarAvisos()
  pintarInstalacion()
}

void iniciar()
