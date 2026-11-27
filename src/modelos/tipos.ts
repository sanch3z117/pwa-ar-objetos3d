// tipos.ts — Sesión 40: un modelo de arquitectura es DATOS, no geometría.
// Una pieza y un enlace describen el diagrama; el constructor lo convierte en 3D.

/** El rol decide el color y la leyenda: el mismo color significa lo mismo en todos los modelos. */
export type Rol = 'actor' | 'presentacion' | 'coordinacion' | 'logica' | 'datos' | 'infra'

export type Forma = 'caja' | 'esfera' | 'cilindro'

export interface Pieza {
  id: string
  nombre: string
  rol: Rol
  forma: Forma
  /** Centro de la pieza (x derecha, y arriba, z hacia el espectador). */
  pos: [number, number, number]
  /** Ancho, alto y fondo. */
  tam: [number, number, number]
  /** Frase corta: viaja con el código, así se lee aunque no haya conexión. */
  resumen: string
  /** Dónde va el rótulo: «arriba» de la pieza (por defecto), «abajo», o «frente». */
  rotulo?: 'arriba' | 'abajo' | 'frente'
}

/** Cómo se comunican dos piezas: una llamada directa, un evento, o un flujo de datos. */
export type TipoEnlace = 'llamada' | 'evento' | 'datos'

export interface Enlace {
  de: string
  a: string
  etiqueta?: string
  tipo: TipoEnlace
  /** Desplaza la flecha entera, para dibujar dos flechas paralelas entre las mismas piezas. */
  desvio?: [number, number, number]
}

export interface DefinicionModelo {
  id: string
  nombre: string
  /** Una línea para la lista de modelos. */
  resumen: string
  piezas: Pieza[]
  enlaces: Enlace[]
  /** Altura de la cámara de la vista normal, en grados sobre el horizonte. */
  elevacion?: number
  /** Factor de la distancia de la cámara (menor = más cerca). Por defecto 1. */
  distancia?: number
}

/** Colores y nombre de leyenda por rol. */
export const ROLES: Record<Rol, { color: number; css: string; nombre: string }> = {
  actor: { color: 0x8fa3b8, css: '#8fa3b8', nombre: 'Usuario o sistema externo' },
  presentacion: { color: 0x4a90d9, css: '#4a90d9', nombre: 'Presentación' },
  coordinacion: { color: 0xee6c4d, css: '#ee6c4d', nombre: 'Coordinación' },
  logica: { color: 0xf6bd60, css: '#f6bd60', nombre: 'Lógica de negocio' },
  datos: { color: 0x4fae8a, css: '#4fae8a', nombre: 'Datos' },
  infra: { color: 0x9b6bb3, css: '#9b6bb3', nombre: 'Infraestructura' },
}

/** Color por tipo de enlace: una llamada, un evento y un flujo de datos no son iguales. */
export const COLORES_ENLACE: Record<TipoEnlace, number> = {
  llamada: 0x627d98,
  evento: 0xee6c4d,
  datos: 0x70d6c5,
}
