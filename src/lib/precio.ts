import { metros } from './ruta'
import type { Concepto, Local, Precio, Rango, Tipo } from './tipos'

/** 0 sin precio · 1 barata · 2 normal · 3 pica · 4 duele */
export type Nivel = 0 | 1 | 2 | 3 | 4

const num = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(2).replace('.', ',').replace(/0$/, ''))

export function euros([min, max]: Rango): string {
  if (max === 0) return 'Gratis'
  return min === max ? `${num(min)} €` : `${num(min)}–${num(max)} €`
}

/** Lo mismo, apretado para el marcador del mapa. */
export const corto = ([min, max]: Rango) =>
  max === 0 ? 'Gratis' : min === max ? `${num(min)}€` : `${Math.floor(min)}-${Math.ceil(max)}€`

export const medio = (p: Precio) => (p.rango[0] + p.rango[1]) / 2

/** Lo que cuesta beber: copa si se sabe; si no, cóctel, y si no, cerveza. */
export function bebida(l: Local): { concepto: Concepto; precio: Precio } | null {
  for (const concepto of ['copa', 'coctel', 'cerveza'] as const) {
    const precio = l.precios[concepto]
    if (precio) return { concepto, precio }
  }
  return null
}

/** Si se sabe a cuánto sale beber algo más que una caña. */
export const cantaCopa = (l: Local) => Boolean(l.precios.copa || l.precios.coctel)

/** Lo que suelen cobrar los de cada tipo que se saben, sin contar Baleares. De los karaokes no se sabe ninguno: van como un pub. Lo vigila publicados.test.ts. */
export const COPA_NORMAL: Record<Tipo, number> = { discoteca: 11, pub: 8, cocteleria: 15, directo: 10, karaoke: 8 }

/**
 * A cuánto estará la copa donde no se sabe: la mediana de los cinco del mismo tipo más cercanos (`conocidos`, a menos de 20 km)
 * o, si no hay al menos dos, lo normal en los de su tipo. `cerca` dice cuál de las dos.
 * shortcut: solo valen los de una guía, que tres compinchados en dos pubs movían los de todo Madrid; cuenta también a la gente cuando sean muchos por sitio
 */
export function copaEstimada(l: Local, conocidos: Local[]): { precio: number; cerca: boolean } {
  const xs = conocidos.flatMap((v) => (v.tipo === l.tipo && cantaCopa(v) ? [{ p: medio((v.precios.copa ?? v.precios.coctel)!), m: metros([v.lon, v.lat], [l.lon, l.lat]) }] : []))
    .filter((x) => x.m < 20_000).sort((a, b) => a.m - b.m).slice(0, 5).map((x) => x.p).sort((a, b) => a - b)
  const n = xs.length
  return n < 2 ? { precio: COPA_NORMAL[l.tipo], cerca: false } : { precio: Math.round((xs[(n - 1) >> 1] + xs[n >> 1]) / 2), cerca: true }
}

export function nivel(l: Local): Nivel {
  const b = bebida(l)
  if (!b) return 0
  const v = medio(b.precio) * (b.concepto === 'cerveza' ? 2 : 1) // una cerveza cuesta más o menos media copa
  return v <= 8 ? 1 : v <= 11 ? 2 : v <= 15 ? 3 : 4
}

export const tienePrecio = (l: Local) => Boolean(l.precios.entrada || bebida(l))

/** Lo mínimo por persona: la entrada y, si no la incluye, una copa. */
export function gasto(l: Local): number | null {
  const b = bebida(l)
  const e = l.precios.entrada
  if (!b && !e) return null
  return (e ? medio(e) : 0) + (b && !(e && l.incluye) ? medio(b.precio) : 0)
}

/** Lo mismo, para ordenar también los que no se saben: como en los filtros, la entrada que no consta cuenta como gratis y la copa, como la estimada. */
export const gastoEstimado = (l: Local, conocidos: Local[]) =>
  (gasto(l) ?? 0) + (bebida(l) || (l.precios.entrada && l.incluye) ? 0 : copaEstimada(l, conocidos).precio)

/**
 * Lo que suelen cobrar los sitios del mismo tipo de los que sí se sabe: la mitad de en medio, a menos de 10 km o, si son pocos,
 * en todo lo cargado (`cerca` dice cuál: el centro de Madrid no vale de referencia para Alcalá). Del primer concepto que se pueda. Es una pista: ni se filtra ni se ordena por ella.
 */
export function loNormal(l: Local, conceptos: Concepto[], todos: Local[]): { concepto: Concepto; rango: Rango; cerca: boolean } | null {
  const parecidos = todos.filter((v) => v.tipo === l.tipo)
  for (const cerca of [true, false]) for (const concepto of conceptos) {
    const xs = parecidos.flatMap((v) => (v.precios[concepto] && (!cerca || metros([v.lon, v.lat], [l.lon, l.lat]) < 10_000) ? [medio(v.precios[concepto])] : [])).sort((a, b) => a - b)
    const en = (parte: number) => (xs.length - 1) * parte
    if (xs.length >= 4) return { concepto, cerca, rango: [Math.round(xs[Math.floor(en(0.25))]), Math.round(xs[Math.ceil(en(0.75))])] }
  }
  return null
}

/** Un precio corriente de cada cosa, solo para pillar disparates donde no hay con qué comparar. No se enseña. */
const CORRIENTE: Record<Exclude<Concepto, 'copa' | 'coctel'>, number> = {
  entrada: 15, cerveza: 4, chupito: 3, refresco: 4, agua: 3, cachimba: 20, botella: 120, guardarropa: 2,
}

/** Si un precio que solo dicen uno o dos puede ser verdad: la copa, hasta vez y media lo que suelen cobrar; lo demás, hasta el doble; y nada, a menos de la mitad. Entrar barato o gratis sí se cree. */
export function creible(l: Local, concepto: Concepto, precio: number, conocidos: Local[]): boolean {
  const uno = (v: number): Rango => [v, v]
  const beber = concepto === 'copa' || concepto === 'coctel'
  const [min, max] = beber ? uno(copaEstimada(l, conocidos).precio) : loNormal(l, [concepto], conocidos)?.rango ?? uno(CORRIENTE[concepto])
  return precio <= max * (beber ? 1.5 : 2) && (concepto === 'entrada' || precio >= min / 2)
}
