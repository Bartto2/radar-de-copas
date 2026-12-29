import { lazy, Suspense, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { Barrios } from './componentes/Barrios'
import { Chivato } from './componentes/Chivato'
import { Coctel, Logo } from './componentes/Coctel'
import { CabeceraFicha, Ficha } from './componentes/Ficha'
import { Filtros } from './componentes/Filtros'
import { asoma, Hoja } from './componentes/Hoja'
import type { Altura } from './componentes/Hoja'
import { Icono } from './componentes/Iconos'
import type { NombreIcono } from './componentes/Iconos'
import { Ausentes, Lista } from './componentes/Lista'
import type { Contexto } from './componentes/Lista'
import type { MandoMapa } from './componentes/Mapa'
import { Vacio } from './componentes/Piezas'
import { Portero } from './componentes/Portero'
import { Ruleta } from './componentes/Ruleta'
import { AlaRuta, caminoRuta, DetalleRuta, NombreRuta, Rutas } from './componentes/Rutas'
import { Yo } from './componentes/Yo'
import { useTodo } from './lib/carga'
import type { Todo } from './lib/carga'
import { completa } from './lib/datos'
import { cuantos, norma, parecido, pasa, SIN_FILTROS } from './lib/filtros'
import { CARGA, etiqueta, fraseBarrio, PECADO, PERDON, TIPO, VACIO } from './lib/frases'
import { estado } from './lib/horario'
import { bajaGente, hayNube } from './lib/nube'
import { comparte, useAhora, useCamino, useMedia } from './lib/pantalla'
import { gasto, tienePrecio } from './lib/precio'
import { metros } from './lib/ruta'
import { TIPOS } from './lib/tipos'
import type { Local, Punto, Resumen, Ruta } from './lib/tipos'
import { useUsuario } from './lib/usuario'
import { vistaInicial } from './lib/vista'
import type { Hueco, Vista } from './lib/vista'

const Mapa = lazy(() => import('./componentes/Mapa'))

const PESTANAS: [camino: string, nombre: string, icono: NombreIcono][] = [
  ['/', 'Mapa', 'mapa'], ['/barrios', 'Barrios', 'barrios'], ['/rutas', 'Rutas', 'ruta'], ['/pecados', 'Pecados', 'corazon'], ['/yo', 'Yo', 'yo'],
]
const MUSICA_RAPIDA = ['reguetón', 'comercial', 'techno', 'house', 'rock', 'indie', 'latina', 'jazz y blues']
const PASE = 'radar-de-copas:18'
const NAV = 60
const MADRID = 0

/** Lo que queda de mapa a la vista. */
function huecoDe(ancho: boolean, conChips: boolean, altura: Altura): Hueco {
  if (ancho) return { arriba: 128, abajo: 20, izquierda: 496 }
  const arriba = conChips ? 118 : 66
  return { arriba, abajo: NAV + asoma(altura === 'alta' ? 'media' : altura, innerHeight - arriba - NAV), izquierda: 0 }
}

export default function App() {
  const { todo, error, reintenta } = useTodo()
  if (!todo) return <Espera error={error} reintenta={reintenta} />
  return <Noche todo={todo} />
}

function Espera({ error, reintenta }: { error: boolean; reintenta: () => void }) {
  const [i, setI] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setI((n) => n + 1), 1400)
    return () => clearInterval(t)
  }, [])
  return (
    <main className="espera">
      <Logo />
      <h1 className="neon">Radar de Copas</h1>
      {error ? (
        <><p>El portero no nos deja pasar. ¿Tienes cobertura?</p><button className="boton acido" onClick={reintenta}>Insistir</button></>
      ) : <p role="status">{CARGA[i % CARGA.length]}</p>}
    </main>
  )
}

type Orden = 'fama' | 'barato' | 'cerca'
type Dialogo = 'filtros' | 'chivato' | 'a-la-ruta' | 'nueva-ruta' | 'renombra' | null

function Noche({ todo }: { todo: Todo }) {
  const { lugares, fichas, entero, cambios } = todo
  const hayNuevos = Object.keys(cambios.nuevos).length > 0
  const { camino, ir, atras } = useCamino()
  const u = useUsuario()
  const ahora = useAhora()
  const ancho = useMedia('(min-width: 900px)')
  const mando = useRef<MandoMapa>(null)
  const [gente, setGente] = useState<Map<string, Resumen>>()
  const [filtros, setFiltros] = useState(SIN_FILTROS)
  const [busca, setBusca] = useState('')
  const [zona, setZona] = useState<number | null>(null)
  const [ciudad, setCiudad] = useState(MADRID)
  const [vista, setVista] = useState<Vista>(() => vistaInicial(innerWidth, innerHeight, huecoDe(ancho, true, 'baja')))
  const [yo, setYo] = useState<Punto | null>(null)
  const [orden, setOrden] = useState<Orden>('fama')
  const [altura, setAltura] = useState<Altura>('baja')
  const [dialogo, setDialogo] = useState<Dialogo>(null)
  const [aviso, setAviso] = useState<{ t: string; n: number } | null>(null)
  const [sorteo, setSorteo] = useState<{ entre: Local[]; sale: Local } | null>(null)
  const [pase, setPase] = useState(() => { try { return localStorage.getItem(PASE) === 'si' } catch { return false } })

  // Los avisos se van solos
  const avisa = useCallback((t: string) => setAviso((a) => ({ t, n: (a?.n ?? 0) + 1 })), [])
  useEffect(() => {
    if (!aviso) return
    const t = setTimeout(() => setAviso(null), 3200)
    return () => clearTimeout(t)
  }, [aviso])

  useEffect(() => { if (hayNube) bajaGente().then(setGente, () => {}) }, [])

  // ---- Datos
  const { favoritos, rutas, aportes } = u.datos
  const misFavoritos = useMemo(() => new Set(favoritos), [favoritos])
  const locales = useMemo(() => {
    const mios = new Map(aportes.map((a) => [a.local_id, a]))
    return todo.locales.map((l) => completa(l, fichas[l.id], gente?.get(l.id), mios.get(l.id)))
  }, [todo.locales, fichas, gente, aportes])
  const porId = useMemo(() => new Map(locales.map((l) => [l.id, l])), [locales])
  const deIds = useCallback((ids: string[]) => ids.flatMap((id) => porId.get(id) ?? []), [porId])

  // ---- Pantalla
  const [lugar = '', id = ''] = camino
  const elegido = lugar === 'g' ? porId.get(id) ?? null : null
  // Con una ficha abierta, detrás sigue la pantalla desde la que se abrió
  const detras = useRef<string[]>([''])
  if (lugar !== 'g') detras.current = camino
  const [fondo = '', idFondo = '', idsFondo = ''] = detras.current
  const ruta: Ruta | null = useMemo(() => {
    if (fondo === 'rutas' && idFondo) return rutas.find((r) => r.id === idFondo) ?? null
    if (fondo === 'r') return { id: '', nombre: idFondo || 'Ruta sin nombre', paradas: idsFondo.split('.').filter((x) => /^[0-9a-f]{12}$/.test(x)) }
    return null
  }, [fondo, idFondo, idsFondo, rutas])
  const paradas = useMemo(() => (ruta ? deIds(ruta.paradas) : null), [ruta, deIds])
  const pestana = fondo === 'r' ? 'rutas' : fondo
  const abre = useCallback((x: string) => ir(`/g/${x}`, location.hash.startsWith('#/g/')), [ir])
  const cierra = useCallback(() => atras('/'), [atras])

  // ---- Mapa y lista
  const pide = useDeferredValue(filtros)
  const visibles = useMemo(() => locales.filter((l) => pasa(l, pide, ahora)), [locales, pide, ahora])
  const enMapa = useMemo(
    () => (paradas ? [] : pestana === 'pecados' ? deIds(favoritos) : visibles), // las paradas de una ruta van con su número
    [paradas, pestana, deIds, favoritos, visibles],
  )
  const q = useDeferredValue(norma(busca.trim()))
  const hallado = useMemo(() => {
    if (q.length < 2) return null
    const de = <T,>(xs: T[], texto: (x: T) => string, max: number) =>
      xs.map((x) => ({ x, p: parecido(texto(x), q) })).filter((r) => r.p).sort((a, b) => b.p - a.p).slice(0, max)
    const barrios = de(lugares.zonas.filter((z) => z.esBarrio), (z) => `${z.nombre} ${z.oficial ?? ''}`.trim(), 5)
    const ciudades = de(lugares.ciudades, (c) => c.nombre, 4)
    return {
      sitios: [
        ...barrios.map(({ x, p }) => ({ p, i: x.i, barrio: true, nombre: x.nombre, de: lugares.ciudades[x.ciudad].nombre })),
        ...ciudades.map(({ x, p }) => ({ p, i: x.i, barrio: false, nombre: x.nombre, de: x.nombre === x.provincia ? 'Ciudad' : x.provincia })),
      ].sort((a, b) => b.p - a.p),
      locales: de(locales, (l) => l.nombre, 60).map((r) => r.x),
    }
  }, [q, locales, lugares])
  const lista = useMemo(() => {
    const dentro = visibles.filter(
      zona !== null ? (l) => l.zona === zona : (l) => l.lon >= vista[0] && l.lat >= vista[1] && l.lon <= vista[2] && l.lat <= vista[3],
    )
    if (orden === 'barato') {
      return dentro.filter(tienePrecio).sort((a, b) => gasto(a)! - gasto(b)!).concat(dentro.filter((l) => !tienePrecio(l)))
    }
    if (orden === 'cerca' && yo) return dentro.toSorted((a, b) => metros(yo, [a.lon, a.lat]) - metros(yo, [b.lon, b.lat]))
    const peso = (l: Local) => +(estado(l.horario, ahora(l.lon))?.abierto ?? false) * 2 + +tienePrecio(l)
    return dentro.map((l) => ({ l, p: peso(l) })).sort((a, b) => b.p - a.p).map((x) => x.l)
  }, [visibles, zona, vista, orden, yo, ahora])

  // ---- Dónde está el hueco del mapa
  const conChips = pestana === '' && !elegido
  const hueco = useRef(() => huecoDe(ancho, conChips, altura))
  hueco.current = () => huecoDe(ancho, conChips, altura)

  // Al mapa se le pide lo último que haga falta, con la hoja ya en su sitio. Si aún no ha bajado, se queda apuntado
  const pedido = useRef<((m: MandoMapa) => void) | null>(null)
  const alMapa = useCallback((f: (m: MandoMapa) => void) => {
    pedido.current = f
    setTimeout(() => {
      if (!mando.current || pedido.current !== f) return
      pedido.current = null
      f(mando.current)
    }, 30)
  }, [])
  const ponMando = useCallback((m: MandoMapa | null) => {
    mando.current = m
    if (m && pedido.current) alMapa(pedido.current)
  }, [alMapa])

  // Cada pantalla abre la hoja a su altura; al cerrar una ficha vuelve a la que tenía
  const antes = useRef<Altura | null>(null)
  useEffect(() => {
    antes.current = null
    setAltura(pestana === '' ? (zona === null ? 'baja' : 'media') : pestana === 'barrios' || pestana === 'yo' ? 'alta' : 'media')
  }, [pestana])
  const abierto = elegido?.id
  useEffect(() => {
    if (abierto) {
      antes.current ??= altura
      setAltura('media')
    } else if (antes.current) {
      setAltura(antes.current)
      antes.current = null
    }
  }, [abierto])
  useEffect(() => { if (abierto) alMapa((m) => m.ve(porId.get(abierto)!)) }, [abierto])

  const claveRuta = ruta ? ruta.id || idsFondo : ''
  useEffect(() => {
    if (paradas?.length && !abierto) alMapa((m) => m.encuadra(paradas.map((l) => [l.lon, l.lat]), 16, 74))
  }, [claveRuta, paradas?.length, abierto])

  const vaZona = useCallback((i: number) => {
    setZona(i)
    setBusca('')
    ir('/')
    setAltura('media')
    alMapa((m) => {
      const poligono = todo.barrios.features.find((f) => f.id === i)
      const puntos = poligono ? (poligono.geometry as GeoJSON.Polygon).coordinates.flat(poligono.geometry.type === 'Polygon' ? 1 : 2) as Punto[]
        : todo.locales.filter((l) => l.zona === i).map((l): Punto => [l.lon, l.lat])
      m.encuadra(puntos.length ? puntos : [lugares.zonas[i].punto], 15.5)
    })
  }, [ir, todo, lugares, alMapa])
  const vaCiudad = useCallback((i: number) => {
    setZona(null)
    setBusca('')
    ir('/')
    setAltura('baja')
    alMapa((m) => m.encuadra(lugares.zonas.filter((z) => z.ciudad === i).map((z) => z.punto), 13.4))
  }, [ir, lugares, alMapa])

  const dondeEstoy = () => {
    if (!navigator.geolocation) return avisa('Este móvil no sabe ni dónde está.')
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const aqui: Punto = [coords.longitude, coords.latitude]
        setYo(aqui)
        setZona(null)
        setOrden('cerca')
        alMapa((m) => m.encuadra([aqui], 15.5))
      },
      () => avisa('Sin permiso de ubicación no te podemos llevar a casa.'),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    )
  }

  /** Sale uno de los que se ven: mejor si está abierto y, si no, si al menos se sabe el precio. */
  const sortea = () => {
    const con = (f: (l: Local) => boolean) => { const r = lista.filter(f); return r.length > 1 ? r : null }
    const entre = con((l) => estado(l.horario, ahora(l.lon))?.abierto ?? false) ?? con(tienePrecio) ?? lista
    if (!entre.length) return avisa('Aquí no hay nada que sortear. Mueve el mapa.')
    setSorteo({ entre, sale: entre[Math.floor(Math.random() * entre.length)] })
  }

  const peca = (l: Local) => {
    const si = !misFavoritos.has(l.id)
    u.cambia({ que: 'favorito', id: l.id, si })
    avisa(si ? PECADO[favoritos.length % PECADO.length] : PERDON)
  }
  const pasalo = async (titulo: string, texto: string, a: string) => {
    if (await comparte(titulo, texto, a) === 'copiado') avisa('Enlace copiado. Suéltalo en el grupo.')
  }
  const creaRuta = (nombre: string) => {
    const nueva: Ruta = { id: crypto.randomUUID(), nombre, paradas: elegido ? [elegido.id] : [] }
    u.cambia({ que: 'ruta', ruta: nueva })
    if (elegido) setDialogo('a-la-ruta')
    else {
      setDialogo(null)
      ir(`/rutas/${nueva.id}`)
    }
  }

  const c: Contexto = { lugares, ahora, yo, favoritos: misFavoritos, abre }
  const activos = cuantos(filtros)
  const buscando = pestana === '' && !elegido && hallado
  const z = zona !== null ? lugares.zonas[zona] : null

  // ---- Lo que va en la hoja
  let cabecera, cuerpo, pantalla
  if (elegido) {
    pantalla = `g${elegido.id}`
    cabecera = <CabeceraFicha l={elegido} c={c} alPecar={() => peca(elegido)} alCerrar={cierra} />
    cuerpo = (
      <Ficha
        l={elegido} c={c} consultado={todo.consultado} vecinos={locales.filter((l) => l.zona === elegido.zona)} mio={aportes.some((a) => a.local_id === elegido.id)}
        alPecar={() => peca(elegido)} alRuta={() => setDialogo(rutas.length ? 'a-la-ruta' : 'nueva-ruta')} alChivar={() => setDialogo('chivato')}
        alCompartir={() => pasalo(elegido.nombre, `Te espero en ${elegido.nombre}. Si no vienes, lo entenderé. Mentira.`, `/g/${elegido.id}`)}
      />
    )
  } else if (lugar === 'g' && !entero) {
    pantalla = 'llega'
    cabecera = <Titulo t="Un segundo…" s="Ese garito viene de camino." />
  } else if (buscando) {
    pantalla = `busca${q}`
    const n = hallado.locales.length
    cabecera = <Titulo t={n || hallado.sitios.length ? `«${busca.trim()}»` : VACIO.busca.titulo} s={n ? `${n === 60 ? 'Más de 60' : n} garitos con ese nombre` : 'Ningún garito con ese nombre'} />
    cuerpo = (
      <>
        <ul className="sitios">
          {hallado.sitios.map((x) => (
            <li key={`${x.barrio}${x.i}`}>
              <button onClick={() => (x.barrio ? vaZona : vaCiudad)(x.i)}><Icono n={x.barrio ? 'barrios' : 'mapa'} /><b>{x.nombre}</b><small>{x.de}</small></button>
            </li>
          ))}
        </ul>
        <Lista key={q} locales={hallado.locales} c={c} vacio={hallado.sitios.length ? null : <Vacio {...VACIO.busca} />} />
        {!entero && <p className="nota centro">Aún están llegando los garitos de fuera de Madrid…</p>}
      </>
    )
  } else if (pestana === 'barrios') {
    pantalla = `barrios${ciudad}`
    cabecera = <Titulo t="¿Por dónde caes?" s="Cada barrio tiene su pecado." />
    cuerpo = <Barrios locales={visibles} lugares={lugares} ciudad={ciudad} alCiudad={setCiudad} alZona={vaZona} entero={entero} />
  } else if (ruta && paradas) {
    pantalla = `ruta${claveRuta}`
    const mia = fondo === 'rutas'
    cabecera = (
      <div className="cabecera-ficha">
        <button className="redondo" aria-label="Volver a las rutas" onClick={() => atras('/rutas')}><Icono n="atras" /></button>
        <div>
          <h2 className="neon">{ruta.nombre}</h2>
          {mia && <button className="enlace" onClick={() => setDialogo('renombra')}>Cambiar nombre</button>}
        </div>
      </div>
    )
    cuerpo = (
      <><DetalleRuta
        key={claveRuta} ruta={ruta} mia={mia} paradas={paradas} c={c}
        alCambiar={(r) => {
          if (mia) return u.cambia({ que: 'ruta', ruta: r })
          const copia = { ...r, id: crypto.randomUUID() }
          u.cambia({ que: 'ruta', ruta: copia })
          avisa('Ruta en el bote.')
          ir(`/rutas/${copia.id}`, true)
        }}
        alBorrar={() => { u.cambia({ que: 'borra-ruta', id: ruta.id }); avisa('Ruta borrada. Lo que pasó en ella, no.'); atras('/rutas') }}
        alCompartir={() => pasalo(ruta.nombre, `«${ruta.nombre}»: ${paradas.map((l) => l.nombre).join(' → ')}. ¿Te apuntas o te rajas?`, caminoRuta(ruta))}
      />
      <Ausentes ids={ruta.paradas} cambios={cambios} alQuitar={mia ? (id) => u.cambia({ que: 'ruta', ruta: { ...ruta, paradas: ruta.paradas.filter((x) => x !== id) } }) : undefined} /></>
    )
  } else if (pestana === 'rutas') {
    pantalla = 'rutas'
    cabecera = <Titulo t="Rutas" s="Para liarla con método." />
    cuerpo = <Rutas mias={rutas} casa={todo.rutas} busca={deIds} alAbrir={ir} alNueva={() => setDialogo('nueva-ruta')} />
  } else if (pestana === 'pecados') {
    pantalla = 'pecados'
    cabecera = <Titulo t="Tus pecados" s={favoritos.length ? `${favoritos.length} y subiendo` : 'Hoja en blanco'} />
    cuerpo = (
      <>
        <Lista locales={deIds(favoritos)} c={c} vacio={favoritos.length ? null : <Vacio {...VACIO.pecados}><button className="boton acido" onClick={() => ir('/')}>A pecar</button></Vacio>} />
        <Ausentes ids={favoritos} cambios={cambios} alQuitar={(id) => u.cambia({ que: 'favorito', id, si: false })} />
      </>
    )
  } else if (pestana === 'yo') {
    pantalla = 'yo'
    cabecera = <Titulo t="Tú" s="Y tus circunstancias." />
    cuerpo = <Yo u={u} nombre={(x) => porId.get(x)} abre={abre} avisa={avisa} total={todo.locales.length} consultado={todo.consultado} censo={todo.lugares.censo} cambios={cambios} />
  } else {
    pantalla = `mapa${zona}`
    const n = lista.length
    const abiertos = lista.filter((l) => estado(l.horario, ahora(l.lon))?.abierto).length
    cabecera = z ? (
      <div className="cabecera-ficha">
        <div><h2 className="neon">{z.nombre}</h2><p>{z.esBarrio || lugares.ciudades[z.ciudad].nombre !== z.nombre ? fraseBarrio(z.nombre) : lugares.ciudades[z.ciudad].provincia}</p></div>
        <button className="redondo" aria-label="Quitar el barrio" onClick={() => setZona(null)}><Icono n="cierra" /></button>
      </div>
    ) : <Titulo t={n ? `${n.toLocaleString('es-ES')} ${n === 1 ? 'garito' : 'garitos'} a la vista` : 'Nada a la vista'} s={
      (abiertos ? `${abiertos} ${abiertos === 1 ? 'abierto' : 'abiertos'} ahora mismo` : 'Los que sueltan el precio, primero') + (activos ? ` · ${activos} ${activos === 1 ? 'capricho puesto' : 'caprichos puestos'}` : '')
    } />
    cuerpo = (
      <>
        <div className="orden" role="group" aria-label="Orden">
          {z && <span>{n} {n === 1 ? 'garito' : 'garitos'}</span>}
          {([['fama', 'Mejor pinta'], ['barato', 'Más baratos'], ['cerca', 'Más cerca']] as [Orden, string][]).map(([o, t]) => (
            <button key={o} aria-pressed={orden === o} onClick={() => (o === 'cerca' && !yo ? dondeEstoy() : setOrden(o))}>{t}</button>
          ))}
        </div>
        <Lista key={`${zona}${orden}`} locales={lista} c={c} vacio={
          <Vacio {...(activos ? VACIO.filtros : VACIO.vista)}>{activos > 0 && <button className="boton acido" onClick={() => setFiltros(SIN_FILTROS)}>Quitar caprichos</button>}</Vacio>
        } />
      </>
    )
  }

  const alterna = <K extends 'tipos' | 'musica'>(k: K, v: string) =>
    setFiltros((f) => ({ ...f, [k]: (f[k] as string[]).includes(v) ? (f[k] as string[]).filter((x) => x !== v) : [...f[k], v] }))

  return (
    <main className={`app ${conChips ? 'con-chips' : ''}`}>
      <Suspense fallback={<div className="mapa" />}>
        <Mapa
          mando={ponMando} locales={enMapa} lugares={lugares} barrios={todo.barrios} elegido={elegido} zona={zona} ruta={paradas} yo={yo} ahora={ahora}
          hueco={() => hueco.current()} alLocal={abre} alZona={vaZona} alCiudad={vaCiudad} alMover={setVista}
        />
      </Suspense>

      <div className="arriba">
        <div className="barra">
          <button className="marca" aria-label="Radar de Copas: volver al mapa" onClick={() => { setZona(null); ir('/') }}><Logo /></button>
          <input
            type="search" value={busca} placeholder="Garito, barrio o ciudad" aria-label="Buscar garito, barrio o ciudad" enterKeyHint="search"
            onChange={(e) => { setBusca(e.target.value); if (pestana !== '' || elegido) ir('/'); if (e.target.value.trim().length > 1) setAltura('alta') }}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
          />
          {busca && <button className="redondo" aria-label="Borrar la búsqueda" onClick={() => { setBusca(''); setAltura('baja') }}><Icono n="cierra" /></button>}
          <button className="filtrar" aria-label={activos ? `Filtros: ${activos} puestos` : 'Filtros'} onClick={() => setDialogo('filtros')}><Icono n="filtros" />{activos > 0 && <b>{activos}</b>}</button>
        </div>
        {conChips && (
          <div className="chips">
            <button className="ficha-opcion" aria-pressed={filtros.abierto} onClick={() => setFiltros({ ...filtros, abierto: !filtros.abierto })}>Abierto ahora</button>
            <button className="ficha-opcion" aria-pressed={filtros.tarde} onClick={() => setFiltros({ ...filtros, tarde: !filtros.tarde })}>Hasta las 5</button>
            <button className="ficha-opcion" aria-pressed={filtros.conPrecio} onClick={() => setFiltros({ ...filtros, conPrecio: !filtros.conPrecio })}>Con precio</button>
            {hayNuevos && <button className="ficha-opcion" aria-pressed={filtros.nuevo} onClick={() => setFiltros({ ...filtros, nuevo: !filtros.nuevo })}>Nuevos</button>}
            {TIPOS.map((t) => <button key={t} className="ficha-opcion" aria-pressed={filtros.tipos.includes(t)} onClick={() => alterna('tipos', t)}><Coctel tipo={t} nivel={0} />{TIPO[t].varios}</button>)}
            {MUSICA_RAPIDA.map((m) => <button key={m} className="ficha-opcion" aria-pressed={filtros.musica.includes(m)} onClick={() => alterna('musica', m)}>{etiqueta(m)}</button>)}
          </div>
        )}
      </div>

      <Hoja
        altura={altura} alCambiar={setAltura} pantalla={pantalla} fija={ancho} cabecera={cabecera}
        flotante={pestana === '' && !elegido && !buscando && (
          <>
            <button className="boton acido lia" onClick={sortea}><Icono n="dado" />¿Dónde la lío?</button>
            <button className="redondo" aria-label="Ir a donde estoy" onClick={dondeEstoy}><Icono n="aqui" /></button>
          </>
        )}
      >{cuerpo}</Hoja>

      <nav className="pestanas" aria-label="Secciones">
        {PESTANAS.map(([a, nombre, icono]) => {
          const si = a === `/${pestana}`
          return (
            <button key={a} aria-current={si ? 'page' : undefined} onClick={() => {
              if (a === '/' && si && !elegido) setAltura(altura === 'baja' ? 'media' : 'baja')
              setBusca('')
              ir(a)
            }}><Icono n={icono} />{nombre}</button>
          )
        })}
      </nav>

      {aviso && <p key={aviso.n} className="toast" role="status">{aviso.t}</p>}
      {sorteo && <Ruleta {...sorteo} alAcabar={() => { setSorteo(null); abre(sorteo.sale.id) }} />}
      {!pase && <Portero alPasar={() => { try { localStorage.setItem(PASE, 'si') } catch { /* modo privado */ } setPase(true) }} />}

      {dialogo === 'filtros' && <Filtros f={filtros} alCambiar={setFiltros} hay={visibles.length} hayNuevos={hayNuevos} alCerrar={() => setDialogo(null)} />}
      {dialogo === 'chivato' && elegido && (
        <Chivato
          l={elegido} mio={aportes.find((a) => a.local_id === elegido.id)} va={u.correo ? 'publico' : hayNube ? 'espera' : 'movil'} alCerrar={() => setDialogo(null)}
          alGuardar={(aporte) => { u.cambia({ que: 'aporte', aporte }); setDialogo(null); avisa('Chivatazo recibido. Ronda moral pagada.') }}
          alBorrar={() => { u.cambia({ que: 'borra-aporte', id: elegido.id }); setDialogo(null); avisa('Aquí nadie ha dicho nada.') }}
        />
      )}
      {dialogo === 'a-la-ruta' && elegido && <AlaRuta l={elegido} rutas={rutas} alCambiar={(r) => u.cambia({ que: 'ruta', ruta: r })} alNueva={() => setDialogo('nueva-ruta')} alCerrar={() => setDialogo(null)} />}
      {dialogo === 'nueva-ruta' && <NombreRuta nombre="" alGuardar={creaRuta} alCerrar={() => setDialogo(null)} />}
      {dialogo === 'renombra' && ruta && <NombreRuta nombre={ruta.nombre} alGuardar={(nombre) => { u.cambia({ que: 'ruta', ruta: { ...ruta, nombre } }); setDialogo(null) }} alCerrar={() => setDialogo(null)} />}
    </main>
  )
}

const Titulo = ({ t, s }: { t: string; s: string }) => <div className="titulo"><h2>{t}</h2><p>{s}</p></div>
