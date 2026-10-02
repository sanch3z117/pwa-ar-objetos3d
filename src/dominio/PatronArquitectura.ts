export type TipoPatron =
  | 'capas'
  | 'mvc'
  | 'arbol-binario'
  | 'cliente-servidor'
  | 'cliente-cache-servidor'
  | 'microservicios'
  | 'pub-sub'
  | 'repositorio'

export interface PatronArquitectura {
  readonly id: string
  readonly nombre: string
  readonly tipo: TipoPatron
  readonly categoria: string
  readonly descripcion: string
  readonly componentes: readonly string[]
}
