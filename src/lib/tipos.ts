export const TIPOS = ['discoteca', 'pub', 'cocteleria', 'directo', 'karaoke'] as const
export type Tipo = (typeof TIPOS)[number]

export const CONCEPTOS = [
  'entrada', 'copa', 'coctel', 'cerveza', 'chupito', 'refresco', 'agua', 'cachimba', 'botella', 'guardarropa',
] as const
export type Concepto = (typeof CONCEPTOS)[number]

export const MUSICAS = [
  'reguetón', 'comercial', 'house', 'techno', 'electrónica', 'latina', 'pop', 'rock', 'indie', 'hip hop',
  '80s-90s', 'funk y soul', 'jazz y blues', 'flamenco', 'reggae',
] as const

export const OFERTAS = [
  'conciertos', 'dj', 'cócteles', 'terraza', 'karaoke', 'lgtbi', 'reservados', 'varias salas', 'billar', 'dardos',
  'cachimba', 'comida', 'comedia', 'espectáculo', 'piano', 'accesible',
] as const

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

/** Lo que cuenta la gente de un local, ya resumido (vista resumen_locales). */
export interface Resumen {
  local_id: string
  precios: Partial<Record<Concepto, { p: number; n: number }>>
  musica: string[]
  ofrece: string[]
  horario: string | null
  n: number
}

/** Lo que un usuario cuenta de un local. */
export interface Aporte {
  local_id: string
  precios: Partial<Record<Concepto, number>>
  musica: string[]
  ofrece: string[]
  horario: string | null
}

export interface Ruta {
  id: string
  nombre: string
  paradas: string[]
}

export interface Local {
  id: string
  nombre: string
  tipo: Tipo
  lon: number
  lat: number
  zona: number
  dir: string
  cp: string
  web?: string
  tel?: string
  ig?: string
  fb?: string
  precios: Partial<Record<Concepto, Precio>>
  incluye?: number
  horario?: string
  origenHorario?: Origen
  /** Año de la última edición en OpenStreetMap, si el horario sale de ahí. */
  anoHorario?: number
  censo?: Censo
  /** Lleva poco en el mapa. */
  nuevo?: boolean
  musica: string[]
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
}

export interface Ciudad {
  i: number
  nombre: string
  provincia: string
}
