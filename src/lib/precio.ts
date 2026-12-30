import { metros } from './ruta'
import type { Concepto, Local, Precio, Rango } from './tipos'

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

/** Si un precio que solo dicen uno o dos puede ser verdad: no llega al doble de lo que suelen cobrar ni se queda en menos de la mitad. Entrar barato o gratis sí se cree. */
export function creible(l: Local, concepto: Concepto, precio: number, conocidos: Local[]): boolean {
  const normal = loNormal(l, [concepto], conocidos)
  return !normal || (precio <= normal.rango[1] * 2 && (concepto === 'entrada' || precio >= normal.rango[0] / 2))
}
