import type { Concepto } from '../../api/dominio/tipos.ts'

export { CONCEPTOS, MAX_PARADAS, MUSICAS, OFERTAS, TECHO, TESTIGOS } from '../../api/dominio/tipos.ts'
export type { Aporte, AporteAjeno, Cambio, Concepto, Proveedor, Resumen, Ruta } from '../../api/dominio/tipos.ts'

export const TIPOS = ['discoteca', 'pub', 'cocteleria', 'directo', 'karaoke'] as const
export type Tipo = (typeof TIPOS)[number]

/** Qué es un local en el censo del Ayuntamiento de Madrid. «baja» es que quien lo da por cerrado es OpenStreetMap. */
export const CENSO = ['discoteca', 'sala', 'espectaculo', 'copas', 'bar', 'cerrado', 'baja'] as const
export type Censo = (typeof CENSO)[number]

export type Punto = [lon: number, lat: number]
export type Rango = [min: number, max: number]

/** De dónde sale un dato: guías públicas con enlace, OpenStreetMap, la gente o uno mismo. */
export type Origen = 'guia' | 'osm' | 'gente' | 'yo'

export interface Precio {
  rango: Rango
  origen: Origen
  votos?: number
}

/** Precio, horario y taquilla sacados de fuentes públicas (datos/fichas.json). */
export interface Ficha {
  precios?: Partial<Record<Concepto, Rango>>
  incluye?: number
  horario?: string
  musica?: string[]
  ofrece?: string[]
  aviso?: string
  taquilla?: string
  fuentes: string[]
}

export interface Local {
  id: string
  nombre: string
  tipo: Tipo
  lon: number
  lat: number
  zona: number
  precios: Partial<Record<Concepto, Precio>>
  incluye?: number
  horario?: string
  origenHorario?: Origen
  censo?: Censo
  /** Lleva poco en el mapa. */
  nuevo?: boolean
  musica: string[]
  origenMusica?: Origen
  /** Cuántos han dicho qué suena, cuando manda la gente. */
  oyen?: number
  ofrece: string[]
  aviso?: string
  taquilla?: string
  fuentes: string[]
}

export interface Zona {
  i: number
  nombre: string
  oficial?: string
  ciudad: number
  esBarrio: boolean
  punto: Punto
  /** Cuántos locales tiene. */
  n: number
}

export interface Ciudad {
  i: number
  nombre: string
  provincia: string
  punto: Punto
  n: number
}
