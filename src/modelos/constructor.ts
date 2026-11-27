import * as THREE from 'three'
import type { DefinicionModelo, Enlace, Pieza } from './tipos.ts'
import { COLORES_ENLACE, ROLES } from './tipos.ts'

export interface ModeloConstruido {
  /** Raíz ya normalizada: se cuelga de `grupo` en el visor. */
  raiz: THREE.Group
  /** Altura del centro del modelo ya normalizado (su base está en -0,8). */
  centroY: number
  /** Mallas de las piezas por id (con `userData.piezaId`): lo que se puede tocar. */
  piezas: Map<string, THREE.Mesh>
  /** Resalta una pieza y atenúa el resto; null quita el resalte. */
  resaltar(id: string | null): void
  destruir(): void
}

const TAM_NORMALIZADO = 1.6

interface Medidas {
  tamano: THREE.Vector3
  centro: THREE.Vector3
  minY: number
  lado: number
}

/** Medidas analíticas del modelo (sin depender de la escena): sirven para escalar rótulos. */
function medir(def: DefinicionModelo): Medidas {
  const minimo = new THREE.Vector3(Infinity, Infinity, Infinity)
  const maximo = new THREE.Vector3(-Infinity, -Infinity, -Infinity)

  for (const p of def.piezas) {
    const [x, y, z] = p.pos
    const [w, h, d] = p.tam
    minimo.set(Math.min(minimo.x, x - w / 2), Math.min(minimo.y, y - h / 2), Math.min(minimo.z, z - d / 2))
    maximo.set(Math.max(maximo.x, x + w / 2), Math.max(maximo.y, y + h / 2), Math.max(maximo.z, z + d / 2))
  }

  const tamano = maximo.clone().sub(minimo)
  const centro = minimo.clone().add(maximo).multiplyScalar(0.5)
  const lado = Math.max(tamano.x, tamano.y, tamano.z) || 1
  return { tamano, centro, minY: minimo.y, lado }
}

/** Punto del borde de una pieza en la dirección `dir`, partiendo de su centro. */
function puntoDeBorde(p: Pieza, centro: THREE.Vector3, dir: THREE.Vector3): THREE.Vector3 {
  const [w, h] = p.tam
  let t: number

  if (p.forma === 'esfera') {
    t = w / 2
  } else if (p.forma === 'cilindro') {
    const radial = Math.hypot(dir.x, dir.z)
    const tRadial = radial > 1e-6 ? w / 2 / radial : Infinity
    const tAxial = Math.abs(dir.y) > 1e-6 ? h / 2 / Math.abs(dir.y) : Infinity
    t = Math.min(tRadial, tAxial)
  } else {
    const [w2, h2, d2] = p.tam
    const k = Math.max(Math.abs(dir.x) / w2, Math.abs(dir.y) / h2, Math.abs(dir.z) / d2)
    t = 0.5 / k
  }

  return centro.clone().addScaledVector(dir, t)
}

/** Rótulo como Sprite con una textura dibujada en un canvas 2D (sin cargar imágenes). */
function crearRotulo(texto: string, altura: number, pequeno = false): THREE.Sprite {
  const px = pequeno ? 40 : 56
  const lienzo = document.createElement('canvas')
  const ctx = lienzo.getContext('2d')!
  const fuente = `600 ${px}px system-ui, -apple-system, "Segoe UI", sans-serif`
  ctx.font = fuente

  const ancho = Math.ceil(ctx.measureText(texto).width) + px
  lienzo.width = ancho
  lienzo.height = Math.round(px * 1.7)

  ctx.font = fuente // cambiar el tamaño del canvas borra el contexto
  ctx.fillStyle = 'rgba(16, 42, 67, 0.86)'
  const radio = lienzo.height / 2
  ctx.beginPath()
  ctx.roundRect(0, 0, lienzo.width, lienzo.height, radio)
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.fillText(texto, lienzo.width / 2, lienzo.height / 2 + 2)

  const textura = new THREE.CanvasTexture(lienzo)
  textura.colorSpace = THREE.SRGBColorSpace

  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: textura, transparent: true, depthTest: false })
  )
  sprite.renderOrder = 10 // siempre encima: el texto debe poder leerse
  sprite.scale.set((lienzo.width / lienzo.height) * altura, altura, 1)
  return sprite
}

/** Flecha = cilindro (cuerpo) + cono (punta), del borde de una pieza al de otra. */
function crearFlecha(
  desde: THREE.Vector3,
  hasta: THREE.Vector3,
  color: number,
  radio: number
): { grupo: THREE.Group; material: THREE.MeshStandardMaterial } {
  const grupo = new THREE.Group()
  const material = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.55,
    metalness: 0.05,
    transparent: true,
    opacity: 1,
  })

  const direccion = hasta.clone().sub(desde)
  const largo = direccion.length()
  const unitario = direccion.clone().normalize()
  const largoPunta = Math.min(radio * 5, largo * 0.35)
  const largoCuerpo = Math.max(0.001, largo - largoPunta)

  const cuerpo = new THREE.Mesh(new THREE.CylinderGeometry(radio, radio, largoCuerpo, 10), material)
  cuerpo.position.copy(desde).addScaledVector(unitario, largoCuerpo / 2)
  cuerpo.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), unitario)
  grupo.add(cuerpo)

  const punta = new THREE.Mesh(new THREE.ConeGeometry(radio * 2.4, largoPunta, 12), material)
  punta.position.copy(desde).addScaledVector(unitario, largo - largoPunta / 2)
  punta.quaternion.copy(cuerpo.quaternion)
  grupo.add(punta)

  return { grupo, material }
}

/**
 * El único sitio que sabe de Three.js: convierte la definición (datos) en mallas,
 * flechas y rótulos. Normaliza el resultado a 1,6 de lado con la base en -0,8, así
 * la lógica de AR (hit-test, ancla, gestos) no cambia según el modelo.
 */
export function construirModelo(def: DefinicionModelo): ModeloConstruido {
  const solido = new THREE.Group()
  const decorado = new THREE.Group()
  const interior = new THREE.Group()
  interior.add(solido, decorado)

  const medidas = medir(def)
  const escala = TAM_NORMALIZADO / medidas.lado
  const k = medidas.lado / 6 // los rótulos y flechas crecen con el modelo

  const piezas = new Map<string, THREE.Mesh>()
  const flechas: Array<{ enlace: Enlace; material: THREE.MeshStandardMaterial }> = []
  const materiales = new Set<THREE.Material>()
  const geometrias = new Set<THREE.BufferGeometry>()
  const texturas = new Set<THREE.Texture>()

  const registrarRotulo = (rotulo: THREE.Sprite) => {
    decorado.add(rotulo)
    materiales.add(rotulo.material)
    texturas.add(rotulo.material.map!)
  }

  for (const p of def.piezas) {
    const [w, h, d] = p.tam
    const geometria =
      p.forma === 'esfera'
        ? new THREE.SphereGeometry(w / 2, 32, 20)
        : p.forma === 'cilindro'
          ? new THREE.CylinderGeometry(w / 2, w / 2, h, 36)
          : new THREE.BoxGeometry(w, h, d)

    const color = ROLES[p.rol].color
    const material = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.5,
      metalness: 0.05,
      transparent: true, // el resaltado baja la opacidad: dejarlo transparente evita recompilar
      emissive: color,
      emissiveIntensity: 0,
    })

    const malla = new THREE.Mesh(geometria, material)
    malla.position.set(...p.pos)
    malla.userData.piezaId = p.id
    solido.add(malla)
    piezas.set(p.id, malla)
    materiales.add(material)
    geometrias.add(geometria)

    if (p.forma === 'caja') {
      const aristas = new THREE.LineSegments(
        new THREE.EdgesGeometry(geometria),
        new THREE.LineBasicMaterial({ color: 0x102a43, transparent: true })
      )
      malla.add(aristas)
      materiales.add(aristas.material as THREE.LineBasicMaterial)
      geometrias.add(aristas.geometry)
    }

    const rotulo = crearRotulo(p.nombre, 0.42 * k)
    if (p.rotulo === 'frente') rotulo.position.set(p.pos[0], p.pos[1], p.pos[2] + d / 2 + 0.05)
    else if (p.rotulo === 'abajo') rotulo.position.set(p.pos[0], p.pos[1] - h / 2 - 0.45 * k, p.pos[2])
    else rotulo.position.set(p.pos[0], p.pos[1] + h / 2 + 0.45 * k, p.pos[2])
    registrarRotulo(rotulo)
  }

  // Flechas: del borde de una pieza al borde de la otra (nunca centro a centro).
  for (const enlace of def.enlaces) {
    const origen = piezas.get(enlace.de)
    const destino = piezas.get(enlace.a)
    if (!origen || !destino) continue

    const desvio = new THREE.Vector3(...(enlace.desvio ?? [0, 0, 0]))
    const desdeCentro = new THREE.Vector3(...(origen.position.toArray() as [number, number, number])).add(desvio)
    const hastaCentro = new THREE.Vector3(...(destino.position.toArray() as [number, number, number])).add(desvio)
    const direccion = hastaCentro.clone().sub(desdeCentro).normalize()

    const piezaOrigen = def.piezas.find(p => p.id === enlace.de)!
    const piezaDestino = def.piezas.find(p => p.id === enlace.a)!

    const desde = puntoDeBorde(piezaOrigen, desdeCentro, direccion)
    const hasta = puntoDeBorde(piezaDestino, hastaCentro, direccion.clone().negate())

    const radio = 0.055 * k
    const flecha = crearFlecha(desde, hasta, COLORES_ENLACE[enlace.tipo], radio)
    decorado.add(flecha.grupo)
    flechas.push({ enlace, material: flecha.material })
    materiales.add(flecha.material)
    flecha.grupo.traverse(objeto => {
      if (objeto instanceof THREE.Mesh) geometrias.add(objeto.geometry)
    })

    if (enlace.etiqueta) {
      const rotulo = crearRotulo(enlace.etiqueta, 0.26 * k, true)
      const medio = desde.clone().add(hasta).multiplyScalar(0.5)
      rotulo.position.copy(medio).add(new THREE.Vector3(0, 0.16 * k, 0))
      registrarRotulo(rotulo)
    }
  }

  // Placa oscura: sin ella el esquema flota; con ella «apoya» en algo (y en AR, es
  // lo que descansa sobre la mesa).
  const placa = new THREE.Mesh(
    new THREE.BoxGeometry(medidas.tamano.x * 1.06, 0.08, medidas.tamano.z * 1.06),
    new THREE.MeshStandardMaterial({ color: 0x0b1220, roughness: 0.9, transparent: true })
  )
  placa.position.set(medidas.centro.x, medidas.minY - 0.04, medidas.centro.z)
  decorado.add(placa)
  materiales.add(placa.material as THREE.Material)
  geometrias.add(placa.geometry)

  // Normalizar: caber en TAM_NORMALIZADO, centrado en x/z y con la base en y = -TAM/2.
  interior.scale.setScalar(escala)
  interior.position.set(-medidas.centro.x * escala, -TAM_NORMALIZADO / 2 - medidas.minY * escala, -medidas.centro.z * escala)

  const raiz = new THREE.Group()
  raiz.add(interior)

  const centroY = -TAM_NORMALIZADO / 2 + (medidas.tamano.y * escala) / 2

  return {
    raiz,
    centroY,
    piezas,
    resaltar(id: string | null) {
      for (const [piezaId, malla] of piezas) {
        const material = malla.material as THREE.MeshStandardMaterial
        const activa = id === null || piezaId === id
        material.opacity = activa ? 1 : 0.28
        material.depthWrite = activa
        material.emissiveIntensity = id !== null && piezaId === id ? 0.55 : 0
        malla.children.forEach(hijo => {
          if (hijo instanceof THREE.LineSegments) {
            ;(hijo.material as THREE.LineBasicMaterial).opacity = activa ? 1 : 0.2
          }
        })
      }

      for (const flecha of flechas) {
        const toca = id === null || flecha.enlace.de === id || flecha.enlace.a === id
        flecha.material.opacity = toca ? 1 : 0.15
      }
    },
    destruir() {
      raiz.removeFromParent()
      texturas.forEach(textura => textura.dispose())
      materiales.forEach(material => material.dispose())
      geometrias.forEach(geometria => geometria.dispose())
    },
  }
}
