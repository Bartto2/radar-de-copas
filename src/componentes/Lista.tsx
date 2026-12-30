import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { fraseEstado, SIN_ENTRADA, TIPO } from '../lib/frases'
import { estado, nocheDe, tope } from '../lib/horario'
import { bebida, cantaCopa, copaEstimada, euros, nivel } from '../lib/precio'
import { distancia, metros } from '../lib/ruta'
import type { Cambios, Lugares } from '../lib/datos'
import type { Local, Punto } from '../lib/tipos'
import { Coctel } from './Coctel'
import { Icono } from './Iconos'
import { Tique } from './Piezas'

export interface Contexto {
  lugares: Lugares
  ahora: (lon: number) => number
  yo: Punto | null
  favoritos: Set<string>
  /** Los que cantan el precio de la copa: con ellos se estima la de los demás. */
  conocidos: Local[]
  abre: (id: string) => void
}

export const dondeEsta = (l: Local, { zonas, ciudades }: Lugares) => {
  const z = zonas[l.zona]
  const ciudad = ciudades[z.ciudad].nombre
  return z.esBarrio && ciudad !== 'Madrid' ? `${z.nombre}, ${ciudad}` : z.nombre
}

export function Tarjeta({ l, c, extra }: { l: Local; c: Contexto; extra?: ReactNode }) {
  const ahora = c.ahora(l.lon)
  const e = estado(l.horario, ahora)
  const cierra = tope(l, nocheDe(ahora))
  const n = nivel(l)
  const b = bebida(l)
  return (
    <li className="tarjeta">
      <button onClick={() => c.abre(l.id)}>
        <Coctel tipo={l.tipo} nivel={n} />
        <span className="datos">
          <strong>{l.nombre}{c.favoritos.has(l.id) && <i className="pecado"><Icono n="corazon" lleno /></i>}{l.nuevo && <span className="etiqueta">Nuevo</span>}</strong>
          <small>{TIPO[l.tipo].uno} · {dondeEsta(l, c.lugares)}{c.yo && ` · ${distancia(metros(c.yo, [l.lon, l.lat]))}`}</small>
          {e ? <small className={e.abierto ? 'abierto' : 'cerrado'}>{fraseEstado(e, Math.floor(ahora / 1440)).corto}</small>
            : cierra ? <small>Hoy, hasta las {cierra} como mucho</small>
            : l.censo === 'cerrado' ? <small className="cerrado">Consta cerrado en el censo</small>
            : l.censo === 'baja' && <small className="cerrado">Dicen que ha cerrado</small>}
        </span>
        <span className={`precios nivel${n}`}>
          <span><small>Entrada</small>{l.precios.entrada ? <Tique p={l.precios.entrada} /> : <span className="mudo">{SIN_ENTRADA}</span>}</span>
          {b && <span><small>{b.concepto === 'copa' ? 'Copa' : b.concepto === 'coctel' ? 'Cóctel' : 'Cerveza'}</small><b>{euros(b.precio.rango)}</b></span>}
          {!cantaCopa(l) && <span><small>{l.tipo === 'cocteleria' ? 'Cóctel' : 'Copa'}</small><span className="mudo">unos {copaEstimada(l, c.conocidos).precio} €</span></span>}
        </span>
      </button>
      {extra}
    </li>
  )
}

/** Los que alguien tenía guardados y han desaparecido del mapa. */
export function Ausentes({ ids, cambios, alQuitar }: { ids: string[]; cambios: Cambios; alQuitar?: (id: string) => void }) {
  const faltan = ids.flatMap((id) => (cambios.cerrados[id] ? [{ id, c: cambios.cerrados[id] }] : []))
  if (!faltan.length) return null
  return (
    <section className="ausentes">
      <h3>En paz descansen</h3>
      <p className="nota">Han cerrado o ya no salen en ninguna fuente.</p>
      <ul>
        {faltan.map(({ id, c: [nombre, sitio, fecha] }) => (
          <li key={id}>
            <span><b>{nombre}</b><small>{sitio} · desde el {new Date(fecha).toLocaleDateString('es-ES')}</small></span>
            {alQuitar && <button className="enlace" aria-label={`Quitar ${nombre}`} onClick={() => alQuitar(id)}>Quitar</button>}
          </li>
        ))}
      </ul>
    </section>
  )
}

const TANDA = 30
/** Hasta dónde se llegó en la última lista: al volver de una ficha hacen falta las mismas tarjetas para seguir donde se estaba. */
let ultima = { de: '', tope: TANDA }

export function Lista({ locales, c, vacio }: { locales: Local[]; c: Contexto; vacio: ReactNode }) {
  const de = `${locales.length}${locales[0]?.id}`
  const [tope, setTope] = useState(ultima.de === de ? ultima.tope : TANDA)
  useEffect(() => { ultima = { de, tope } }, [de, tope])
  const fin = useRef<HTMLLIElement>(null)
  const quedan = locales.length > tope
  useEffect(() => {
    if (!quedan) return
    const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) setTope((t) => t + TANDA) }, { rootMargin: '600px' })
    o.observe(fin.current!)
    return () => o.disconnect()
  }, [quedan, tope])
  if (!locales.length) return vacio
  return (
    <ul className="lista">
      {locales.slice(0, tope).map((l) => <Tarjeta key={l.id} l={l} c={c} />)}
      {quedan && <li ref={fin} className="mas">Hay {locales.length - tope} más…</li>}
    </ul>
  )
}
