import type { Lugares } from './datos'
import { trasnocha } from './horario'
import { cantaCopa, copaEstimada, medio } from './precio'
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
  /** Solo donde se sabe la entrada o la copa y, si se filtra por una de ellas, esa: por lo estimado no sale nadie. */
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

/** Si se sabe el precio por el que se filtra, sin estimar nada. */
export const seSabe = (l: Local, f: Filtros) => (f.entradaMax === null || l.precios.entrada !== undefined) && (f.copaMax === null || cantaCopa(l))

/**
 * Mira todo menos la zona y si está abierto: eso cambia con el mapa y con la hora, y va aparte. `noche` es el día de la semana.
 * Donde no consta la entrada puede ser gratis, y pasa; donde no consta la copa, cuenta la que se estima por los de alrededor (`conocidos`).
 */
export function pasa(l: Local, f: Filtros, noche: number, conocidos: Local[]): boolean {
  if (f.tipos.length && !f.tipos.includes(l.tipo)) return false
  if (f.musica.length && !f.musica.some((m) => l.musica.includes(m))) return false
  if (f.ofrece.length && !f.ofrece.every((o) => l.ofrece.includes(o))) return false
  if (f.conPrecio && !((l.precios.entrada || cantaCopa(l)) && seSabe(l, f))) return false
  if (f.nuevo && !l.nuevo) return false
  if (f.copaMax !== null) {
    const p = l.precios.copa ?? l.precios.coctel
    if ((p ? medio(p) : copaEstimada(l, conocidos).precio) > f.copaMax) return false
  }
  if (f.entradaMax !== null) {
    const e = l.precios.entrada
    if (e && e.rango[0] > f.entradaMax) return false
  }
  return !f.tarde || trasnocha(l, noche)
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

/** Letras de más, de menos o cambiadas que hay entre `busca` y el trozo de `texto` que más se le parece. */
export function erratas(texto: string, busca: string): number {
  const t = norma(texto)
  let fila = Array<number>(t.length + 1).fill(0)
  for (let i = 1; i <= busca.length; i++) {
    const nueva = [i]
    for (let j = 1; j <= t.length; j++) nueva[j] = Math.min(fila[j] + 1, nueva[j - 1] + 1, fila[j - 1] + +(t[j - 1] !== busca[i - 1]))
    fila = nueva
  }
  return Math.min(...fila)
}

/** Con los dedos torpes de las tantas: se perdona una letra cada cuatro o cinco. */
export const casi = (texto: string, busca: string) => busca.length > 3 && erratas(texto, busca) <= (busca.length > 7 ? 2 : 1)

/** De más a menos parecido, como `parecido`, pero lo que está por aquí va antes que lo de otra provincia. */
export function porCerca<T extends { p: number; m: number }>(a: T, b: T): number {
  return +(b.p >= 2) - +(a.p >= 2) || +(b.m < 30_000) - +(a.m < 30_000) || b.p - a.p || a.m - b.m
}
