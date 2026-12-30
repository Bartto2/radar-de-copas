import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { fraseBarrio } from '../lib/frases'
import { bebida, euros, medio, nivel } from '../lib/precio'
import type { Nivel } from '../lib/precio'
import { casi, norma } from '../lib/filtros'
import { TESTIGOS, TIPOS } from '../lib/tipos'
import type { Local, Tipo } from '../lib/tipos'
import type { Lugares } from '../lib/datos'
import { Coctel } from './Coctel'

interface Resumen {
  n: number
  tipos: Partial<Record<Tipo, number>>
  copas: number[]
  nivel: Nivel
}

/** Las ciudades con más noche salen a mano; las demás, en el desplegable. */
const A_MANO = 10

export function Barrios({ locales, lugares, ciudad, alCiudad, alZona, llegando, alQuitar }: {
  locales: Local[]
  lugares: Lugares
  ciudad: number
  alCiudad: (i: number) => void
  alZona: (i: number) => void
  /** Aviso mientras no están los locales de esa provincia. */
  llegando: ReactNode
  /** Quita los filtros, si hay alguno puesto: puede que la zona exista y no tenga nada de lo que se pide. */
  alQuitar?: () => void
}) {
  const [busca, setBusca] = useState('')
  const zonas = useMemo(() => {
    const r = new Map<number, Resumen>()
    for (const l of locales) {
      const z = r.get(l.zona) ?? { n: 0, tipos: {}, copas: [], nivel: 0 }
      z.n++
      z.tipos[l.tipo] = (z.tipos[l.tipo] ?? 0) + 1
      const b = bebida(l)
      if (b?.concepto === 'copa' && (b.precio.origen === 'guia' || (b.precio.votos ?? 0) >= TESTIGOS)) z.copas.push(medio(b.precio))
      z.nivel = Math.max(z.nivel, nivel(l)) as Nivel
      r.set(l.zona, z)
    }
    return [...r].sort((a, b) => b[1].n - a[1].n)
  }, [locales])

  const ciudades = useMemo(() => Object.values(lugares.ciudades).sort((a, b) => b.n - a.n), [lugares])
  const alfabeto = useMemo(() => ciudades.slice(A_MANO).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')), [ciudades])

  const esta = lugares.ciudades[ciudad]
  if (!esta) return llegando // se entró por un enlace a otra provincia y aún no ha llegado el índice
  const suyas = zonas.filter(([i]) => lugares.ciudades[lugares.zonas[i].ciudad].provincia === esta.provincia)
  const q = norma(busca.trim())
  const con = (vale: (texto: string, q: string) => boolean) => suyas.filter(([i]) => vale(`${lugares.zonas[i].nombre} ${lugares.zonas[i].oficial ?? ''}`, q))
  const tal = con((t) => norma(t).includes(q))
  const halladas = tal.length ? tal : con(casi)
  const dentro = halladas.filter(([i]) => lugares.zonas[i].ciudad === ciudad)
  const fuera = halladas.filter(([i]) => lugares.zonas[i].ciudad !== ciudad)

  return (
    <div className="barrios">
      <div className="ciudades" data-deslizable>
        {ciudades.slice(0, A_MANO).map((c) => (
          <button key={c.i} className="ficha-opcion" aria-pressed={c.i === ciudad} onClick={() => alCiudad(c.i)}>{c.nombre}</button>
        ))}
        {alfabeto.length > 0 && (
          <select aria-label="Otra ciudad" className="ficha-opcion" value={alfabeto.some((c) => c.i === ciudad) ? ciudad : ''} onChange={(e) => alCiudad(+e.target.value)}>
            <option value="" disabled>Otra ciudad…</option>
            {alfabeto.map((c) => <option key={c.i} value={c.i}>{c.nombre}{c.nombre !== c.provincia && ` (${c.provincia})`}</option>)}
          </select>
        )}
      </div>
      <input className="campo" type="search" placeholder={`Busca un barrio de ${esta.nombre}`} aria-label="Buscar barrio" value={busca} onChange={(e) => setBusca(e.target.value)} />
      <ul className="rejilla">{dentro.map(([i, z]) => <Barrio key={i} i={i} z={z} lugares={lugares} alZona={alZona} />)}</ul>
      {fuera.length > 0 && (
        <>
          <h3>{esta.nombre === 'Madrid' ? 'Más allá de la M-40' : `Por la provincia de ${esta.provincia}`}</h3>
          <ul className="rejilla corta">
            {fuera.map(([i, z]) => (
              <li key={i}><button onClick={() => alZona(i)}><b>{lugares.zonas[i].nombre}</b><small>{z.n} {z.n === 1 ? 'garito' : 'garitos'}</small></button></li>
            ))}
          </ul>
        </>
      )}
      {llegando || (!dentro.length && !fuera.length && (alQuitar ? (
        <div className="vacio"><p>Por ahí no hay nada con los filtros que has puesto.</p><button className="boton hueco" onClick={alQuitar}>Quitar filtros</button></div>
      ) : <p className="nota">Ese barrio no nos suena. ¿Seguro que no te lo inventaste anoche?</p>))}
    </div>
  )
}

function Barrio({ i, z, lugares, alZona }: { i: number; z: Resumen; lugares: Lugares; alZona: (i: number) => void }) {
  const { nombre, oficial } = lugares.zonas[i]
  const copas = z.copas.toSorted((a, b) => a - b)
  return (
    <li className="barrio">
      <button onClick={() => alZona(i)}>
        <strong className="neon">{nombre}</strong>
        <em>{fraseBarrio(nombre)}</em>
        <span className="tropa">
          {TIPOS.filter((t) => z.tipos[t]).map((t) => <span key={t}><Coctel tipo={t} nivel={z.nivel ? 2 : 0} />{z.tipos[t]}</span>)}
        </span>
        <small>
          {z.n} {z.n === 1 ? 'garito' : 'garitos'}
          {copas.length > 0 && <> · copa <b>{euros([Math.round(copas[0]), Math.round(copas.at(-1)!)])}</b></>}
          {oficial && <> · oficialmente, {oficial}</>}
        </small>
      </button>
    </li>
  )
}
