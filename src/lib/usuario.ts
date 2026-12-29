import { useCallback, useEffect, useRef, useState } from 'react'
import { LOTE } from '../../api/dominio/tipos.ts'
import type { Cambio, MisDatos, Proveedor, Yo } from '../../api/dominio/tipos.ts'
import { aplica, comoCambios, NADA } from './misdatos'
import { bajaSesion, borraCuenta, Fallo, sal, sube } from './nube'

const CAJON = 'radar-de-copas:v1'

/** Su cuenta. El rol solo decide qué se le enseña; lo que puede hacer lo decide la API. */
export type Cuenta = Omit<Yo, 'datos'>

/** Lo que se guarda en el móvil. `cola` son los cambios que aún no han llegado a su cuenta. */
interface Cajon {
  yo: Cuenta | null
  datos: MisDatos
  cola: Cambio[]
}
const VACIO: Cajon = { yo: null, datos: NADA, cola: [] }

function abre(): Cajon {
  try {
    const c = JSON.parse(localStorage.getItem(CAJON) ?? '') as Cajon
    return { yo: c.yo ?? null, datos: { ...NADA, ...c.datos }, cola: c.cola ?? [] }
  } catch {
    return VACIO
  }
}

export interface Usuario {
  datos: MisDatos
  cambia: (c: Cambio) => void
  /** Nulo si no ha entrado. Si aun así queda algo pendiente, es que su sesión ha caducado. */
  yo: Cuenta | null
  /** Con qué se puede entrar. Sin definir mientras no se sabe. */
  accesos?: Proveedor[]
  /** Cambios que esperan cobertura para subir. */
  pendientes: number
  /** Pregunta a la API quién es y qué tiene, y sube lo que falte. */
  mira: () => Promise<void>
  /** Sube lo que falte y cierra la sesión, aquí o en todos sus móviles. */
  cierra: (todos: boolean) => Promise<void>
  /** Borra la cuenta con todo lo suyo. */
  borra: () => Promise<void>
}

export function useUsuario(): Usuario {
  const cajon = useRef<Cajon>(null as never)
  cajon.current ??= abre()
  const [datos, setDatos] = useState(cajon.current.datos)
  const [pendientes, setPendientes] = useState(cajon.current.cola.length)
  const [yo, setYo] = useState(cajon.current.yo)
  const [accesos, setAccesos] = useState<Proveedor[]>()
  const subiendo = useRef(false)
  const veces = useRef(0)

  const guarda = useCallback((c: Cajon) => {
    cajon.current = c
    veces.current++
    try {
      localStorage.setItem(CAJON, JSON.stringify(c))
    } catch { /* Sin sitio o en modo privado: se queda en memoria */ }
    setDatos(c.datos)
    setPendientes(c.cola.length)
  }, [])

  /** Manda la cola en orden y por lotes. Si falla, se reintenta al volver la cobertura o con el siguiente cambio. */
  const vacia = useCallback(async () => {
    if (subiendo.current) return
    subiendo.current = true
    try {
      for (let cuantos = LOTE; cajon.current.yo && cajon.current.cola.length;) {
        const { yo, cola } = cajon.current
        const lote = cola.slice(0, cuantos)
        try {
          await sube(yo.id, lote)
        } catch (e) {
          if (!(e instanceof Fallo && e.estado === 400)) throw e
          // Hay uno que no vale: de uno en uno se descarta solo ese
          if (lote.length > 1) { cuantos = 1; continue }
        }
        if (cajon.current.yo?.id !== yo.id) break
        guarda({ ...cajon.current, cola: cajon.current.cola.slice(lote.length) })
      }
    } finally {
      subiendo.current = false
    }
  }, [guarda])

  const mira = useCallback(async () => {
    for (;;) {
      const antes = veces.current
      const s = await bajaSesion()
      if (veces.current !== antes) continue // ha tocado algo mientras tanto: lo que ha llegado ya es viejo
      setAccesos(s.accesos)
      const c = cajon.current
      if (!s.yo) {
        setYo(null)
        // Al salir, lo de la cuenta no se queda en el móvil. Pero si falta algo por subir, espera a que vuelva a entrar
        if (c.yo && !c.cola.length) guarda(VACIO)
        return
      }
      const { datos, ...cuenta } = s.yo
      // Lo apuntado sin cuenta pasa a ser de quien entra; lo de otra cuenta, no
      const cola = !c.yo ? comoCambios(c.datos) : c.yo.id === cuenta.id ? c.cola : []
      guarda({ yo: cuenta, datos: cola.reduce(aplica, datos), cola })
      setYo(cuenta)
      return vacia()
    }
  }, [guarda, vacia])

  const cambia = useCallback((cambio: Cambio) => {
    const c = cajon.current
    guarda({ ...c, datos: aplica(c.datos, cambio), cola: c.yo ? [...c.cola, cambio] : c.cola })
    // 401 y 409: la sesión ya no vale, o es de otra cuenta
    vacia().catch((e) => { if (e instanceof Fallo && [401, 409].includes(e.estado)) mira().catch(() => {}) })
  }, [guarda, vacia, mira])

  useEffect(() => {
    const intenta = () => { mira().catch(() => {}) }
    if (cajon.current.yo) intenta()
    addEventListener('online', intenta)
    return () => removeEventListener('online', intenta)
  }, [mira])

  const olvida = useCallback(() => { guarda(VACIO); setYo(null) }, [guarda])
  const cierra = useCallback(async (todos: boolean) => {
    await vacia().catch(() => {})
    await sal(todos)
    olvida()
  }, [vacia, olvida])
  const borra = useCallback(() => borraCuenta().then(olvida), [olvida])
  return { datos, cambia, yo, accesos, pendientes, mira, cierra, borra }
}
