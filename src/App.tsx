import { LOCAL } from '../api/dominio/reglas.ts'
import { lazy, Suspense, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { Barrios } from './componentes/Barrios'
import { Chivato } from './componentes/Chivato'
import { Logo } from './componentes/Coctel'
import { CabeceraFicha, Ficha } from './componentes/Ficha'
import { Filtros, PARTES, rotuloParte } from './componentes/Filtros'
import type { Parte } from './componentes/Filtros'
import { asoma, Hoja } from './componentes/Hoja'
import type { Altura } from './componentes/Hoja'
import { Icono } from './componentes/Iconos'
import type { NombreIcono } from './componentes/Iconos'
import { Ausentes, Lista } from './componentes/Lista'
import type { Contexto } from './componentes/Lista'
import type { MandoMapa } from './componentes/Mapa'
import { Red, Vacio } from './componentes/Piezas'
import { Portero } from './componentes/Portero'
import { Ruleta } from './componentes/Ruleta'
import { AlaRuta, caminoRuta, DetalleRuta, NombreRuta, Rutas } from './componentes/Rutas'
import { Yo } from './componentes/Yo'
import { usePorProvincia, useTodo } from './lib/carga'
import type { Todo } from './lib/carga'
import { codigoDe, completa, provinciaDe, TODAS } from './lib/datos'
import { casi, cuantos, nombreZonas, norma, parecido, pasa, porCerca, seSabe, SIN_FILTROS } from './lib/filtros'
import { CARGA, etiqueta, fraseBarrio, fraseEstado, PECADO, PERDON, TAMBIEN, VACIO } from './lib/frases'
import { estado, nocheDe, podria } from './lib/horario'
import { avisaDe, bajaGente } from './lib/nube'
import { comparte, useAhora, useCamino, useMedia } from './lib/pantalla'
import { gastoEstimado, tienePrecio } from './lib/precio'
import { distancia, metros } from './lib/ruta'
import { MAX_PARADAS, MUSICAS, OFERTAS } from './lib/tipos'
import type { Local, Punto, Ruta } from './lib/tipos'
import { useUsuario } from './lib/usuario'
import { vistaInicial } from './lib/vista'
import type { Hueco, Vista } from './lib/vista'

const Mapa = lazy(() => import('./componentes/Mapa'))

const PESTANAS: [camino: string, nombre: string, icono: NombreIcono][] = [
  ['/', 'Mapa', 'mapa'], ['/barrios', 'Barrios', 'barrios'], ['/rutas', 'Rutas', 'ruta'], ['/pecados', 'Pecados', 'corazon'], ['/yo', 'Yo', 'yo'],
]
const PASE = 'radar-de-copas:18'
const NAV = 60
const MADRID = 28000
/** Desde este zoom se bajan los locales de lo que se ve. Más lejos bastan los recuentos, salvo que haya filtros. */
const CERCA = 9
const CIUDADES = 40
/** El de Madrid. Para saber qué noche es, la hora de menos de Canarias da igual. */
const MERIDIANO = -3.7
/** Más lejos de esto, en metros, ya no es «cerca». */
const ALCANCE = 60_000

/** Lo que queda de mapa a la vista. */
function huecoDe(ancho: boolean, conChips: boolean, altura: Altura): Hueco {
  if (ancho) return { arriba: 128, abajo: 20, izquierda: 496 }
  const arriba = conChips ? 118 : 66
  return { arriba, abajo: NAV + asoma(altura === 'alta' ? 'media' : altura, innerHeight - arriba - NAV), izquierda: 0 }
}

export default function App() {
  const todo = useTodo()
  if (!todo.locales.length) return <Espera error={todo.fallan.length > 0} reintenta={todo.reintenta} />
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

const CHIVATAZO = {
  publico: 'Chivatazo recibido. Ronda moral pagada.',
  espera: 'Guardado, pero solo lo ves tú. Entra en «Yo» y lo contamos.',
  movil: 'Guardado en este móvil. De momento solo lo ves tú.',
}

type Orden = 'fama' | 'barato' | 'cerca'
type Dialogo = 'filtros' | Parte | 'chivato' | 'chivato-musica' | 'a-la-ruta' | 'nueva-ruta' | 'renombra' | null

/** Ids de los que cumplen algo. Mientras no cambie ninguno es el mismo conjunto: así no se repinta el mapa cada minuto. */
function useConjunto(locales: Local[], cumple: (l: Local) => boolean): Set<string> {
  const previo = useRef(new Set<string>())
  return useMemo(() => {
    const s = new Set(locales.filter(cumple).map((l) => l.id))
    const igual = s.size === previo.current.size && [...s].every((id) => previo.current.has(id))
    return igual ? previo.current : (previo.current = s)
  }, [locales, cumple])
}

function Noche({ todo }: { todo: Todo }) {
  const { lugares, fichas, espana, cambios, pide: pideProvincias, pidePoligonos } = todo
  const hayNuevos = Object.keys(cambios.nuevos).length > 0
  const { camino, ir, atras } = useCamino()
  const u = useUsuario()
  const ahora = useAhora()
  const ancho = useMedia('(min-width: 900px)')
  const mando = useRef<MandoMapa>(null)
  const { hay: gente, pide: pideGente } = usePorProvincia(bajaGente)
  const [filtros, setFiltros] = useState(SIN_FILTROS)
  const [busca, setBusca] = useState('')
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

  // ---- Datos
  const { favoritos, rutas, aportes } = u.datos
  const misFavoritos = useMemo(() => new Set(favoritos), [favoritos])
  /** Los que tienen precio de una guía: con ellos se compara lo que dice uno solo y se estima lo que no se sabe. */
  const conocidos = useMemo(() => todo.locales.flatMap((l) => (fichas[l.id]?.precios ? completa(l, fichas[l.id]) : [])), [todo.locales, fichas])
  const locales = useMemo(() => {
    const mios = new Map(aportes.map((a) => [a.local_id, a]))
    return todo.locales.map((l) => completa(l, fichas[l.id], gente[provinciaDe(l.id)]?.get(l.id), mios.get(l.id), conocidos))
  }, [todo.locales, fichas, gente, aportes, conocidos])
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
    // La de un enlace la puede haber escrito cualquiera
    if (fondo === 'r') return { id: '', nombre: idFondo.trim().slice(0, 60) || 'Ruta sin nombre', paradas: [...new Set(idsFondo.split('.'))].filter((x) => LOCAL.test(x)).slice(0, MAX_PARADAS) }
    return null
  }, [fondo, idFondo, idsFondo, rutas])
  const paradas = useMemo(() => (ruta ? deIds(ruta.paradas) : null), [ruta, deIds])
  const abiertos = useConjunto(locales, useCallback((l) => estado(l.horario, ahora(l.lon))?.abierto ?? false, [ahora]))
  const dudosos = useConjunto(locales, useCallback((l) => podria(l, ahora(l.lon)), [ahora]))
  const pestana = fondo === 'r' ? 'rutas' : fondo
  const abre = useCallback((x: string) => ir(`/g/${x}`, location.hash.startsWith('#/g/')), [ir])
  const cierra = useCallback(() => atras('/'), [atras])

  // ---- Mapa y lista: primero lo que cumple los filtros, luego lo que está abierto y por último la zona
  const pide = useDeferredValue(filtros)
  const noche = nocheDe(ahora(MERIDIANO))
  const valen = useMemo(() => (cuantos({ ...pide, abierto: false, zonas: [] }) ? locales.filter((l) => pasa(l, pide, noche, conocidos)) : locales), [locales, pide, noche, conocidos])
  const deAhora = useMemo(
    () => (pide.abierto ? valen.filter((l) => abiertos.has(l.id) || (pide.quiza && dudosos.has(l.id))) : valen),
    [valen, pide.abierto, pide.quiza, abiertos, dudosos],
  )
  const visibles = useMemo(() => (pide.zonas.length ? deAhora.filter((l) => pide.zonas.includes(l.zona)) : deAhora), [deAhora, pide.zonas])
  const centro: Punto = [(vista[0] + vista[2]) / 2, (vista[1] + vista[3]) / 2]
  const enVista = useCallback((l: Local) => l.lon >= vista[0] && l.lat >= vista[1] && l.lon <= vista[2] && l.lat <= vista[3], [vista])

  const activos = cuantos(filtros)
  const lejos = vista[4] < CERCA && !activos
  /** Provincias que asoman por la vista. */
  const cruzan = useMemo(() => {
    if (!espana) return Object.keys(todo.hay)
    return espana.provincias.filter(({ caja: [o, s, e, n] }) => o <= vista[2] && s <= vista[3] && e >= vista[0] && n >= vista[1]).map((p) => p.codigo)
  }, [espana, todo.hay, vista])
  const cerca = vista[4] < CERCA ? '' : cruzan.join()
  const enMapa = useMemo(() => {
    if (paradas) return [] // van con su número
    if (pestana === 'pecados') return deIds(favoritos)
    const si = new Set(cerca.split(','))
    return visibles.filter((l) => si.has(provinciaDe(l.id)))
  }, [paradas, pestana, deIds, favoritos, visibles, cerca])
  /** Cuántos hay en cada zona. Sin nada filtrado lo dice el índice, aunque sus locales no hayan bajado. */
  const recuento = useMemo(() => {
    const n = new Map<number, number>()
    if (paradas) return n
    if (pestana !== 'pecados' && deAhora === locales) for (const z of Object.values(lugares.zonas)) n.set(z.i, z.n)
    else for (const l of pestana === 'pecados' ? enMapa : deAhora) n.set(l.zona, (n.get(l.zona) ?? 0) + 1)
    return n
  }, [paradas, pestana, deAhora, locales, lugares, enMapa])

  const q = useDeferredValue(norma(busca.trim()))
  const hallado = useMemo(() => {
    if (q.length < 2) return null
    const de = <T,>(xs: T[], texto: (x: T) => string, max: number, m: (x: T) => number, p = (t: string) => parecido(t, q)) =>
      xs.map((x) => ({ x, p: p(texto(x)), m: 0 })).filter((r) => r.p).map((r) => ({ ...r, m: m(r.x) })).sort(porCerca).slice(0, max)
    // Alcalá de Henares antes que Alcalá del Júcar: primero lo de por aquí y, de lo de lejos, lo que más garitos tiene
    const lejania = ({ punto, n }: { punto: Punto; n: number }) => { const m = metros(yo ?? centro, punto); return m < 30_000 ? m : 30_000 + 1e6 / n }
    const barrios = de(Object.values(lugares.zonas).filter((z) => z.esBarrio), (z) => `${z.nombre} ${z.oficial ?? ''}`.trim(), 5, lejania)
    let ciudades = de(Object.values(lugares.ciudades), (c) => c.nombre, 4, lejania)
    const garitos = (p?: (t: string) => number) => de(locales, (l) => l.nombre, 60, (l) => metros(yo ?? centro, [l.lon, l.lat]), p).map((r) => r.x)
    let suyos = garitos()
    const torpe = (t: string) => +casi(t, q)
    if (!barrios.length && !ciudades.length) {
      if (!suyos.some((l) => parecido(l.nombre, q) > 2)) ciudades = de(Object.values(lugares.ciudades), (c) => c.nombre, 2, lejania, torpe)
      if (!suyos.length) suyos = garitos(torpe)
    }
    return {
      musica: q.length > 2 ? MUSICAS.filter((m) => parecido(`${m} ${TAMBIEN[m] ?? ''}`, q) > 1) : [],
      ofrece: q.length > 2 ? OFERTAS.filter((o) => parecido(o, q) > 1) : [],
      sitios: [
        ...barrios.map(({ x, p }) => ({ p, i: x.i, barrio: true, nombre: x.nombre, de: lugares.ciudades[x.ciudad].nombre })),
        ...ciudades.map(({ x, p }) => ({ p, i: x.i, barrio: false, nombre: x.nombre, de: x.nombre === x.provincia ? 'Ciudad' : x.provincia })),
      ].sort((a, b) => b.p - a.p),
      locales: suyos,
    }
  }, [q, locales, lugares, yo])

  /** Las provincias de lo que se está viendo. Para buscar hacen falta todas. */
  const seVen = useMemo(() => {
    const ids = lugar === 'g' ? [id] : ruta ? ruta.paradas : pestana === 'pecados' ? favoritos
      : pestana === 'rutas' ? rutas.flatMap((r) => r.paradas) : pestana === 'yo' ? aportes.map((a) => a.local_id) : []
    const codigos = [
      ...ids.map(provinciaDe), ...filtros.zonas.map(codigoDe), ...(pestana === 'barrios' ? [codigoDe(ciudad)] : []), ...(pestana === '' && !lejos ? cruzan : []),
    ]
    return [...new Set(codigos)].filter((c) => TODAS.includes(c)).join()
  }, [lugar, id, ruta, pestana, favoritos, rutas, aportes, filtros.zonas, ciudad, lejos, cruzan])
  const hacenFalta = q.length > 1 ? TODAS.join() : seVen
  useEffect(() => { if (hacenFalta) pideProvincias(hacenFalta.split(',')) }, [hacenFalta, pideProvincias, todo.intento])
  useEffect(() => { if (seVen) pideGente(seVen.split(',')) }, [seVen, pideGente, todo.intento])
  useEffect(() => { if (cerca) pidePoligonos(cerca.split(',')) }, [cerca, pidePoligonos, todo.intento])
  const faltan = hacenFalta.split(',').filter((x) => x && !(x in todo.hay))
  const llegando = (faltan.length > 0 || !espana) && <Llegando falla={faltan.some((x) => todo.fallan.includes(x))} reintenta={todo.reintenta} />

  const lista = useMemo(() => {
    if (lejos) return []
    const muerto = (l: Local) => +(l.censo === 'cerrado' || l.censo === 'baja') // quizá: van los últimos
    const dentro = pide.zonas.length ? visibles : visibles.filter(enVista)
    if (orden === 'barato') {
      return dentro.map((l) => ({ l, g: gastoEstimado(l, conocidos) }))
        .sort((a, b) => muerto(a.l) - muerto(b.l) || a.g - b.g || +tienePrecio(b.l) - +tienePrecio(a.l)).map((x) => x.l)
    }
    if (orden === 'cerca' && yo) return dentro.toSorted((a, b) => muerto(a) - muerto(b) || metros(yo, [a.lon, a.lat]) - metros(yo, [b.lon, b.lat]))
    const peso = (l: Local) => +seSabe(l, pide) * 4 + +abiertos.has(l.id) * 2 + +tienePrecio(l) - muerto(l) // lo seguro, antes que lo estimado
    return dentro.map((l) => ({ l, p: peso(l) })).sort((a, b) => b.p - a.p).map((x) => x.l)
  }, [lejos, visibles, pide, enVista, orden, yo, abiertos, conocidos])
  /** Lo que se ve en el mapa, aunque haya una zona elegida. */
  const aqui = useMemo(() => valen.filter(enVista), [valen, enVista])
  const abiertosAqui = useMemo(() => aqui.filter((l) => abiertos.has(l.id)).length, [aqui, abiertos])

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

  // Al bajar la hoja asoma más mapa. Al subirla no se quita nada: la lista es la de lo que se estaba mirando
  useEffect(() => { if (altura === 'baja') mando.current?.mira() }, [altura])

  // Cada pantalla abre la hoja a su altura; al cerrar una ficha vuelve a la que tenía
  const antes = useRef<Altura | null>(null)
  useEffect(() => {
    antes.current = null
    setAltura(busca.trim().length > 1 ? 'alta' : pestana === '' ? (filtros.zonas.length || filtros.abierto ? 'media' : 'baja') : pestana === 'barrios' || pestana === 'yo' ? 'alta' : 'media')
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
  // Lo que ya se veía se mira y se vuelve: si no, la lista se quedaría en los cuatro de al lado
  useEffect(() => {
    if (abierto) {
      const l = porId.get(abierto)!
      alMapa((m) => m.ve(l, pestana === '' && !hallado && enVista(l)))
    } else if (!pedido.current) alMapa((m) => m.vuelve())
  }, [abierto])

  const claveRuta = ruta ? ruta.id || idsFondo : ''
  useEffect(() => {
    if (paradas?.length && !abierto) alMapa((m) => m.encuadra(paradas.map((l) => [l.lon, l.lat]), 16, 74))
  }, [claveRuta, paradas?.length, abierto])

  const sinZona = useCallback(() => setFiltros((f) => (f.zonas.length ? { ...f, zonas: [] } : f)), [])
  const vaZona = useCallback((i: number) => {
    setFiltros((f) => ({ ...f, zonas: [i] }))
    setBusca('')
    ir('/')
    setAltura('media')
  }, [ir])
  const vaCiudad = useCallback((i: number) => {
    sinZona()
    setBusca('')
    ir('/')
    setAltura('baja')
    // Alrededor de la zona con más noche, hasta juntar cuatro de cada cinco garitos: con las afueras se quedaría lejísimos
    const zonas = Object.values(lugares.zonas).filter((z) => z.ciudad === i).sort((a, b) => b.n - a.n)
    let quedan = lugares.ciudades[i].n * 0.8
    const juntas = zonas.toSorted((a, b) => metros(zonas[0].punto, a.punto) - metros(zonas[0].punto, b.punto)).filter((z) => { const cabe = quedan > 0; quedan -= z.n; return cabe })
    alMapa((m) => m.encuadra(juntas.map((z) => z.punto), 13.4))
  }, [ir, lugares, alMapa, sinZona])
  const encuadraZonas = () => alMapa((m) => {
    const puntos = filtros.zonas.flatMap((i): Punto[] => {
      const g = todo.barrios.find((f) => f.id === i)?.geometry as GeoJSON.Polygon | GeoJSON.MultiPolygon | undefined
      if (g) return (g.type === 'Polygon' ? g.coordinates : g.coordinates.flat()).flat() as Punto[]
      return todo.locales.filter((l) => l.zona === i).map((l) => [l.lon, l.lat])
    })
    m.encuadra(puntos.length ? puntos : filtros.zonas.map((i) => lugares.zonas[i].punto), 15.5)
  })
  // El mapa va a las zonas elegidas, se elijan donde se elijan
  useEffect(() => { if (filtros.zonas.length) encuadraZonas() }, [filtros.zonas])

  /** Lo que está abierto ahora en lo que se ve del mapa. */
  const alternaAbiertos = () => {
    setFiltros((f) => (f.abierto ? { ...f, abierto: false, quiza: false } : { ...f, abierto: true, zonas: [] }))
    setAltura(filtros.abierto ? 'baja' : 'media')
  }

  const dondeEstoy = () => {
    if (!navigator.geolocation) return avisa('Este móvil no sabe ni dónde está.')
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const aqui: Punto = [coords.longitude, coords.latitude]
        if (espana && !espana.provincias.some(({ caja: [o, s, e, n] }) => o <= aqui[0] && s <= aqui[1] && e >= aqui[0] && n >= aqui[1])) {
          return avisa('Estás fuera de España y ahí no conocemos a nadie. Te esperamos aquí.')
        }
        setYo(aqui)
        sinZona()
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
    const entre = con((l) => abiertos.has(l.id)) ?? con(tienePrecio) ?? lista
    if (!entre.length) return avisa(lejos ? 'Acércate a una ciudad y lo sorteamos.' : 'Aquí no hay nada que sortear. Mueve el mapa.')
    setSorteo({ entre, sale: entre[Math.floor(Math.random() * entre.length)] })
  }

  const peca = (l: Local) => {
    const si = !misFavoritos.has(l.id)
    u.cambia({ que: 'favorito', id: l.id, si })
    avisa(si ? PECADO[favoritos.length % PECADO.length] : PERDON)
  }
  const denuncia = async (l: string) => {
    if (!u.yo) { ir('/yo'); return avisa('Entra en tu cuenta y nos lo cuentas.') }
    avisa(await avisaDe(l).then(() => 'Apuntado. Si más gente avisa, se esconde hasta que lo miremos.', () => 'No se ha podido avisar. Prueba dentro de un rato.'))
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

  // Antes de chivarse hay que saber si hay cuentas
  const { yo: cuenta, accesos, mira } = u
  useEffect(() => { if (dialogo?.startsWith('chivato') && !cuenta && !accesos) mira().catch(() => {}) }, [dialogo, cuenta, accesos, mira])

  const c: Contexto = { lugares, ahora, yo, favoritos: misFavoritos, conocidos, abre }
  const buscando = pestana === '' && !elegido && hallado
  const va = u.yo ? 'publico' : accesos?.length ? 'espera' : 'movil'

  // En Android, el botón atrás primero recoge la búsqueda y la hoja, y solo después sale de la app. Los diálogos ya lo hacen solos
  const recogible = pestana === '' && !elegido && !ancho && !dialogo && (altura !== 'baja' || busca !== '')
  useEffect(() => {
    if (!recogible || !('CloseWatcher' in window)) return
    const w = new CloseWatcher()
    w.onclose = () => { setBusca(''); setAltura('baja') }
    return () => w.destroy()
  }, [recogible])
  const solo = PARTES.find((p) => p === dialogo)

  // ---- Lo que va en la hoja
  let cabecera, cuerpo, pantalla
  if (elegido) {
    pantalla = `g${elegido.id}`
    cabecera = <CabeceraFicha l={elegido} c={c} alPecar={() => peca(elegido)} alCerrar={cierra} />
    cuerpo = (
      <Ficha
        key={elegido.id} l={elegido} c={c} consultado={espana?.consultado} mio={aportes.find((a) => a.local_id === elegido.id)} soloMio={!u.yo}
        alPecar={() => peca(elegido)} alRuta={() => setDialogo(rutas.length ? 'a-la-ruta' : 'nueva-ruta')} alChivar={() => setDialogo('chivato')} alSonar={() => setDialogo('chivato-musica')}
        alAvisar={gente[provinciaDe(elegido.id)]?.has(elegido.id) ? () => denuncia(elegido.id) : undefined}
        alCompartir={() => pasalo(elegido.nombre, `Te espero en ${elegido.nombre}. Si no vienes, lo entenderé. Mentira.`, `/g/${elegido.id}`)}
      />
    )
  } else if ((lugar === 'g' || ruta) && faltan.length) {
    // Una ruta a medias no se enseña: al reordenarla se perderían las paradas que faltan
    pantalla = 'llega'
    cabecera = <Titulo t="Un segundo…" s={ruta && lugar !== 'g' ? 'La ruta viene de camino.' : 'Ese garito viene de camino.'} />
    cuerpo = llegando
  } else if (buscando) {
    pantalla = `busca${q}`
    const n = hallado.locales.length
    const filtra = (f: Partial<typeof filtros>) => { setFiltros({ ...SIN_FILTROS, ...f }); setBusca(''); setAltura('media') }
    const estilos = [...hallado.musica.map((x) => ({ x, de: 'Música', f: { musica: [x] } })), ...hallado.ofrece.map((x) => ({ x, de: 'Lo que ofrece', f: { ofrece: [x] } }))]
    const algo = n + hallado.sitios.length + estilos.length > 0
    cabecera = <Titulo t={algo ? `«${busca.trim()}»` : VACIO.busca.titulo} s={n ? `${n === 60 ? 'Más de 60' : n} ${n === 1 ? 'garito' : 'garitos'} con ese nombre` : 'Ningún garito con ese nombre'} />
    cuerpo = (
      <>
        <ul className="sitios">
          {estilos.map(({ x, de, f }) => (
            <li key={x}><button onClick={() => filtra(f)}><Icono n="filtros" /><b>{etiqueta(x)}</b><small>{de}</small></button></li>
          ))}
          {hallado.sitios.map((x) => (
            <li key={`${x.barrio}${x.i}`}>
              <button onClick={() => (x.barrio ? vaZona : vaCiudad)(x.i)}><Icono n={x.barrio ? 'barrios' : 'mapa'} /><b>{x.nombre}</b><small>{x.de}</small></button>
            </li>
          ))}
        </ul>
        <Lista key={q} locales={hallado.locales} c={c} vacio={algo ? null : <Vacio {...VACIO.busca} />} />
        {llegando}
      </>
    )
  } else if (pestana === 'barrios') {
    pantalla = `barrios${ciudad}`
    cabecera = <Titulo t="¿Por dónde caes?" s="Cada barrio tiene su pecado." />
    cuerpo = <Barrios locales={deAhora} lugares={lugares} ciudad={ciudad} alCiudad={setCiudad} alZona={vaZona} llegando={llegando} alQuitar={deAhora === locales ? undefined : () => setFiltros(SIN_FILTROS)} />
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
    cuerpo = <Rutas mias={rutas} casa={espana?.rutas ?? []} busca={deIds} alAbrir={ir} alNueva={() => setDialogo('nueva-ruta')} />
  } else if (pestana === 'pecados') {
    pantalla = 'pecados'
    cabecera = <Titulo t="Tus pecados" s={favoritos.length ? `${favoritos.length} y subiendo` : 'Hoja en blanco'} />
    cuerpo = (
      <>
        <Lista locales={deIds(favoritos)} c={c} vacio={favoritos.length ? null : <Vacio {...VACIO.pecados}><button className="boton acido" onClick={() => ir('/')}>A pecar</button></Vacio>} />
        {llegando}
        <Ausentes ids={favoritos} cambios={cambios} alQuitar={(id) => u.cambia({ que: 'favorito', id, si: false })} />
      </>
    )
  } else if (pestana === 'yo') {
    pantalla = 'yo'
    cabecera = <Titulo t="Tú" s="Y tus circunstancias." />
    cuerpo = <Yo u={u} nombre={(x) => porId.get(x)} abre={abre} avisa={avisa} espana={espana} cambios={cambios} />
  } else {
    pantalla = `mapa${filtros.zonas}`
    const n = lista.length
    const num = (v: number, uno: string, varios: string) => `${v.toLocaleString('es-ES')} ${v === 1 ? uno : varios}`
    const abiertas = lista.filter((l) => abiertos.has(l.id)).length
    const caprichos = activos ? ` · ${num(activos, 'capricho puesto', 'caprichos puestos')}` : ''
    if (filtros.zonas.length) {
      const [z] = filtros.zonas.map((i) => lugares.zonas[i])
      cabecera = (
        <div className="cabecera-ficha">
          <div>
            <h2 className="neon">{nombreZonas(filtros.zonas, lugares)}</h2>
            <p>{filtros.zonas.length > 1 ? 'La noche es larga y las piernas aguantan.' : z.esBarrio || lugares.ciudades[z.ciudad].nombre !== z.nombre ? fraseBarrio(z.nombre) : lugares.ciudades[z.ciudad].provincia}</p>
          </div>
          <button className="redondo" aria-label="Quitar la zona" onClick={sinZona}><Icono n="cierra" /></button>
        </div>
      )
    } else if (filtros.abierto) {
      cabecera = <Titulo t={n ? `${num(n, filtros.quiza ? 'garito' : 'abierto', filtros.quiza ? 'garitos' : 'abiertos')} por aquí` : 'Por aquí, todo cerrado'} s={
        (filtros.quiza ? 'Abiertos o sin horario confirmado' : n ? 'Ahora mismo y con horario confirmado' : 'Que se sepa.') + (activos > 1 ? caprichos : '')
      } />
    } else if (lejos) {
      cabecera = <Titulo t={`${num(espana?.total ?? 0, 'garito', 'garitos')} en España`} s="Acércate o elige ciudad" />
    } else {
      cabecera = <Titulo t={n ? `${num(n, 'garito', 'garitos')} a la vista` : 'Nada a la vista'} s={
        (abiertas ? `${num(abiertas, 'abierto', 'abiertos')} ahora mismo` : n ? (orden === 'fama' && tienePrecio(lista[0]) ? 'Los que sueltan el precio, primero' : 'A ver quién cae hoy') : 'Mueve el mapa o quita algún capricho') + caprichos
      } />
    }
    // Los que podrían estar abiertos y no salen porque nadie ha confirmado su horario
    const donde = filtros.abierto ? (filtros.zonas.length ? valen.filter((l) => filtros.zonas.includes(l.zona)) : aqui) : []
    const quizas = donde.filter((l) => dudosos.has(l.id)).length
    const proximo = n ? null : donde.flatMap((l) => {
      const e = estado(l.horario, ahora(l.lon))
      return e && !e.abierto ? [{ l, e }] : []
    }).sort((a, b) => a.e.faltan - b.e.faltan)[0]
    const deLado = n || filtros.zonas.length ? [] : deAhora.map((l) => ({ l, m: metros(centro, [l.lon, l.lat]) })).filter((x) => x.m < ALCANCE).sort((a, b) => a.m - b.m).slice(0, 5)
    cuerpo = lejos ? (
      <ul className="sitios">
        {Object.values(lugares.ciudades).filter(({ punto: [lon, lat] }) => enVista({ lon, lat } as Local)).sort((a, b) => b.n - a.n).slice(0, CIUDADES).map((x) => (
          <li key={x.i}><button onClick={() => vaCiudad(x.i)}><Icono n="mapa" /><b>{x.nombre}</b><small>{num(x.n, 'garito', 'garitos')}</small></button></li>
        ))}
      </ul>
    ) : (
      <>
        <div className="orden" role="group" aria-label="Orden">
          {filtros.zonas.length > 0 && <span>{num(n, 'garito', 'garitos')}</span>}
          {([['fama', 'Mejor pinta'], ['barato', 'Más baratos'], ['cerca', 'Más cerca']] as [Orden, string][]).map(([o, t]) => (
            <button key={o} aria-pressed={orden === o} onClick={() => (o === 'cerca' && !yo ? dondeEstoy() : setOrden(o))}>{t}</button>
          ))}
        </div>
        {quizas > 0 && (
          <p className="nota">
            {filtros.quiza ? `De ${num(quizas, 'garito no sabemos su horario: llama antes.', 'garitos no sabemos el horario: llama antes.')}`
              : `Hay ${num(quizas, 'garito más', 'garitos más')} sin horario confirmado.`}{' '}
            <button className="enlace" onClick={() => setFiltros({ ...filtros, quiza: !filtros.quiza })}>{filtros.quiza ? 'Solo los seguros' : 'Enséñamelos también'}</button>
          </p>
        )}
        <Lista key={`${filtros.zonas}${orden}`} locales={lista} c={c} vacio={!faltan.length && (
          proximo ? (
            <Vacio titulo="Ni un neón encendido" texto={`El primero en levantar la persiana será ${proximo.l.nombre}. ${fraseEstado(proximo.e, Math.floor(ahora(proximo.l.lon) / 1440)).corto}.`}>
              <button className="boton acido" onClick={() => abre(proximo.l.id)}>Ver {proximo.l.nombre}</button>
            </Vacio>
          ) : deLado.length ? (
            <Vacio titulo="Aquí no, pero cerca sí" texto={`El más cercano es ${deLado[0].l.nombre}, a ${distancia(deLado[0].m)}.`}>
              <button className="boton acido" onClick={() => alMapa((m) => m.encuadra([centro, ...deLado.map(({ l }): Punto => [l.lon, l.lat])]))}>Llévame</button>
              {activos > 0 && <button className="boton" onClick={() => setFiltros(SIN_FILTROS)}>Quitar caprichos</button>}
            </Vacio>
          ) : <Vacio {...(activos ? VACIO.filtros : VACIO.vista)}>{activos > 0 && <button className="boton acido" onClick={() => setFiltros(SIN_FILTROS)}>Quitar caprichos</button>}</Vacio>
        )} />
        {llegando}
      </>
    )
  }

  return (
    <main className={`app ${conChips ? 'con-chips' : ''}`}>
      <Red>
        <Suspense fallback={<div className="mapa" />}>
          <Mapa
            mando={ponMando} locales={enMapa} abiertos={abiertos} recuento={recuento} lugares={lugares} barrios={todo.barrios} elegido={elegido}
            zonas={filtros.zonas} ruta={paradas} yo={yo} hueco={() => hueco.current()} alLocal={abre} alZona={vaZona} alCiudad={vaCiudad} alMover={setVista}
          />
        </Suspense>
      </Red>

      <div className="arriba">
        <div className="barra">
          <button className="marca" aria-label="Radar de Copas: volver al mapa" onClick={() => { sinZona(); ir('/') }}><Logo /></button>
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
            {PARTES.map((p) => {
              const { texto, puesto } = rotuloParte(p, filtros, lugares)
              return <button key={p} className="ficha-opcion despliega" aria-haspopup="dialog" aria-pressed={puesto} onClick={() => setDialogo(p)}>{texto}</button>
            })}
            <button className="ficha-opcion" aria-pressed={filtros.tarde} onClick={() => setFiltros({ ...filtros, tarde: !filtros.tarde })}>Hasta las 5</button>
            <button className="ficha-opcion" aria-pressed={filtros.conPrecio} onClick={() => setFiltros({ ...filtros, conPrecio: !filtros.conPrecio })}>Precio seguro</button>
            {hayNuevos && <button className="ficha-opcion" aria-pressed={filtros.nuevo} onClick={() => setFiltros({ ...filtros, nuevo: !filtros.nuevo })}>Nuevos</button>}
          </div>
        )}
      </div>

      <Hoja
        altura={altura} alCambiar={setAltura} pantalla={pantalla} esFicha={Boolean(elegido)} fija={ancho} cabecera={cabecera}
        flotante={pestana === '' && !elegido && !buscando && (
          <>
            <button className="boton lima" aria-pressed={filtros.abierto} onClick={alternaAbiertos}>
              <i />Abiertos por aquí{!lejos && !faltan.length && ` · ${abiertosAqui.toLocaleString('es-ES')}`}
            </button>
            <button className="redondo dado" aria-label="¿Dónde la lío?" onClick={sortea}><Icono n="dado" /></button>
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

      {(solo || dialogo === 'filtros') && (
        <Filtros
          f={filtros} alCambiar={setFiltros} solo={solo} hay={lejos ? espana?.total : faltan.length ? undefined : lista.length} hayNuevos={hayNuevos}
          lugares={lugares} centro={centro} alCerrar={() => setDialogo(null)}
          alVer={() => { setDialogo(null); ir('/'); setAltura('media'); if (filtros.zonas.length) encuadraZonas() }}
        />
      )}
      {dialogo?.startsWith('chivato') && elegido && (
        <Chivato
          l={elegido} conocidos={conocidos} primeroMusica={dialogo === 'chivato-musica'} mio={aportes.find((a) => a.local_id === elegido.id)} va={va} alCerrar={() => setDialogo(null)}
          alGuardar={(aporte) => { u.cambia({ que: 'aporte', aporte }); setDialogo(null); avisa(CHIVATAZO[va]) }}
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

const Llegando = ({ falla, reintenta }: { falla: boolean; reintenta: () => void }) => falla
  ? <p className="nota centro" role="alert">Faltan garitos por llegar. ¿Tienes cobertura? <button className="enlace" onClick={reintenta}>Insistir</button></p>
  : <p className="nota centro" role="status">Aún van llegando garitos…</p>
