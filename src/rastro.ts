// rastro.ts — Sesión 40: migas de pan para una salida de AR que no deja consola.
// Si el proceso de la pestaña muere, la última anotación (una escritura síncrona en
// localStorage) llega igualmente y se puede leer al reabrir la app.

const CLAVE = 'atlas3d-rastro-ar'
export const PASO_FINAL = 'fin-ok'

export interface Rastro {
  paso: string
  hace: number
}

/** Anota el paso actual ANTES de hacerlo: si la pestaña muere, el último nombre dice dónde. */
export function anotar(paso: string): void {
  try {
    localStorage.setItem(CLAVE, `${paso}|${Date.now()}`)
  } catch {
    /* sin almacenamiento (modo privado): el rastro es opcional */
  }
}

function leerRastro(): Rastro | null {
  try {
    const crudo = localStorage.getItem(CLAVE)
    if (!crudo) return null
    const [paso, momento] = crudo.split('|')
    if (!paso || !momento) return null
    return { paso, hace: Math.round((Date.now() - Number(momento)) / 1000) }
  } catch {
    return null
  }
}

/** Texto listo para mostrar en el panel de diagnóstico. */
export function describirRastro(): string {
  const rastro = leerRastro()
  if (!rastro) return 'Última sesión de AR: sin registro.'
  if (rastro.paso === PASO_FINAL) return `Última sesión de AR: terminó completa (hace ${rastro.hace} s).`
  return `Última sesión de AR: se interrumpió en el paso «${rastro.paso}» (hace ${rastro.hace} s).`
}
