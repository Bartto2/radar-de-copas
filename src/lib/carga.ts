import { useCallback, useEffect, useMemo, useState } from 'react'
import { bajaBarrios, bajaCambios, bajaDetalles, bajaEspana, bajaProvincia, provinciaDe, TODAS } from './datos'
import type { Cambios, Detalle, Espana, Lugares } from './datos'
import type { Ficha } from './tipos'

const A_LA_VEZ = 8

/** Algo que se baja por provincias y se va juntando, con un repintado por tanda. Lo que ya está no se vuelve a bajar. */
export function usePorProvincia<T>(baja: (codigo: string) => Promise<T>) {
  const [hay, setHay] = useState<Record<string, T>>({})
  const [fallan, setFallan] = useState<string[]>([])
  const pide = useCallback(async (codigos: string[]) => {
    setFallan((f) => (f.length ? f.filter((c) => !codigos.includes(c)) : f))
    for (let i = 0; i < codigos.length; i += A_LA_VEZ) {
      const tanda = codigos.slice(i, i + A_LA_VEZ)
      const r = await Promise.allSettled(tanda.map(baja))
      const llegan = r.flatMap((x, k) => (x.status === 'fulfilled' ? [[tanda[k], x.value] as const] : []))
      const mal = tanda.filter((_, k) => r[k].status === 'rejected')
      setHay((h) => (llegan.every(([c]) => c in h) ? h : { ...h, ...Object.fromEntries(llegan) }))
      if (mal.length) setFallan((f) => [...f, ...mal])
    }
  }, [baja])
  return { hay, fallan, pide }
}

/** La del enlace con el que se entra o, si no, Madrid. */
function primera(): string {
  const c = location.hash.match(/^#\/(?:g|r\/[^/]*)\/(\d\d)[0-9a-f]{10}/)?.[1]
  return c && TODAS.includes(c) ? c : '28'
}

const NINGUNO: Cambios = { fecha: '', nuevos: {}, cerrados: {} }
export type Todo = ReturnType<typeof useTodo>

/** Primero una provincia, para enseñar algo cuanto antes; luego el índice, y las demás según se miran. */
export function useTodo() {
  const [codigo] = useState(primera)
  const { hay, fallan, pide } = usePorProvincia(bajaProvincia)
  const { hay: poligonos, pide: pidePoligonos } = usePorProvincia(bajaBarrios)
  const [espana, setEspana] = useState<Espana | null>(null)
  const [cambios, setCambios] = useState(NINGUNO)
  const [intento, setIntento] = useState(0)
  const reintenta = useCallback(() => setIntento((n) => n + 1), [])

  useEffect(() => {
    pide([codigo]).then(() => {
      bajaEspana().then(setEspana, () => {})
      bajaCambios().then(setCambios, () => {})
      bajaDetalles(codigo).catch(() => {}) // para que las fichas se abran al momento
    })
  }, [codigo, intento, pide])
  useEffect(() => {
    addEventListener('online', reintenta)
    return () => removeEventListener('online', reintenta)
  }, [reintenta])

  const locales = useMemo(() => Object.values(hay).flatMap((p) => p.locales), [hay])
  const fichas: Record<string, Ficha> = useMemo(() => Object.assign({}, ...Object.values(hay).map((p) => p.fichas)), [hay])
  const barrios = useMemo(() => Object.values(poligonos).flat(), [poligonos])
  // Los de las provincias que ya están y, en cuanto llega el índice, los de toda España
  const lugares: Lugares = useMemo(() => {
    const de = [espana, ...Object.values(hay)].flatMap((x) => (x ? [x.lugares] : []))
    return { ciudades: Object.assign({}, ...de.map((l) => l.ciudades)), zonas: Object.assign({}, ...de.map((l) => l.zonas)) }
  }, [hay, espana])
  return { hay, fallan, locales, fichas, barrios, lugares, espana, cambios, intento, reintenta, pide, pidePoligonos }
}

/** Dirección, web y teléfono de un local. Nulo mientras llega o si no hay cobertura. */
export function useDetalle(id: string): Detalle | null {
  const [hay, setHay] = useState<Map<string, Detalle>>()
  const codigo = provinciaDe(id)
  useEffect(() => {
    let sigue = true
    bajaDetalles(codigo).then((d) => { if (sigue) setHay(d) }, () => {})
    return () => { sigue = false }
  }, [codigo])
  return hay?.get(id) ?? null
}
