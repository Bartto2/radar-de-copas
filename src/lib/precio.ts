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
