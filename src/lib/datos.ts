import { CENSO, CONCEPTOS, TESTIGOS, TIPOS } from './tipos'
import { creible } from './precio'
import type { Aporte, Ciudad, Ficha, Local, Origen, Precio, Resumen, Zona } from './tipos'

// Las listas de public/datos, tal como las escribe scripts/generar_locales.py. Un hueco es un 0
type FilaCiudad = [nombre: string, lon: number, lat: number, n: number]
type FilaZona = [nombre: string, oficial: string | 0, ciudad: number, esBarrio: 0 | 1, lon: number, lat: number, n: number]
type FilaLocal = [
  id: string, nombre: string, tipo: number, lon: number, lat: number, zona: number,
  horario?: string | 0, musica?: string[] | 0, ofrece?: string[] | 0, censo?: number, nuevo?: number,
]
type FilaDetalle = [dir?: string | 0, cp?: string | 0, web?: string | 0, tel?: string | 0, ig?: string | 0, fb?: string | 0, anoHorario?: number, deQuien?: number]

const HUELLAS = __DATOS__

/** Los nombres de los ficheros no cambian; su huella va detrás para que el móvil los guarde mientras valgan. */
async function baja<T>(nombre: string, priority: RequestPriority = 'low'): Promise<T> {
  const r = await fetch(`${import.meta.env.BASE_URL}datos/${nombre}.json?${HUELLAS[nombre]}`, { priority })
  if (!r.ok) throw new Error(`${nombre}: ${r.status}`)
  return r.json()
}

/** Cada provincia se baja una sola vez. Si falla, se puede volver a pedir. */
export function unaVez<T>(f: (codigo: string) => Promise<T>) {
  const pedidas = new Map<string, Promise<T>>()
  return (codigo: string) => {
    let p = pedidas.get(codigo)
    if (!p) {
      pedidas.set(codigo, (p = f(codigo)))
      p.catch(() => pedidas.delete(codigo))
    }
    return p
  }
}

/** El código de provincia (INE), con el que empieza el identificador de cada local. */
export const provinciaDe = (id: string) => id.slice(0, 2)
/** El de un barrio o una ciudad, por su número. */
export const codigoDe = (i: number) => String(Math.floor(i / 1000)).padStart(2, '0')
export const TODAS = Object.keys(HUELLAS).filter((n) => /^\d\d$/.test(n))

/** Barrios y ciudades por su número, que es provincia × 1000 + orden. */
export interface Lugares {
  ciudades: Record<number, Ciudad>
  zonas: Record<number, Zona>
}

function lugaresDe(codigo: string, provincia: string, ciudades: FilaCiudad[], zonas: (FilaZona | number)[]): Lugares {
  const base = +codigo * 1000
  return {
    ciudades: Object.fromEntries(ciudades.map(([nombre, lon, lat, n], k) => [base + k, { i: base + k, nombre, provincia, punto: [lon, lat], n }])),
    zonas: Object.fromEntries(zonas.map((z, k) => {
      const [nombre, oficial, ciudad, esBarrio, lon, lat, n] = typeof z === 'number' ? [ciudades[z][0], 0, z, 0, ...ciudades[z].slice(1) as [number, number, number]] as FilaZona : z
      return [base + k, { i: base + k, nombre, oficial: oficial || undefined, ciudad: base + ciudad, esBarrio: esBarrio === 1, punto: [lon, lat], n }]
    })),
  }
}

export interface Provincia {
  lugares: Lugares
  locales: Local[]
  fichas: Record<string, Ficha>
  version: string
}

export const bajaProvincia = unaVez(async (codigo): Promise<Provincia> => {
  const d = await baja<{
    version: string; nombre: string; ciudades: FilaCiudad[]; zonas: FilaZona[]; fichas: Record<string, Ficha>; locales: FilaLocal[]
  }>(codigo, 'high')
  return {
    version: d.version, fichas: d.fichas, lugares: lugaresDe(codigo, d.nombre, d.ciudades, d.zonas),
    locales: d.locales.map(([id, nombre, tipo, lon, lat, zona, horario, musica, ofrece, censo, nuevo]) => ({
      id, nombre, tipo: TIPOS[tipo], lon, lat, zona: +codigo * 1000 + zona, horario: horario || undefined, origenHorario: horario ? 'osm' : undefined,
      musica: musica || [], ofrece: ofrece || [], censo: censo ? CENSO[censo - 1] : undefined, nuevo: Boolean(nuevo), precios: {}, fuentes: [],
    })),
  }
})

/** Lo que solo hace falta al abrir la ficha de un local. */
export interface Detalle {
  dir?: string
  cp?: string
  web?: string
  tel?: string
  ig?: string
  fb?: string
  /** Año en que se revisó el horario o se leyó en su web. */
  anoHorario?: number
  /** De quién es el horario: 0 o nada, OpenStreetMap; 1, el Ayuntamiento de Barcelona; 2, su propia web. */
  deQuien?: number
}

export const bajaDetalles = unaVez(async (codigo): Promise<Map<string, Detalle>> => {
  const [{ version, locales }, d] = await Promise.all([bajaProvincia(codigo), baja<{ version: string; locales: FilaDetalle[] }>(`${codigo}-d`)])
  if (d.version !== version) throw new Error(`${codigo}: la app es de antes de la última actualización`)
  return new Map(locales.map((l, i) => {
    const [dir, cp, web, tel, ig, fb, anoHorario, deQuien] = d.locales[i]
    return [l.id, { dir: dir || undefined, cp: cp || undefined, web: web || undefined, tel: tel || undefined, ig: ig || undefined, fb: fb || undefined, anoHorario, deQuien }]
  }))
})

/** Los polígonos de sus barrios, si los tiene. */
export const bajaBarrios = unaVez(async (codigo): Promise<GeoJSON.Feature[]> =>
  `${codigo}-b` in HUELLAS ? (await baja<GeoJSON.FeatureCollection>(`${codigo}-b`)).features : [])

export interface RutaCasa {
  nombre: string
  texto: string
  paradas: string[]
}
/** Dónde está cada provincia, qué ciudades y barrios tiene y con cuántos locales, sin los locales. */
export interface Espana {
  provincias: { codigo: string; caja: [oeste: number, sur: number, este: number, norte: number] }[]
  lugares: Lugares
  total: number
  rutas: RutaCasa[]
  /** Cuándo se consultaron los precios. */
  consultado: string
  /** Fecha del censo de Madrid. */
  censo?: string
}

export async function bajaEspana(): Promise<Espana> {
  const d = await baja<{
    censo: string | null; consultado: string; rutas: RutaCasa[]
    provincias: Record<string, { nombre: string; caja: [number, number, number, number]; ciudades: FilaCiudad[]; zonas: (FilaZona | number)[] }>
  }>('espana')
  const provincias = Object.entries(d.provincias)
  const lugares = provincias.map(([codigo, p]) => lugaresDe(codigo, p.nombre, p.ciudades, p.zonas))
  return {
    provincias: provincias.map(([codigo, { caja }]) => ({ codigo, caja })),
    lugares: { ciudades: Object.assign({}, ...lugares.map((l) => l.ciudades)), zonas: Object.assign({}, ...lugares.map((l) => l.zonas)) },
    total: provincias.reduce((s, [, p]) => s + p.ciudades.reduce((t, c) => t + c[3], 0), 0),
    rutas: d.rutas, consultado: d.consultado, censo: d.censo ?? undefined,
  }
}

/** Lo que ha cambiado en las últimas actualizaciones: ids nuevos con su fecha, y los que ya no están. */
export interface Cambios {
  fecha: string
  nuevos: Record<string, string>
  cerrados: Record<string, [nombre: string, sitio: string, fecha: string]>
}
export const bajaCambios = () => baja<Cambios>('cambios')

const une = (...listas: (string[] | undefined)[]) => [...new Set(listas.flatMap((l) => l ?? []))]

/**
 * Junta los datos de un local con su ficha, lo que dice la gente y lo que ha dicho uno mismo. Hasta que son TESTIGOS, la gente
 * solo rellena huecos, y con precios que no se salgan de lo que cobran los sitios `conocidos`.
 */
export function completa(l: Local, ficha?: Ficha, gente?: Resumen, mio?: Aporte, conocidos: Local[] = []): Local {
  if (!ficha && !gente && !mio) return l
  const precios: Local['precios'] = {}
  for (const c of CONCEPTOS) {
    const guia = ficha?.precios?.[c]
    const g = gente?.precios[c]
    const yo = mio?.precios[c]
    let p: Precio | undefined
    const sabe = guia ?? (c === 'copa' ? ficha?.precios?.coctel : undefined) // con el cóctel de una guía ya se sabe a cuánto se bebe
    if (g && (g.n >= TESTIGOS || (!sabe && creible(l, c, g.p, conocidos)))) p = { rango: [g.p, g.p], origen: 'gente', votos: g.n }
    else if (guia) p = { rango: guia, origen: 'guia' }
    else if (yo !== undefined) p = { rango: [yo, yo], origen: 'yo' }
    if (p) precios[c] = p
  }
  const [horario, origenHorario] =
    ficha?.horario ? [ficha.horario, 'guia' as const]
    : gente?.horario && gente.abren >= (l.horario ? TESTIGOS : 1) ? [gente.horario, 'gente' as const]
    : mio?.horario ? [mio.horario, 'yo' as const]
    : l.horario ? [l.horario, 'osm' as const] : []
  // La música de la ficha está comprobada; la otra se deduce del nombre del local. Con la gente, igual que los precios
  const sabida = ficha?.musica ?? l.musica
  const mandan = gente !== undefined && gente.oyen >= (sabida.length ? TESTIGOS : 1)
  const origenMusica: Origen | undefined = mandan ? 'gente' : sabida.length || !mio?.musica.length ? undefined : 'yo'
  return {
    ...l, precios, horario, origenHorario, origenMusica, oyen: mandan ? gente.oyen : undefined,
    incluye: ficha?.incluye, aviso: ficha?.aviso, taquilla: ficha?.taquilla, fuentes: ficha?.fuentes ?? [],
    musica: mandan ? gente.musica : une(sabida, mio?.musica),
    ofrece: une(ficha?.ofrece, l.ofrece, gente?.ofrece, mio?.ofrece),
  }
}
