// index.ts — Sesión 40: el catálogo de modelos como datos.
// Agregar un modelo nuevo es crear su archivo y añadirlo a este arreglo.

import type { DefinicionModelo } from './tipos.ts'
import { CAPAS } from './capas.ts'
import { MVC } from './mvc.ts'
import { MICROSERVICIOS } from './microservicios.ts'

export const CATALOGO: DefinicionModelo[] = [CAPAS, MVC, MICROSERVICIOS]

export function modeloPorId(id: string): DefinicionModelo | undefined {
  return CATALOGO.find((modelo) => modelo.id === id)
}
