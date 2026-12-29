import { useEffect, useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'

export type Altura = 'baja' | 'media' | 'alta'
export const PICO = 72

/** Cuánto asoma la hoja, en píxeles, dentro de un hueco de alto `h`. */
export const asoma = (a: Altura, h: number) => (a === 'baja' ? PICO : a === 'media' ? Math.min(h, Math.max(Math.round(h * 0.56), 240)) : h)

interface Props {
  altura: Altura
  alCambiar: (a: Altura) => void
  /** Al cambiar, la hoja vuelve arriba del todo; al cerrar una ficha, a donde se había dejado. */
  pantalla: string
  esFicha: boolean
  cabecera: ReactNode
  flotante?: ReactNode
  children: ReactNode
  fija: boolean
}

/** Hoja que sube y baja con el dedo. En pantallas anchas es un panel fijo. */
export function Hoja({ altura, alCambiar, pantalla, esFicha, cabecera, flotante, children, fija }: Props) {
  const hoja = useRef<HTMLElement>(null)
  const cuerpo = useRef<HTMLDivElement>(null)
  const estado = useRef({ altura, alCambiar })
  estado.current = { altura, alCambiar }

  const era = useRef({ pantalla: '', donde: 0 })
  useLayoutEffect(() => {
    cuerpo.current!.scrollTop = era.current.pantalla === pantalla ? era.current.donde : 0
    if (!esFicha) era.current.pantalla = pantalla
  }, [pantalla])

  useEffect(() => {
    const el = hoja.current!
    if (fija) return
    let toque: { x: number; y: number; t: number; base: number; modo: 'duda' | 'hoja' | 'suelto'; enCuerpo: boolean } | null = null
    let y = 0
    const alto = () => el.offsetHeight
    const empieza = (e: TouchEvent) => {
      if (e.touches.length !== 1 || (e.target as Element).closest('[data-deslizable], input[type=range]')) return void (toque = null)
      const [t] = e.touches
      toque = {
        x: t.clientX, y: t.clientY, t: e.timeStamp, base: alto() - asoma(estado.current.altura, alto()), modo: 'duda',
        enCuerpo: cuerpo.current!.contains(e.target as Node),
      }
    }
    const mueve = (e: TouchEvent) => {
      if (!toque || toque.modo === 'suelto') return
      const dx = e.touches[0].clientX - toque.x
      const dy = e.touches[0].clientY - toque.y
      if (toque.modo === 'duda') {
        if (Math.hypot(dx, dy) < 6) return
        // Dentro de la lista manda la hoja, salvo que ya esté arriba y quede lista por recorrer
        const lista = toque.enCuerpo && estado.current.altura === 'alta' && (dy < 0 || cuerpo.current!.scrollTop > 0)
        toque.modo = Math.abs(dx) > Math.abs(dy) || lista ? 'suelto' : 'hoja'
        if (toque.modo === 'suelto') return
        el.style.transition = 'none'
      }
      e.preventDefault()
      y = Math.min(alto() - PICO, Math.max(0, toque.base + dy))
      el.style.transform = `translateY(${y}px)`
    }
    const acaba = (e: TouchEvent) => {
      if (toque?.modo === 'hoja') {
        el.style.transition = el.style.transform = ''
        const v = (y - toque.base) / Math.max(1, e.timeStamp - toque.t) // px por milisegundo
        const orden: Altura[] = ['alta', 'media', 'baja']
        const en = (a: Altura) => alto() - asoma(a, alto())
        const objetivo = y + v * 220
        const cerca = orden.reduce((m, a) => (Math.abs(en(a) - objetivo) < Math.abs(en(m) - objetivo) ? a : m))
        estado.current.alCambiar(cerca)
      }
      toque = null
    }
    el.addEventListener('touchstart', empieza, { passive: true })
    el.addEventListener('touchmove', mueve, { passive: false })
    el.addEventListener('touchend', acaba)
    el.addEventListener('touchcancel', acaba)
    return () => {
      el.removeEventListener('touchstart', empieza)
      el.removeEventListener('touchmove', mueve)
      el.removeEventListener('touchend', acaba)
      el.removeEventListener('touchcancel', acaba)
    }
  }, [fija])

  return (
    <section ref={hoja} className="hoja" data-altura={fija ? 'fija' : altura}>
      {flotante && <div className="flotante">{flotante}</div>}
      {!fija && (
        <button
          className="asa" aria-label={altura === 'alta' ? 'Bajar el panel' : 'Subir el panel'}
          onClick={() => alCambiar(altura === 'baja' ? 'media' : altura === 'media' ? 'alta' : 'baja')}
        />
      )}
      <header className="cabecera">{cabecera}</header>
      <div ref={cuerpo} className="cuerpo" onScroll={(e) => { if (!esFicha) era.current.donde = e.currentTarget.scrollTop }} inert={!fija && altura === 'baja'}>{children}</div>
    </section>
  )
}
