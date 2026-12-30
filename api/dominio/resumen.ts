import { CONCEPTOS, MAX_SUENA, TECHO, TESTIGOS } from './tipos.ts'
import type { Aporte, Concepto, Resumen } from './tipos.ts'

/** Cuántas veces más, o menos, que lo normal puede costar algo para que cuente. */
const LEJOS = 1.5
/** Con esto se hacen bromas, o alguien organiza su noche fiándose: lo tienen que decir TESTIGOS. */
const DELICADO = ['lgtbi', 'accesible']

function mediana(xs: number[]): number {
  const o = xs.toSorted((a, b) => a - b)
  const m = o.length >> 1
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2
}

/** La media de lo que dicen, sin los disparates: ni lo que pasa del techo si no lo dicen varios ni, cuando hay con qué comparar, lo que se va LEJOS de lo normal. */
function precio(k: Concepto, dicen: number[]): { p: number; n: number } | undefined {
  const creibles = dicen.filter((x) => x < TECHO[k])
  const xs = dicen.length - creibles.length < TESTIGOS ? creibles : dicen
  const normal = mediana(xs)
  const valen = xs.length < TESTIGOS ? xs : xs.filter((x) => x >= normal / LEJOS && x <= normal * LEJOS)
  return valen.length ? { p: Math.round((valen.reduce((a, b) => a + b, 0) / valen.length) * 100) / 100, n: valen.length } : undefined
}

function cuenta(xs: string[]): [string, number][] {
  const n = new Map<string, number>()
  for (const x of xs) n.set(x, (n.get(x) ?? 0) + 1)
  return [...n].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
}

/** Lo que repite al menos la mitad de los que dicen algo, si son los que hacen falta. */
function comun(listas: string[][], minimo: (x: string) => number = () => 1): string[] {
  const dicen = listas.filter((l) => l.length)
  return cuenta(dicen.flat()).filter(([x, n]) => n * 2 >= dicen.length && n >= minimo(x)).map(([x]) => x)
}

/** Lo que suele sonar: lo que repite al menos la mitad o, si cada uno dice una cosa, lo más repetido. */
function suena(listas: string[][]): string[] {
  const votos = cuenta(listas.flat())
  return (comun(listas).length ? comun(listas) : votos.filter(([, n]) => n === votos[0][1]).map(([x]) => x)).slice(0, MAX_SUENA)
}

export function porLocal<A extends Aporte>(aportes: A[]): Map<string, A[]> {
  const de = new Map<string, A[]>()
  for (const a of aportes) {
    const ya = de.get(a.local_id)
    if (ya) ya.push(a)
    else de.set(a.local_id, [a])
  }
  return de
}

/** Lo que se enseña de lo que cuenta la gente de un local: la media de cada precio y cuántos la hacen. Nunca quién. */
export function resume(local_id: string, de: Aporte[]): Resumen {
  const precios: Resumen['precios'] = {}
  for (const k of CONCEPTOS) {
    const p = precio(k, de.flatMap((a) => a.precios[k] ?? []))
    if (p) precios[k] = p
  }
  const musica = de.map((a) => a.musica).filter((m) => m.length)
  const [horario, abren] = cuenta(de.flatMap((a) => a.horario ?? []))[0] ?? [null, 0]
  return {
    local_id, precios, musica: suena(musica), oyen: musica.length,
    ofrece: comun(de.map((a) => a.ofrece), (x) => (DELICADO.includes(x) ? TESTIGOS : 2)), // uno solo puede estar de broma
    horario, abren, n: de.length,
  }
}

/**
 * Quita todo lo de quien miente por costumbre: los demás (al menos TESTIGOS en cada sitio) desmienten sus precios en TESTIGOS
 * sitios o más, y en más de los que se los confirman. Así tampoco cuela donde aún no ha opinado nadie más.
 */
export function deFiar<A extends Aporte & { usuario: string }>(todos: A[]): A[] {
  const fama = new Map<string, { bien: number; mal: number }>()
  for (const de of porLocal(todos).values()) {
    if (de.length <= TESTIGOS) continue
    for (const a of de) {
      const cuadra = CONCEPTOS.flatMap((k) => {
        const otros = de.flatMap((b) => (b !== a && b.precios[k]) || [])
        const suyo = a.precios[k]
        if (!suyo || otros.length < TESTIGOS) return [] // gratis o no depende de la hora: con eso no se pilla a nadie
        const normal = mediana(otros)
        return suyo <= normal * 2 && suyo >= normal / 2
      })
      if (!cuadra.length) continue
      const f = fama.get(a.usuario) ?? { bien: 0, mal: 0 }
      f[cuadra.every(Boolean) ? 'bien' : 'mal']++
      fama.set(a.usuario, f)
    }
  }
  return todos.filter(({ usuario }) => { const f = fama.get(usuario); return !f || f.mal < TESTIGOS || f.mal <= f.bien })
}
