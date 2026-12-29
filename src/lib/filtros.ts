import type { Lugares } from './datos'
import { trasnocha } from './horario'
import { bebida, medio, tienePrecio } from './precio'
import type { Local, Tipo } from './tipos'

export interface Filtros {
  /** Barrios o municipios, por su número. */
  zonas: number[]
  tipos: Tipo[]
  musica: string[]
  ofrece: string[]
  abierto: boolean
  /** Con `abierto`, también los que podrían estarlo porque no se sabe su horario. */
  quiza: boolean
  tarde: boolean
  conPrecio: boolean
  nuevo: boolean
  copaMax: number | null
  entradaMax: number | null
}

export const SIN_FILTROS: Filtros = {
  zonas: [], tipos: [], musica: [], ofrece: [], abierto: false, quiza: false, tarde: false, conPrecio: false, nuevo: false, copaMax: null, entradaMax: null,
}

export const cuantos = (f: Filtros) =>
  +(f.zonas.length > 0) + f.tipos.length + f.musica.length + f.ofrece.length + +f.abierto + +f.tarde + +f.conPrecio + +f.nuevo + +(f.copaMax !== null) + +(f.entradaMax !== null)

/** Mira todo menos la zona y si está abierto: eso cambia con el mapa y con la hora, y va aparte. */
export function pasa(l: Local, f: Filtros): boolean {
  if (f.tipos.length && !f.tipos.includes(l.tipo)) return false
  if (f.musica.length && !f.musica.some((m) => l.musica.includes(m))) return false
  if (f.ofrece.length && !f.ofrece.every((o) => l.ofrece.includes(o))) return false
  if (f.conPrecio && !tienePrecio(l)) return false
  if (f.nuevo && !l.nuevo) return false
  if (f.copaMax !== null) {
    const b = bebida(l)
    if (!b || b.concepto === 'cerveza' || medio(b.precio) > f.copaMax) return false
  }
  if (f.entradaMax !== null) {
    const e = l.precios.entrada
    if (!e || e.rango[0] > f.entradaMax) return false
  }
  return !f.tarde || trasnocha(l)
}

/** «Malasaña», «Barcelona» si están todos sus barrios o «3 zonas». */
export function nombreZonas(puestas: number[], { zonas, ciudades }: Lugares): string {
  const primera = zonas[puestas[0]]
  if (puestas.length === 1) return primera?.nombre ?? '1 zona'
  const deLaCiudad = Object.values(zonas).filter((z) => z.ciudad === primera?.ciudad)
  return deLaCiudad.length === puestas.length && deLaCiudad.every((z) => puestas.includes(z.i)) ? ciudades[primera.ciudad].nombre : `${puestas.length} zonas`
}

export const norma = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** 4 es lo mismo · 3 empieza igual · 2 empieza una palabra · 1 lo contiene · 0 nada */
export function parecido(texto: string, busca: string): number {
  const t = norma(texto)
  const i = t.indexOf(busca)
  return i < 0 ? 0 : t === busca ? 4 : i === 0 ? 3 : /[^\p{L}\p{N}]/u.test(t[i - 1]) ? 2 : 1
}
