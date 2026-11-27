// visor.ts — Visor 3D del Atlas.
// Sesión 35: primer visor Three.js + sensores.
// Sesión 36: cámara de fondo (renderer con alpha).
// Sesiones 38-39: realidad aumentada (hit-test, anclas, gestos).
// Sesión 40: modelos de arquitectura como datos + selección de piezas.
// Sesión 42: dibujo bajo demanda (una escena quieta no se redibuja).

import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { construirModelo, type ModeloConstruido } from './modelos/constructor.ts'
import type { DefinicionModelo } from './modelos/tipos.ts'
import { crearGestos, type Gestos } from './gestos.ts'
import { capacidadesDe, type CapacidadesAR } from './xr.ts'
import { anotar, PASO_FINAL } from './rastro.ts'

// WebXR amplía algunos objetos con funciones que @types/webxr no siempre declara.
interface FuenteHitTest {
  cancel(): void
}
interface ResultadoHitTest {
  getPose(space: XRReferenceSpace): XRPose | null
}
interface AnclaXR {
  anchorSpace: XRSpace
  delete(): void
}
type FrameAR = XRFrame & {
  getHitTestResults?(fuente: FuenteHitTest): ResultadoHitTest[]
  createAnchor?(pose: XRRigidTransform, space: XRReferenceSpace): Promise<AnclaXR>
  trackedAnchors?: Set<AnclaXR>
}
type SesionAR = XRSession & {
  requestHitTestSource?(opciones?: Record<string, unknown>): Promise<FuenteHitTest>
  domOverlayState?: unknown
}

export type FaseAR = 'buscando' | 'listo' | 'colocado'

export interface EstadoAR extends CapacidadesAR {
  fase: FaseAR
  anclado: boolean
  escala: number
  giroGrados: number
  posicion: { x: number; y: number; z: number }
  consultas: number
  resultados: number
  impactos: number
  sinSuperficie: boolean
}

export interface OpcionesAR {
  overlay: HTMLElement
  alCambiar: (estado: EstadoAR) => void
  alTerminar: () => void
}

export interface Visor {
  mostrarModelo(def: DefinicionModelo): void
  seleccionar(id: string | null): void
  alSeleccionar(cb: (id: string | null) => void): void
  controlPorSensores(activo: boolean): void
  rotarHacia(rotX: number, rotY: number): void
  fondoTransparente(activo: boolean): void
  entrarEnAR(sesion: XRSession): Promise<void>
  destruir(): void
}

const COLOR_FONDO = new THREE.Color(0x0b1220)
const GRADOS_A_RAD = Math.PI / 180
const RAD_A_GRADOS = 180 / Math.PI
const ESCALA_INICIAL = 0.25
const ESCALA_MIN = 0.1
const ESCALA_MAX = 1
const ESCALA_VISTA = 1
const MITAD = 0.8
const DISTANCIA_VISTA = 4.4
const CADA_CUANTOS_FOTOGRAMAS = 2
const MS_HASTA_PLAN_B = 6000
const CONSULTAS_SIN_IMPACTO = 8

export function crearVisor(contenedor: HTMLElement, opcionesAR: OpcionesAR): Visor {
  const escena = new THREE.Scene()
  escena.background = COLOR_FONDO

  const anchoInicial = contenedor.clientWidth || 640
  const altoInicial = contenedor.clientHeight || 420

  const camara = new THREE.PerspectiveCamera(50, anchoInicial / altoInicial, 0.1, 100)
  camara.position.set(2.4, 1.8, 4.2)
  camara.lookAt(0, 0, 0)

  // alpha se decide AL CREAR el renderer: después no se puede cambiar.
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setSize(anchoInicial, altoInicial)
  renderer.setClearColor(0x000000, 0)
  contenedor.append(renderer.domElement)

  escena.add(new THREE.AmbientLight(0xffffff, 1.5))
  const luzPrincipal = new THREE.DirectionalLight(0xffffff, 2.2)
  luzPrincipal.position.set(3, 4, 5)
  escena.add(luzPrincipal)
  const luzAcento = new THREE.PointLight(0x70d6c5, 9, 12)
  luzAcento.position.set(-3, -2, 3)
  escena.add(luzAcento)

  // Dos niveles: `raiz` sigue a la superficie o al ancla (lo manda el sistema);
  // `grupo` es el objeto con lo que decide el usuario (mover, girar, escalar).
  const raiz = new THREE.Group()
  const grupo = new THREE.Group()
  raiz.add(grupo)
  escena.add(raiz)

  const controles = new OrbitControls(camara, renderer.domElement)
  controles.enableDamping = true
  controles.dampingFactor = 0.08
  controles.enablePan = false
  controles.minDistance = 2.2
  controles.maxDistance = 8

  let modelo: ModeloConstruido | null = null
  let centroY = 0
  let piezaElegida: string | null = null
  let avisarToque: ((id: string | null) => void) | null = null
  let sesionAR: XRSession | null = null
  let porSensores = false
  let objetivoX = 0
  let objetivoY = 0
  let sucio = true
  let animacion = 0
  let gestos: Gestos | null = null

  function ajustarTamano(): void {
    const ancho = contenedor.clientWidth || 640
    const alto = contenedor.clientHeight || 420
    camara.aspect = ancho / alto
    camara.updateProjectionMatrix()
    renderer.setSize(ancho, alto)
    sucio = true
  }
  ajustarTamano()
  window.addEventListener('resize', ajustarTamano)
  const observador = new ResizeObserver(ajustarTamano)
  observador.observe(contenedor)

  // Dibujo bajo demanda (Sesión 42): solo se pinta si algo cambió o la cámara se mueve.
  function bucle(): void {
    animacion = requestAnimationFrame(bucle)
    if (porSensores) {
      grupo.rotation.x += (objetivoX - grupo.rotation.x) * 0.15
      grupo.rotation.y += (objetivoY - grupo.rotation.y) * 0.15
      sucio = true
    }
    const camaraSeMovio = controles.update()
    if (sucio || camaraSeMovio) {
      sucio = false
      renderer.render(escena, camara)
    }
  }
  bucle()

  // ── Sesión 40: elegir una pieza tocándola (solo fuera de AR) ──
  const rayoToque = new THREE.Raycaster()
  let inicioToque: { x: number; y: number; t: number } | null = null
  const lienzo = renderer.domElement

  const alPulsar = (ev: PointerEvent) => {
    inicioToque = { x: ev.clientX, y: ev.clientY, t: performance.now() }
  }
  const alSoltar = (ev: PointerEvent) => {
    const ini = inicioToque
    inicioToque = null
    if (!ini || sesionAR || !modelo) return
    // Un arrastre (girar la vista) no es un toque: menos de 8 px y menos de 600 ms.
    if (Math.hypot(ev.clientX - ini.x, ev.clientY - ini.y) > 8 || performance.now() - ini.t > 600) return
    const caja = lienzo.getBoundingClientRect()
    rayoToque.setFromCamera(
      new THREE.Vector2(
        ((ev.clientX - caja.left) / caja.width) * 2 - 1,
        -((ev.clientY - caja.top) / caja.height) * 2 + 1
      ),
      camara
    )
    const impactos = rayoToque.intersectObjects([...modelo.piezas.values()], false)
    const id = (impactos[0]?.object.userData.piezaId as string | undefined) ?? null
    seleccionar(id === piezaElegida ? null : id) // volver a tocar la misma pieza la suelta
    avisarToque?.(piezaElegida)
  }
  lienzo.addEventListener('pointerdown', alPulsar)
  lienzo.addEventListener('pointerup', alSoltar)

  function seleccionar(id: string | null): void {
    piezaElegida = id
    modelo?.resaltar(id)
    sucio = true
  }

  function mostrarModelo(def: DefinicionModelo): void {
    if (modelo) {
      grupo.remove(modelo.raiz)
      modelo.destruir()
    }
    modelo = construirModelo(def)
    grupo.add(modelo.raiz)
    centroY = modelo.centroY
    piezaElegida = null
    modelo.resaltar(null)
    if (!sesionAR) {
      modelo.raiz.position.y = -centroY // en la vista normal gira alrededor de su centro
      grupo.position.set(0, 0, 0)
      grupo.rotation.set(0, 0, 0)
      grupo.scale.setScalar(ESCALA_VISTA)
      const elev = ((def.elevacion ?? 30) * Math.PI) / 180
      const dist = DISTANCIA_VISTA * (def.distancia ?? 1)
      camara.position.set(0, dist * Math.sin(elev), dist * Math.cos(elev))
      controles.target.set(0, 0, 0)
      controles.update()
    }
    sucio = true
  }

  function controlPorSensores(activo: boolean): void {
    porSensores = activo
    controles.enabled = !activo && !sesionAR
    if (!activo) {
      objetivoX = 0
      objetivoY = 0
      grupo.rotation.x = 0
      grupo.rotation.y = 0
    }
    sucio = true
  }

  // ── Realidad aumentada (Sesiones 38-39) ──
  let caps: CapacidadesAR = { overlay: false, hitTest: false, anclas: false }
  let fase: FaseAR = 'colocado'
  let ancla: AnclaXR | null = null
  let escala = ESCALA_INICIAL
  let consultas = 0
  let resultados = 0
  let impactosVistos = 0
  let sinSuperficie = false
  let ultimaPose = performance.now()
  let ultimoImpacto: XRRigidTransform | null = null
  let fuente: FuenteHitTest | null = null
  let reticula: THREE.Mesh | null = null
  let cuadro = 0
  let sinImpacto = 0
  let turno = 0

  function estado(): EstadoAR {
    raiz.updateMatrixWorld(true)
    const p = grupo.getWorldPosition(new THREE.Vector3())
    return {
      ...caps,
      fase,
      anclado: ancla !== null,
      escala,
      giroGrados: (((grupo.rotation.y * RAD_A_GRADOS) % 360) + 360) % 360,
      posicion: { x: p.x, y: p.y, z: p.z },
      consultas,
      resultados,
      impactos: impactosVistos,
      sinSuperficie,
    }
  }
  function avisar(): void {
    opcionesAR.alCambiar(estado())
  }

  const rayo = new THREE.Raycaster()
  const plano = new THREE.Plane()
  const desfase = new THREE.Vector2()
  const tmp = new THREE.Vector3()

  function mover(clientX: number, clientY: number, primero: boolean): void {
    if (fase !== 'colocado') return
    rayo.setFromCamera(
      new THREE.Vector2((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1),
      camara
    )
    raiz.updateMatrixWorld(true)
    const normal = new THREE.Vector3(0, 1, 0).transformDirection(raiz.matrixWorld)
    plano.setFromNormalAndCoplanarPoint(normal, tmp.setFromMatrixPosition(raiz.matrixWorld))
    const punto = rayo.ray.intersectPlane(plano, new THREE.Vector3())
    if (!punto) return // el rayo no baja hasta el plano (miras al cielo)
    const local = raiz.worldToLocal(punto)
    if (primero) desfase.set(grupo.position.x - local.x, grupo.position.z - local.z)
    grupo.position.x = local.x + desfase.x
    grupo.position.z = local.z + desfase.y
    avisar()
  }

  async function colocar(frame: XRFrame): Promise<void> {
    const referencia = renderer.xr.getReferenceSpace()
    if (!referencia) return
    const mio = ++turno
    let impacto: XRRigidTransform | null = null
    const hayImpacto = fuente !== null && reticula !== null && reticula.visible && ultimoImpacto !== null

    if (fuente && !hayImpacto && !sinSuperficie) return // no hay superficie: no se coloca en el aire
    if (hayImpacto) {
      impacto = ultimoImpacto
      raiz.matrix.copy(reticula!.matrix)
    } else {
      // Plan B: delante de la mirada actual, a 1,5 m.
      const posicion = new THREE.Vector3().setFromMatrixPosition(camara.matrixWorld)
      const delante = camara.getWorldDirection(new THREE.Vector3()).setY(0).normalize()
      posicion.addScaledVector(delante, 1.5)
      posicion.y -= 0.5
      raiz.matrix.makeTranslation(posicion.x, posicion.y, posicion.z)
    }
    raiz.matrixWorldNeedsUpdate = true
    grupo.position.set(0, MITAD * escala, 0)
    raiz.visible = true
    fase = 'colocado'
    ancla?.delete()
    ancla = null
    avisar()

    if (impacto && caps.anclas) {
      try {
        const nueva = await (frame as FrameAR).createAnchor!(impacto, referencia)
        if (mio !== turno || !sesionAR) nueva.delete()
        else ancla = nueva
      } catch {
        ancla = null // el navegador rechazó anclar: queda fijo en el espacio «local»
      }
      avisar()
    }
  }

  async function entrarEnAR(sesion: XRSession): Promise<void> {
    cancelAnimationFrame(animacion) // en AR manda el reloj de la sesión XR
    renderer.xr.enabled = true
    renderer.xr.setReferenceSpaceType('local')
    await renderer.xr.setSession(sesion)
    sesionAR = sesion
    caps = capacidadesDe(sesion)

    fase = caps.hitTest ? 'buscando' : 'colocado'
    ancla = null
    escala = ESCALA_INICIAL
    consultas = 0
    resultados = 0
    impactosVistos = 0
    sinSuperficie = false
    ultimaPose = performance.now()
    ultimoImpacto = null
    sinImpacto = 0
    cuadro = 0
    turno = 0

    const fondoPrevio = escena.background
    escena.background = null // la cámara real es el fondo
    controles.enabled = false
    raiz.matrixAutoUpdate = false
    grupo.position.set(0, MITAD * escala, 0)
    grupo.scale.setScalar(escala)
    grupo.rotation.set(0, 0, 0)
    if (modelo) modelo.raiz.position.y = 0 // en AR, apoyado por su base

    if (caps.hitTest) {
      raiz.visible = false // hasta colocar solo se ve la retícula
    } else {
      raiz.visible = true
      raiz.matrix.makeTranslation(0, -0.5, -1.5)
      raiz.matrixWorldNeedsUpdate = true
    }

    const reticulaMalla = new THREE.Mesh(
      new THREE.RingGeometry(0.1, 0.13, 40).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x4ade80 })
    )
    reticulaMalla.matrixAutoUpdate = false
    reticulaMalla.visible = false
    escena.add(reticulaMalla)
    reticula = reticulaMalla

    fuente = null
    if (caps.hitTest) {
      try {
        const sesionExt = sesion as SesionAR
        const espacioViewer = await sesion.requestReferenceSpace('viewer')
        try {
          fuente =
            (await sesionExt.requestHitTestSource?.({ space: espacioViewer, entityTypes: ['plane', 'point'] })) ?? null
        } catch {
          fuente = (await sesionExt.requestHitTestSource?.({ space: espacioViewer })) ?? null
        }
      } catch {
        fuente = null
      }
      if (!fuente) {
        caps.hitTest = false // lo concedió pero no funciona: plan B
        fase = 'colocado'
        raiz.visible = true
        raiz.matrix.makeTranslation(0, -0.5, -1.5)
        raiz.matrixWorldNeedsUpdate = true
      }
    }

    gestos = crearGestos(opcionesAR.overlay, {
      alMover: mover,
      alGirar(rad) {
        if (fase !== 'colocado') return
        grupo.rotation.y += rad
        avisar()
      },
      alEscalar(factor) {
        if (fase !== 'colocado') return
        escala = Math.min(ESCALA_MAX, Math.max(ESCALA_MIN, escala * factor))
        grupo.scale.setScalar(escala)
        grupo.position.y = MITAD * escala // la base sigue apoyada
        avisar()
      },
    })

    const alSelect = (ev: Event) => {
      if (gestos?.huboGesto()) return // un arrastre no cuenta como «tocar para colocar»
      void colocar((ev as XRInputSourceEvent).frame)
    }
    sesion.addEventListener('select', alSelect)

    anotar('activa')
    renderer.setAnimationLoop((_tiempo, frame) => {
      const referencia = renderer.xr.getReferenceSpace()
      if (frame && referencia) {
        const frameExt = frame as FrameAR
        if (fuente && cuadro++ % CADA_CUANTOS_FOTOGRAMAS === 0) {
          const impactos = frameExt.getHitTestResults?.(fuente) ?? []
          const pose = impactos.length ? impactos[0]!.getPose(referencia) : null
          consultas++
          if (impactos.length) resultados++
          if (pose) impactosVistos++
          if (consultas % 30 === 0) avisar()

          if (pose) {
            sinImpacto = 0
            sinSuperficie = false
            ultimaPose = performance.now()
            if (reticula) {
              reticula.visible = true
              reticula.matrix.fromArray(Array.from(pose.transform.matrix))
              reticula.matrixWorldNeedsUpdate = true
            }
            ultimoImpacto = pose.transform
            if (fase === 'buscando') {
              fase = 'listo'
              avisar()
            }
          } else if (++sinImpacto >= CONSULTAS_SIN_IMPACTO) {
            reticula && (reticula.visible = false)
            ultimoImpacto = null
            if (fase === 'listo') {
              fase = 'buscando'
              avisar()
            }
          }
          if (!pose && fase === 'buscando' && !sinSuperficie && performance.now() - ultimaPose > MS_HASTA_PLAN_B) {
            sinSuperficie = true // el texto de ayuda cambia y el toque ya coloca
            avisar()
          }
        }

        // Con ancla, la posición de `raiz` la corrige el sistema fotograma a fotograma.
        if (ancla && frameExt.trackedAnchors?.has(ancla)) {
          const poseAncla = frame.getPose(ancla.anchorSpace, referencia)
          if (poseAncla) {
            raiz.matrix.fromArray(Array.from(poseAncla.transform.matrix))
            raiz.matrixWorldNeedsUpdate = true
          }
        }
      }
      renderer.render(escena, camara)
    })

    sesion.addEventListener(
      'end',
      () => {
        // Cada paso se anota ANTES de hacerlo: si la pestaña muere, el último nombre dice dónde.
        anotar('fin-1-bucle')
        renderer.setAnimationLoop(null)
        renderer.xr.enabled = false
        sesionAR = null
        gestos?.destruir()
        gestos = null
        anotar('fin-2-fuente')
        try {
          fuente?.cancel()
        } catch {
          /* la sesión ya terminó */
        }
        fuente = null
        anotar('fin-3-ancla')
        try {
          ancla?.delete()
        } catch {
          /* idem */
        }
        ancla = null
        anotar('fin-4-escena')
        if (reticula) {
          escena.remove(reticula)
          reticula.geometry.dispose()
          ;(reticula.material as THREE.Material).dispose()
          reticula = null
        }
        escena.background = fondoPrevio
        controles.enabled = !porSensores
        raiz.matrixAutoUpdate = true
        raiz.matrix.identity()
        raiz.matrixWorldNeedsUpdate = true
        raiz.visible = true
        grupo.position.set(0, 0, 0)
        grupo.scale.setScalar(ESCALA_VISTA)
        grupo.rotation.set(0, 0, 0)
        if (modelo) modelo.raiz.position.y = -centroY
        avisar()
        opcionesAR.alTerminar()
        anotar('fin-5-espera')
        // El primer fotograma normal NO se dibuja en el mismo instante en que el
        // navegador desmonta la cámara y el visor XR: se espera un momento.
        window.setTimeout(() => {
          anotar('fin-6-tamano')
          ajustarTamano()
          anotar('fin-7-bucle')
          bucle()
          anotar(PASO_FINAL)
        }, 250)
      },
      { once: true }
    )
  }

  return {
    mostrarModelo,
    seleccionar,
    alSeleccionar(cb) {
      avisarToque = cb
    },
    controlPorSensores,
    rotarHacia(rotX, rotY) {
      objetivoX = rotX
      objetivoY = rotY
      sucio = true
    },
    fondoTransparente(activo) {
      escena.background = activo ? null : COLOR_FONDO
      sucio = true
    },
    entrarEnAR,
    destruir() {
      cancelAnimationFrame(animacion)
      renderer.setAnimationLoop(null)
      observador.disconnect()
      window.removeEventListener('resize', ajustarTamano)
      lienzo.removeEventListener('pointerdown', alPulsar)
      lienzo.removeEventListener('pointerup', alSoltar)
      gestos?.destruir()
      controles.dispose()
      renderer.dispose()
      contenedor.innerHTML = ''
    },
  }
}

// GRADOS_A_RAD se mantiene exportado por si otro módulo lo necesita al calibrar.
export { GRADOS_A_RAD }
