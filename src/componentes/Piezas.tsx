import { Component, useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { etiqueta } from '../lib/frases'
import { euros } from '../lib/precio'
import type { Precio } from '../lib/tipos'
import { Icono } from './Iconos'

/** Ventana encima de todo. Usa <dialog>: el foco, la tecla Esc y el botón atrás de Android ya vienen hechos. */
export function Ventana({ titulo, alCerrar, children, pie, fija }: {
  titulo: ReactNode
  alCerrar: () => void
  children: ReactNode
  pie?: ReactNode
  /** No se puede cerrar sin contestar. */
  fija?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref} className="ventana"
      onCancel={(e) => { e.preventDefault(); if (!fija) alCerrar() }}
      onClick={(e) => { if (!fija && e.target === ref.current) alCerrar() }}
    >
      <div className="marco">
        <header>
          <h2>{titulo}</h2>
          {!fija && <button className="redondo" aria-label="Cerrar" onClick={alCerrar}><Icono n="cierra" /></button>}
        </header>
        <div className="interior">{children}</div>
        {pie && <footer>{pie}</footer>}
      </div>
    </dialog>
  )
}

/** Si el mapa no arranca (un móvil sin WebGL, un corte al bajarlo), la lista, los barrios y las rutas siguen en pie. */
export class Red extends Component<{ children: ReactNode }, { roto: boolean }> {
  state = { roto: false }
  static getDerivedStateFromError() { return { roto: true } }
  render() {
    if (!this.state.roto) return this.props.children
    return (
      <div className="mapa roto">
        <p>El mapa se ha quedado dormido en un sofá. Tira de barrios y de buscador.</p>
        <button className="boton" onClick={() => location.reload()}>Despertarlo</button>
      </div>
    )
  }
}

export function Vacio({ titulo, texto, children }: { titulo: string; texto: string; children?: ReactNode }) {
  return (
    <div className="vacio">
      <h3>{titulo}</h3>
      <p>{texto}</p>
      {children}
    </div>
  )
}

/** Etiqueta con forma de tique para la entrada. */
export const Tique = ({ p }: { p: Precio }) => <span className="tique">{euros(p.rango)}</span>

export function Opciones<T extends string>({ todas, puestas, alCambiar, nombre }: {
  todas: readonly T[]
  puestas: string[]
  alCambiar: (v: T[]) => void
  nombre?: (v: T) => ReactNode
}) {
  return (
    <div className="opciones">
      {todas.map((v) => {
        const si = puestas.includes(v)
        return (
          <button key={v} type="button" className="ficha-opcion" aria-pressed={si}
            onClick={() => alCambiar(todas.filter((o) => (o === v ? !si : puestas.includes(o))))}>
            {nombre ? nombre(v) : etiqueta(v)}
          </button>
        )
      })}
    </div>
  )
}
