import { useMemo, useState } from 'react'
import type { Lugares } from '../lib/datos'
import { cuantos, nombreZonas, norma, parecido, SIN_FILTROS } from '../lib/filtros'
import type { Filtros as F } from '../lib/filtros'
import { etiqueta, SIN_ENTRADA, TIPO } from '../lib/frases'
import { COPA_NORMAL } from '../lib/precio'
import { metros } from '../lib/ruta'
import { MUSICAS, OFERTAS, TIPOS } from '../lib/tipos'
import type { Punto } from '../lib/tipos'
import { Coctel } from './Coctel'
import { Opciones, Ventana } from './Piezas'

/** Los filtros que tienen su propio botón encima del mapa. */
export const PARTES = ['entrada', 'copa', 'tipo', 'zona', 'musica'] as const
export type Parte = (typeof PARTES)[number]

const TITULO: Record<Parte, string> = {
  entrada: '¿Cuánto por entrar?', copa: '¿A cuánto la copa?', tipo: '¿Qué te pide el cuerpo?', zona: '¿Por dónde?', musica: 'Que suene…',
}
const NADA: Record<Parte, Partial<F>> = {
  entrada: { entradaMax: null }, copa: { copaMax: null }, tipo: { tipos: [] }, zona: { zonas: [] }, musica: { musica: [] },
}

/** Lo que pone en el botón: el nombre del filtro o, si está puesto, su valor. */
export function rotuloParte(p: Parte, f: F, lugares: Lugares): { texto: string; puesto: boolean } {
  const varios = (nombre: string, xs: string[], uno: (x: string) => string, plural: string) =>
    ({ texto: xs.length === 0 ? nombre : xs.length === 1 ? uno(xs[0]) : `${xs.length} ${plural}`, puesto: xs.length > 0 })
  const tope = (nombre: string, v: number | null) => ({ texto: v === null ? nombre : v === 0 ? `${nombre} gratis` : `${nombre} hasta ${v} €`, puesto: v !== null })
  switch (p) {
    case 'entrada': return tope('Entrada', f.entradaMax)
    case 'copa': return tope('Copa', f.copaMax)
    case 'tipo': return varios('Tipo', f.tipos, (t) => TIPO[t as keyof typeof TIPO].varios, 'tipos')
    case 'zona': return { texto: f.zonas.length ? nombreZonas(f.zonas, lugares) : 'Zona', puesto: f.zonas.length > 0 }
    case 'musica': return varios('Música', f.musica, etiqueta, 'músicas')
  }
}

export function Filtros({ f, alCambiar, alCerrar, alVer, hay, hayNuevos, solo, lugares, centro }: {
  f: F
  alCambiar: (f: F) => void
  alCerrar: () => void
  alVer: () => void
  /** Cuántos saldrán al cerrar, si ya se sabe. */
  hay: number | undefined
  hayNuevos: boolean
  /** Enseña solo uno de los filtros. */
  solo?: Parte
  lugares: Lugares
  centro: Punto
}) {
  const pon = (p: Partial<F>) => alCambiar({ ...f, ...p })
  const parte = (p: Parte) => !solo || solo === p
  const quitado = solo ? { ...f, ...NADA[solo] } : SIN_FILTROS
  return (
    <Ventana
      titulo={solo ? TITULO[solo] : 'Ponte exquisito'} alCerrar={alCerrar}
      pie={<>
        <button className="boton hueco" disabled={cuantos(f) === cuantos(quitado)} onClick={() => alCambiar(quitado)}>{solo ? 'Quitar' : 'Quitar todo'}</button>
        <button className="boton acido" onClick={alVer}>{hay === undefined ? 'Ver garitos' : `Ver ${hay.toLocaleString('es-ES')} ${hay === 1 ? 'garito' : 'garitos'}`}</button>
      </>}
    >
      {(f.abierto || f.tarde || f.musica.length > 0) && (
        <p className="nota">De horario y música, solo salen los garitos de los que conocemos el dato. Puede haber más.</p>
      )}
      {parte('entrada') && <>
        <Tope titulo="La entrada, como mucho" valor={f.entradaMax} min={0} max={40} paso={5} alCambiar={(entradaMax) => pon({ entradaMax })} />
        <p className="nota">Donde no sabemos la entrada pone «{SIN_ENTRADA}», y también sale.</p>
      </>}
      {parte('copa') && <>
        <Tope titulo="La copa, como mucho" valor={f.copaMax} min={4} max={20} alCambiar={(copaMax) => pon({ copaMax })} />
        <p className="nota">Donde no sabemos la copa pone «unos {COPA_NORMAL.pub} €»: la estimamos por lo que cobran sitios parecidos.</p>
      </>}
      {(solo === 'entrada' || solo === 'copa') && (
        <div className="opciones">
          <button type="button" className="ficha-opcion" aria-pressed={f.conPrecio} onClick={() => pon({ conPrecio: !f.conPrecio })}>Precio seguro</button>
        </div>
      )}
      {parte('tipo') && (
        <>
          {!solo && <h3>{TITULO.tipo}</h3>}
          <Opciones todas={TIPOS} puestas={f.tipos} alCambiar={(tipos) => pon({ tipos })} nombre={(t) => <><Coctel tipo={t} nivel={0} />{TIPO[t].varios}</>} />
        </>
      )}
      {parte('zona') && (
        <>
          {!solo && <h3>{TITULO.zona}</h3>}
          <Zonas puestas={f.zonas} lugares={lugares} centro={centro} alCambiar={(zonas) => pon({ zonas })} />
        </>
      )}
      {parte('musica') && (
        <>
          {!solo && <h3>{TITULO.musica}</h3>}
          <Opciones todas={MUSICAS} puestas={f.musica} alCambiar={(musica) => pon({ musica })} />
        </>
      )}
      {!solo && (
        <>
          <h3>Ahora mismo</h3>
          <div className="opciones">
            <button type="button" className="ficha-opcion" aria-pressed={f.abierto} onClick={() => pon({ abierto: !f.abierto, quiza: false })}>Abierto ahora</button>
            <button type="button" className="ficha-opcion" aria-pressed={f.tarde} onClick={() => pon({ tarde: !f.tarde })}>Hasta las 5</button>
            <button type="button" className="ficha-opcion" aria-pressed={f.conPrecio} onClick={() => pon({ conPrecio: !f.conPrecio })}>Precio seguro</button>
            {hayNuevos && <button type="button" className="ficha-opcion" aria-pressed={f.nuevo} onClick={() => pon({ nuevo: !f.nuevo })}>Nuevos</button>}
          </div>
          <h3>Que tenga</h3>
          <Opciones todas={OFERTAS} puestas={f.ofrece} alCambiar={(ofrece) => pon({ ofrece })} />
        </>
      )}
    </Ventana>
  )
}

/** En el extremo derecho no hay tope. */
function Tope({ titulo, valor, min, max, paso = 1, alCambiar }: {
  titulo: string; valor: number | null; min: number; max: number; paso?: number; alCambiar: (v: number | null) => void
}) {
  return (
    <label className="tope">
      <span><b>{titulo}</b><output>{valor === null ? 'Me da igual' : valor === 0 ? 'Gratis' : `${valor} €`}</output></span>
      <input
        type="range" min={min} max={max + paso} step={paso} value={valor ?? max + paso}
        onChange={(e) => alCambiar(+e.target.value > max ? null : +e.target.value)}
      />
    </label>
  )
}

const CERCANAS = 18

/** Varias a la vez: las de alrededor de lo que se mira en el mapa o las que se busquen. */
function Zonas({ puestas, lugares, centro, alCambiar }: { puestas: number[]; lugares: Lugares; centro: Punto; alCambiar: (z: number[]) => void }) {
  const [busca, setBusca] = useState('')
  // Las elegidas al abrir van delante, y luego no se mueven de sitio al tocarlas
  const [delante] = useState(puestas)
  const opciones = useMemo(() => {
    const todas = Object.values(lugares.zonas)
    const de = (i: number) => lugares.ciudades[i]
    const q = norma(busca.trim())
    if (q.length < 2) {
      const lejos = new Map(todas.map((z) => [z.i, delante.includes(z.i) ? -1 : metros(centro, z.punto)]))
      return todas.toSorted((a, b) => lejos.get(a.i)! - lejos.get(b.i)!).slice(0, CERCANAS + delante.length)
        .map((z) => ({ nombre: z.nombre, n: z.n, zonas: [z.i] }))
    }
    const ciudades = Object.values(lugares.ciudades).map((c) => ({ nombre: `${c.nombre} al completo`, n: c.n, p: parecido(c.nombre, q), i: c.i })).filter((c) => c.p)
      .map((c) => ({ ...c, zonas: todas.filter((z) => z.ciudad === c.i).map((z) => z.i) })).filter((c) => c.zonas.length > 1)
    const barrios = todas.map((z) => ({
      nombre: z.nombre === de(z.ciudad).nombre ? z.nombre : `${z.nombre} (${de(z.ciudad).nombre})`, n: z.n, zonas: [z.i],
      p: Math.max(parecido(z.nombre, q), z.oficial ? parecido(z.oficial, q) : 0),
    }))
    return [...ciudades, ...barrios].filter((o) => o.p).sort((a, b) => b.p - a.p || b.n - a.n).slice(0, CERCANAS)
  }, [busca, lugares, centro[0], centro[1], delante])
  return (
    <>
      <input className="campo" type="search" placeholder="Barrio, pueblo o ciudad" aria-label="Buscar zona" value={busca} onChange={(e) => setBusca(e.target.value)} />
      <div className="opciones">
        {opciones.map((o) => {
          const si = o.zonas.every((z) => puestas.includes(z))
          return (
            <button key={o.nombre + o.zonas[0]} type="button" className="ficha-opcion" aria-pressed={si}
              onClick={() => alCambiar(si ? puestas.filter((z) => !o.zonas.includes(z)) : [...new Set([...puestas, ...o.zonas])])}>
              {o.nombre} <small>{o.n.toLocaleString('es-ES')}</small>
            </button>
          )
        })}
      </div>
      {!opciones.length && <p className="nota">Esa zona no nos suena. ¿Seguro que no te la inventaste anoche?</p>}
    </>
  )
}
