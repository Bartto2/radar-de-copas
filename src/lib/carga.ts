import { useCallback, useEffect, useState } from 'react'
import { bajaBarrios, bajaCambios, bajaFichas, bajaLocales, bajaLugares, bajaRutas } from './datos'
import type { Cambios, Lugares, RutaCasa } from './datos'
import type { Ficha, Local } from './tipos'

export interface Todo {
  lugares: Lugares
  barrios: GeoJSON.FeatureCollection
  fichas: Record<string, Ficha>
  consultado: string
  rutas: RutaCasa[]
  cambios: Cambios
  locales: Local[]
  /** Falso mientras solo está Madrid. */
  entero: boolean
}

/** Primero Madrid, para enseñar algo cuanto antes, y luego el resto de España. */
export function useTodo() {
  const [todo, setTodo] = useState<Todo | null>(null)
  const [error, setError] = useState(false)
  const [intento, setIntento] = useState(0)
  useEffect(() => {
    let sigue = true
    const baja = async () => {
      const cambia = bajaCambios()
      const [lugares, barrios, { fichas, consultado }, rutas, cambios, madrid] =
        await Promise.all([bajaLugares(), bajaBarrios(), bajaFichas(), bajaRutas(), cambia, cambia.then((c) => bajaLocales('madrid', c))])
      if (!sigue) return
      setTodo({ lugares, barrios, fichas, consultado, rutas, cambios, locales: madrid, entero: false })
      const resto = await bajaLocales('resto', cambios)
      if (sigue) setTodo((t) => t && { ...t, locales: [...madrid, ...resto], entero: true })
    }
    setError(false)
    baja().catch(() => { if (sigue) setError(true) })
    return () => { sigue = false }
  }, [intento])
  return { todo, error, reintenta: useCallback(() => setIntento((n) => n + 1), []) }
}
