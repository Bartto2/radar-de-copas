import { CENSO, CONCEPTOS, TIPOS } from './tipos'
import type { Aporte, Ciudad, Ficha, Local, Precio, Resumen, Zona } from './tipos'

type Fila = [
  id: string, nombre: string, tipo: number, lon: number, lat: number, zona: number, dir?: string | 0, cp?: string | 0,
  web?: string | 0, tel?: string | 0, ig?: string | 0, fb?: string | 0, horario?: string | 0, musica?: string[] | 0,
  ofrece?: string[] | 0, anoHorario?: number | 0, censo?: number,
]

const baja = async <T>(nombre: string): Promise<T> => {
  const r = await fetch(`${import.meta.env.BASE_URL}datos/${nombre}.json`)
  if (!r.ok) throw new Error(`${nombre}: ${r.status}`)
  return r.json()
}

export interface Lugares {
  ciudades: Ciudad[]
  zonas: Zona[]
  /** Fecha del censo de Madrid. */
  censo?: string
}

export async function bajaLugares(): Promise<Lugares> {
  const d = await baja<{
    provincias: string[]
    ciudades: [string, number][]
    zonas: [string, string | 0, number, 0 | 1, number, number][]
    censo: { fecha: string } | null
  }>('zonas')
  return {
    censo: d.censo?.fecha,
    ciudades: d.ciudades.map(([nombre, p], i) => ({ i, nombre, provincia: d.provincias[p] })),
    zonas: d.zonas.map(([nombre, oficial, ciudad, esBarrio, lon, lat], i) => ({
      i, nombre, oficial: oficial || undefined, ciudad, esBarrio: esBarrio === 1, punto: [lon, lat],
    })),
  }
}

export const bajaBarrios = () => baja<GeoJSON.FeatureCollection>('barrios')
export interface RutaCasa {
  nombre: string
  texto: string
  paradas: string[]
}
export const bajaRutas = () => baja<RutaCasa[]>('rutas')
/** Lo que ha cambiado en las últimas actualizaciones: ids nuevos con su fecha, y los que ya no están. */
export interface Cambios {
  fecha: string
  nuevos: Record<string, string>
  cerrados: Record<string, [nombre: string, sitio: string, fecha: string]>
}
export const bajaCambios = () => baja<Cambios>('cambios')
export const bajaFichas = () => baja<{ consultado: string; fichas: Record<string, Ficha> }>('fichas')

export async function bajaLocales(parte: 'madrid' | 'resto', { nuevos }: Cambios): Promise<Local[]> {
  return (await baja<Fila[]>(parte)).map((f) => ({
    id: f[0], nombre: f[1], tipo: TIPOS[f[2]], lon: f[3], lat: f[4], zona: f[5], dir: f[6] || '', cp: f[7] || '',
    web: f[8] || undefined, tel: f[9] || undefined, ig: f[10] || undefined, fb: f[11] || undefined,
    horario: f[12] || undefined, origenHorario: f[12] ? 'osm' : undefined, anoHorario: f[15] || undefined,
    musica: f[13] || [], ofrece: f[14] || [], censo: f[16] ? CENSO[f[16] - 1] : undefined, nuevo: f[0] in nuevos,
    precios: {}, fuentes: [],
  }))
}

const une = (...listas: (string[] | undefined)[]) => [...new Set(listas.flatMap((l) => l ?? []))]

/** Junta los datos de un local con su ficha, lo que dice la gente y lo que ha dicho uno mismo. */
export function completa(l: Local, ficha?: Ficha, gente?: Resumen, mio?: Aporte): Local {
  if (!ficha && !gente && !mio) return l
  const precios: Local['precios'] = {}
  for (const c of CONCEPTOS) {
    const guia = ficha?.precios?.[c]
    const g = gente?.precios[c]
    const yo = mio?.precios[c]
    // La gente manda cuando no hay otra fuente o cuando ya coinciden tres
    let p: Precio | undefined
    if (g && (!guia || g.n >= 3)) p = { rango: [g.p, g.p], origen: 'gente', votos: g.n }
    else if (guia) p = { rango: guia, origen: 'guia' }
    else if (yo !== undefined) p = { rango: [yo, yo], origen: 'yo' }
    if (p) precios[c] = p
  }
  const [horario, origenHorario] =
    ficha?.horario ? [ficha.horario, 'guia' as const]
    : gente?.horario ? [gente.horario, 'gente' as const]
    : mio?.horario ? [mio.horario, 'yo' as const]
    : l.horario ? [l.horario, 'osm' as const] : []
  return {
    ...l, precios, horario, origenHorario,
    incluye: ficha?.incluye, aviso: ficha?.aviso, taquilla: ficha?.taquilla, fuentes: ficha?.fuentes ?? [],
    // La música de la ficha está comprobada; la otra se deduce del nombre del local
    musica: une(ficha?.musica ?? l.musica, gente?.musica, mio?.musica),
    ofrece: une(ficha?.ofrece, l.ofrece, gente?.ofrece, mio?.ofrece),
  }
}
