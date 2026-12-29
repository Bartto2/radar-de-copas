import { useState } from 'react'
import type { RutaCasa } from '../lib/datos'
import { euros, gasto } from '../lib/precio'
import { distancia, enlaceRuta, largo, metros, minutosAPie, ordenaCerca } from '../lib/ruta'
import { MAX_PARADAS } from '../lib/tipos'
import type { Local, Punto, Ruta } from '../lib/tipos'
import { Icono } from './Iconos'
import { Tarjeta } from './Lista'
import type { Contexto } from './Lista'
import { Seguro, Vacio, Ventana } from './Piezas'

const punto = (l: Local): Punto => [l.lon, l.lat]

/** Lo que cuesta como poco y si falta por saber el precio de alguna parada. */
function cuentas(paradas: Local[]) {
  const sabidos = paradas.map(gasto).filter((g) => g !== null)
  return { total: Math.round(sabidos.reduce((s, g) => s + g, 0)), faltan: paradas.length - sabidos.length }
}

const plural = (n: number) => `${n} ${n === 1 ? 'parada' : 'paradas'}`

function Resumen({ paradas, n }: { paradas: Local[]; n: number }) {
  if (!n) return <small>Sin paradas todavía</small>
  const m = largo(paradas.map(punto))
  const { total } = cuentas(paradas)
  return <small>{plural(n)}{m > 0 && ` · ${minutosAPie(m)} min a pie`}{total > 0 && <> · desde <b>{euros([total, total])}</b></>}</small>
}

export function Rutas({ mias, casa, busca, alAbrir, alNueva }: {
  mias: Ruta[]
  casa: RutaCasa[]
  busca: (ids: string[]) => Local[]
  alAbrir: (camino: string) => void
  alNueva: () => void
}) {
  return (
    <div className="rutas">
      <button className="boton acido" onClick={alNueva}><Icono n="mas" />Montar una ruta</button>
      {mias.length > 0 && (
        <>
          <h3>Las tuyas</h3>
          <ul className="rejilla corta">
            {mias.map((r) => <li key={r.id}><button onClick={() => alAbrir(`/rutas/${r.id}`)}><b>{r.nombre}</b><Resumen paradas={busca(r.paradas)} n={r.paradas.length} /></button></li>)}
          </ul>
        </>
      )}
      <h3>Las de la casa</h3>
      <ul className="rejilla">
        {casa.map((r) => (
          <li key={r.nombre} className="barrio">
            <button onClick={() => alAbrir(caminoRuta(r))}>
              <strong className="neon">{r.nombre}</strong>
              <em>{r.texto}</em>
              <Resumen paradas={busca(r.paradas)} n={r.paradas.length} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Una ruta entera en un enlace, para pasársela a la gente. */
export const caminoRuta = (r: Pick<Ruta, 'nombre' | 'paradas'>) => `/r/${encodeURIComponent(r.nombre)}/${r.paradas.join('.')}`

export function DetalleRuta({ ruta, mia, paradas, c, alCambiar, alBorrar, alCompartir }: {
  ruta: Ruta
  mia: boolean
  paradas: Local[]
  c: Contexto
  /** En una ruta ajena, la guarda entre las de uno. */
  alCambiar: (r: Ruta) => void
  alBorrar: () => void
  alCompartir: () => void
}) {
  const [seguro, setSeguro] = useState(false)
  const pon = (ls: Local[]) => alCambiar({ ...ruta, paradas: ls.map((l) => l.id) })
  const m = largo(paradas.map(punto))
  const { total, faltan } = cuentas(paradas)
  const corta = ordenaCerca(paradas)
  const ahorro = m - largo(corta.map(punto))
  return (
    <div className="detalle-ruta">
      {paradas.length > 0 && (
        <dl className="totales">
          <div><dt>A pie</dt><dd>{m ? `${minutosAPie(m)} min` : '—'}</dd><dd className="nota">{m ? `unos ${distancia(m * 1.3)}` : 'Hace falta otra parada'}</dd></div>
          <div><dt>Por cabeza</dt><dd>{total ? `${total} €` : '—'}</dd><dd className="nota">{faltan ? `y ${faltan === 1 ? 'falta 1' : `faltan ${faltan}`} por cantar` : 'entrada y una copa en cada uno'}</dd></div>
        </dl>
      )}
      {!paradas.length && <Vacio titulo="Ruta en dique seco" texto="Abre cualquier garito y dale a «A la ruta». Con dos ya se puede liar." />}
      <ol className="lista paradas">
        {paradas.map((l, i) => (
          <Tarjeta key={l.id} l={l} c={c} extra={
            <div className="tramo">
              <span className="numero">{i + 1}</span>
              <small>{i < paradas.length - 1 && <><Icono n="andando" />{minutosAPie(metros(punto(l), punto(paradas[i + 1])))} min hasta la siguiente</>}</small>
              {mia && (
                <>
                  <button aria-label={`Adelantar ${l.nombre}`} disabled={!i} onClick={() => pon(paradas.with(i, paradas[i - 1]).with(i - 1, l))}><Icono n="arriba" /></button>
                  <button aria-label={`Atrasar ${l.nombre}`} disabled={i === paradas.length - 1} onClick={() => pon(paradas.with(i, paradas[i + 1]).with(i + 1, l))}><Icono n="abajo" /></button>
                  <button aria-label={`Quitar ${l.nombre}`} onClick={() => pon(paradas.filter((x) => x !== l))}><Icono n="cierra" /></button>
                </>
              )}
            </div>
          } />
        ))}
      </ol>
      {mia && ahorro > 80 && (
        <button className="boton hueco" onClick={() => pon(corta)}><Icono n="andando" />Reordenar y andar {distancia(ahorro * 1.3)} menos</button>
      )}
      <div className="acciones">
        {!mia && <button className="boton acido" onClick={() => alCambiar(ruta)}><Icono n="mas" />Quedármela</button>}
        {paradas.length > 0 && (
          <a className={`boton ${mia ? 'acido' : ''}`} href={enlaceRuta(paradas)} target="_blank" rel="noreferrer">
            <Icono n="pin" /><span>Ir andando<small>Abre la ruta en Google Maps</small></span>
          </a>
        )}
        <div className="trio">
          <button className="boton" onClick={alCompartir} disabled={!paradas.length}><Icono n="comparte" />Liar a la gente</button>
          {mia && <button className="boton" onClick={() => setSeguro(true)}><Icono n="basura" />Borrar</button>}
        </div>
      </div>
      {seguro && <Seguro titulo="¿Borrar la ruta?" texto={`«${ruta.nombre}» se va para siempre. Los garitos siguen donde estaban.`} si="Sí, borrarla" alSi={alBorrar} alCerrar={() => setSeguro(false)} />}
    </div>
  )
}

/** Pone nombre a una ruta nueva o a una que ya existe. */
export function NombreRuta({ nombre, alGuardar, alCerrar }: { nombre: string; alGuardar: (n: string) => void; alCerrar: () => void }) {
  const [v, setV] = useState(nombre)
  return (
    <Ventana titulo={nombre ? 'Rebautizar la ruta' : 'Nueva ruta'} alCerrar={alCerrar}>
      <form className="una-linea" onSubmit={(e) => { e.preventDefault(); if (v.trim()) alGuardar(v.trim()) }}>
        <label>¿Cómo se va a llamar la gesta?
          <input className="campo" autoFocus maxLength={60} placeholder="Cumple de Marta: sin rehenes" value={v} onChange={(e) => setV(e.target.value)} />
        </label>
        <button className="boton acido" disabled={!v.trim()}>{nombre ? 'Guardar' : 'Crear la ruta'}</button>
      </form>
    </Ventana>
  )
}

/** Mete o saca un local de las rutas de uno. */
export function AlaRuta({ l, rutas, alCambiar, alNueva, alCerrar }: {
  l: Local
  rutas: Ruta[]
  alCambiar: (r: Ruta) => void
  alNueva: () => void
  alCerrar: () => void
}) {
  return (
    <Ventana titulo={`¿Dónde metemos ${l.nombre}?`} alCerrar={alCerrar} pie={<button className="boton acido" onClick={alCerrar}>Hecho</button>}>
      <ul className="elige-ruta">
        {rutas.map((r) => {
          const si = r.paradas.includes(l.id)
          const llena = !si && r.paradas.length >= MAX_PARADAS
          return (
            <li key={r.id}>
              <button aria-pressed={si} disabled={llena} onClick={() => alCambiar({ ...r, paradas: si ? r.paradas.filter((p) => p !== l.id) : [...r.paradas, l.id] })}>
                <span><b>{r.nombre}</b><small>{llena ? `Llena: ${MAX_PARADAS} paradas. Eso ya es peregrinar` : plural(r.paradas.length)}</small></span>
                <Icono n={si ? 'tic' : 'mas'} />
              </button>
            </li>
          )
        })}
      </ul>
      <button className="boton hueco" onClick={alNueva}><Icono n="mas" />Nueva ruta</button>
    </Ventana>
  )
}
