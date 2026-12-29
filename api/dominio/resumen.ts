import { CONCEPTOS } from './tipos.ts'
import type { Aporte, Resumen } from './tipos.ts'

function mediana(xs: number[]): number {
  const o = xs.toSorted((a, b) => a - b)
  const m = o.length >> 1
  return Math.round((o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2) * 100) / 100
}

function cuenta(xs: string[]): [string, number][] {
  const n = new Map<string, number>()
  for (const x of xs) n.set(x, (n.get(x) ?? 0) + 1)
  return [...n].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
}

/** Lo que repite al menos la mitad de los que dicen algo. */
function comun(listas: string[][]): string[] {
  const dicen = listas.filter((l) => l.length)
  return cuenta(dicen.flat()).filter(([, n]) => n * 2 >= dicen.length).map(([x]) => x)
}

/** Lo que se enseña de lo que cuenta la gente de un local: la mediana de cada precio y cuántos lo dicen. Nunca quién. */
export function resume(local_id: string, de: Aporte[]): Resumen {
  const precios: Resumen['precios'] = {}
  for (const k of CONCEPTOS) {
    const xs = de.flatMap((a) => a.precios[k] ?? [])
    if (xs.length) precios[k] = { p: mediana(xs), n: xs.length }
  }
  return {
    local_id, precios, musica: comun(de.map((a) => a.musica)), ofrece: comun(de.map((a) => a.ofrece)),
    horario: cuenta(de.flatMap((a) => a.horario ?? []))[0]?.[0] ?? null, n: de.length,
  }
}
