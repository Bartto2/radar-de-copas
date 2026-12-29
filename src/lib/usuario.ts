import type { Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useRef, useState } from 'react'
import { aplica, comoCambios, NADA } from './misdatos'
import type { Cambio, MisDatos } from './misdatos'
import { alCambiarSesion, bajaMisDatos, bajaPerfil, Fallo, hayNube, sal, sube } from './nube'
import type { Perfil } from './nube'

const CAJON = 'radar-de-copas:v1'

/** Lo que se guarda en el móvil. `cola` son los cambios que aún no han llegado a la nube. */
interface Cajon {
  usuario: string | null
  datos: MisDatos
  cola: Cambio[]
}

function abre(): Cajon {
  try {
    const c = JSON.parse(localStorage.getItem(CAJON) ?? '') as Cajon
    return { usuario: c.usuario ?? null, datos: { ...NADA, ...c.datos }, cola: c.cola ?? [] }
  } catch {
    return { usuario: null, datos: NADA, cola: [] }
  }
}

export interface Usuario {
  datos: MisDatos
  cambia: (c: Cambio) => void
  perfil: Perfil | null
  correo: string | null
  /** Cambios que esperan cobertura para subir. */
  pendientes: number
  /** Vuelve a leer el perfil, por ejemplo tras cambiar el alias. */
  relee: () => void
  /** Sube lo que falte y cierra la sesión. */
  cierra: () => Promise<void>
}

export function useUsuario(): Usuario {
  const cajon = useRef<Cajon>(null as never)
  cajon.current ??= abre()
  const [datos, setDatos] = useState(cajon.current.datos)
  const [pendientes, setPendientes] = useState(cajon.current.cola.length)
  const [sesion, setSesion] = useState<Session | null>(null)
  const [perfil, setPerfil] = useState<Perfil | null>(null)
  const subiendo = useRef(false)

  const guarda = useCallback((c: Cajon) => {
    cajon.current = c
    try {
      localStorage.setItem(CAJON, JSON.stringify(c))
    } catch { /* Sin sitio o en modo privado: se queda en memoria */ }
    setDatos(c.datos)
    setPendientes(c.cola.length)
  }, [])

  /** Manda la cola en orden. Si falla, se reintenta al volver la cobertura o con el siguiente cambio. */
  const vacia = useCallback(async () => {
    if (subiendo.current) return
    subiendo.current = true
    try {
      for (let c = cajon.current; c.usuario && c.cola.length; c = cajon.current) {
        await sube(c.cola[0], c.usuario).catch((e) => { if (!(e instanceof Fallo && e.rechazado)) throw e })
        if (cajon.current.usuario !== c.usuario) break
        guarda({ ...cajon.current, cola: cajon.current.cola.slice(1) })
      }
    } finally {
      subiendo.current = false
    }
  }, [guarda])

  const cambia = useCallback((cambio: Cambio) => {
    const c = cajon.current
    guarda({ ...c, datos: aplica(c.datos, cambio), cola: c.usuario ? [...c.cola, cambio] : c.cola })
    if (c.usuario) vacia().catch(() => {})
  }, [guarda, vacia])

  useEffect(() => {
    if (!hayNube) return
    let sigue = true
    let suelta = () => {}
    alCambiarSesion((s) => { if (sigue) setSesion(s) }).then((f) => { sigue ? (suelta = f) : f() }).catch(() => {})
    return () => { sigue = false; suelta() }
  }, [])

  const id = sesion?.user.id ?? null
  const conocida = useRef(false)
  useEffect(() => {
    const c = cajon.current
    if (!id) {
      // Al salir, los datos de la cuenta no se quedan en el móvil. Al arrancar sin sesión todavía no se sabe
      if (conocida.current && c.usuario) guarda({ usuario: null, datos: NADA, cola: [] })
      setPerfil(null)
      return
    }
    conocida.current = true
    if (c.usuario !== id) {
      // Lo apuntado sin cuenta pasa a ser de quien entra; lo de otra cuenta, no
      guarda(c.usuario ? { usuario: id, datos: NADA, cola: [] } : { usuario: id, datos: c.datos, cola: comoCambios(c.datos) })
    }
    let sigue = true
    const pon = async () => {
      bajaPerfil(id).then((p) => { if (sigue) setPerfil(p) }).catch(() => {})
      await vacia()
      const nuevos = await bajaMisDatos(id)
      const ahora = cajon.current
      // Si mientras tanto ha cambiado algo, manda lo último que ha tocado el usuario
      if (sigue && ahora.usuario === id) guarda({ ...ahora, datos: ahora.cola.reduce(aplica, nuevos) })
    }
    const intenta = () => { pon().catch(() => {}) }
    intenta()
    addEventListener('online', intenta)
    return () => { sigue = false; removeEventListener('online', intenta) }
  }, [id, guarda, vacia])

  const relee = useCallback(() => { if (id) bajaPerfil(id).then(setPerfil).catch(() => {}) }, [id])
  const cierra = useCallback(async () => {
    await vacia().catch(() => {})
    await sal()
  }, [vacia])
  return { datos, cambia, perfil, correo: sesion?.user.email ?? null, pendientes, relee, cierra }
}
