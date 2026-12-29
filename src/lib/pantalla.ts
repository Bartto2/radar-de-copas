import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { minutoSemana } from './horario'

const oye = (avisa: () => void) => {
  addEventListener('hashchange', avisa)
  return () => removeEventListener('hashchange', avisa)
}

/** La pantalla va en la dirección (#/rutas, #/g/<id>…): así funcionan el botón atrás y los enlaces compartidos. */
export function useCamino() {
  const hash = useSyncExternalStore(oye, () => location.hash)
  const pasos = useRef(0)
  const ir = useCallback((camino: string, reemplaza = false) => {
    const nuevo = `#${camino}`
    if (nuevo === location.hash) return
    if (reemplaza) {
      history.replaceState(history.state, '', nuevo)
      dispatchEvent(new HashChangeEvent('hashchange'))
    } else {
      pasos.current++
      location.hash = nuevo
    }
  }, [])
  /** Vuelve a la pantalla anterior o, si se ha entrado por un enlace, a la que se diga. */
  const atras = useCallback((si_no: string) => {
    if (pasos.current > 0) {
      pasos.current--
      history.back()
    } else ir(si_no, true)
  }, [ir])
  return { camino: hash.replace(/^#?\/?/, '').split('/').map(suelta), ir, atras }
}

function suelta(t: string) {
  try {
    return decodeURIComponent(t)
  } catch {
    return t
  }
}

export function useMedia(consulta: string) {
  const [si, setSi] = useState(() => matchMedia(consulta).matches)
  useEffect(() => {
    const m = matchMedia(consulta)
    const mira = () => setSi(m.matches)
    mira()
    m.addEventListener('change', mira)
    return () => m.removeEventListener('change', mira)
  }, [consulta])
  return si
}

const CADA = 60_000

/** Minuto de la semana en cada sitio. Se renueva solo y al volver a la app. */
export function useAhora(): (lon: number) => number {
  const [fecha, setFecha] = useState(() => Math.floor(Date.now() / CADA))
  useEffect(() => {
    const mira = () => { if (!document.hidden) setFecha(Math.floor(Date.now() / CADA)) }
    const t = setInterval(mira, 15_000)
    document.addEventListener('visibilitychange', mira)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', mira)
    }
  }, [])
  const guardado = useRef<{ fecha: number; fn: (lon: number) => number }>(null)
  if (guardado.current?.fecha !== fecha) {
    const peninsula = minutoSemana(new Date(fecha * CADA), 0)
    const canarias = minutoSemana(new Date(fecha * CADA), -16)
    guardado.current = { fecha, fn: (lon) => (lon < -13 ? canarias : peninsula) }
  }
  return guardado.current!.fn
}

export async function comparte(titulo: string, texto: string, camino: string): Promise<'compartido' | 'copiado' | 'nada'> {
  const url = `${location.href.split('#')[0]}#${camino}`
  try {
    if (navigator.share) {
      await navigator.share({ title: titulo, text: texto, url })
      return 'compartido'
    }
    await navigator.clipboard.writeText(`${texto} ${url}`)
    return 'copiado'
  } catch {
    return 'nada'
  }
}
