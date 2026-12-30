import { CONCEPTOS, MAX_SUENA, TECHO, TESTIGOS } from './tipos.ts'
import type { Aporte, Concepto, Resumen } from './tipos.ts'

function mediana(xs: number[]): number {
  const o = xs.toSorted((a, b) => a - b)
  const m = o.length >> 1
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2
}

/** La media de lo que dicen, sin los disparates: ni lo que pasa del techo si no lo dicen varios ni, cuando hay con qué comparar, lo que se va a más del doble o a menos de la mitad de lo normal. */
function precio(k: Concepto, dicen: number[]): { p: number; n: number } | undefined {
  const creibles = dicen.filter((x) => x < TECHO[k])
  const xs = dicen.length - creibles.length < TESTIGOS ? creibles : dicen
  const normal = mediana(xs)
  const valen = xs.length < TESTIGOS ? xs : xs.filter((x) => x >= normal / 2 && x <= normal * 2)
  return valen.length ? { p: Math.round((valen.reduce((a, b) => a + b, 0) / valen.length) * 100) / 100, n: valen.length } : undefined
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

/** Lo que suele sonar: lo que repite al menos la mitad o, si cada uno dice una cosa, lo más repetido. */
function suena(listas: string[][]): string[] {
  const votos = cuenta(listas.flat())
  return (comun(listas).length ? comun(listas) : votos.filter(([, n]) => n === votos[0][1]).map(([x]) => x)).slice(0, MAX_SUENA)
}

/** Lo que se enseña de lo que cuenta la gente de un local: la media de cada precio y cuántos la hacen. Nunca quién. */
export function resume(local_id: string, de: Aporte[]): Resumen {
  const precios: Resumen['precios'] = {}
  for (const k of CONCEPTOS) {
    const p = precio(k, de.flatMap((a) => a.precios[k] ?? []))
    if (p) precios[k] = p
  }
  const musica = de.map((a) => a.musica).filter((m) => m.length)
  return {
    local_id, precios, musica: suena(musica), oyen: musica.length, ofrece: comun(de.map((a) => a.ofrece)),
    horario: cuenta(de.flatMap((a) => a.horario ?? []))[0]?.[0] ?? null, n: de.length,
  }
}
