import type { Local } from './tipos'

/**
 * Horarios en el formato de OpenStreetMap, en su versión sencilla:
 *   "Th 23:00-05:30; Fr,Sa 23:00-06:00", "Mo-Su 24:00-30:00"
 * Las horas a partir de 24:00 son la madrugada de esa noche: el jueves a las 24:00 es el viernes a las 00:00.
 */
export const DIAS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'] as const
export const DIAS_CORTOS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
export const DIAS_LARGOS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']

const DIA = 1440
const SEMANA = 7 * DIA

/** Minutos desde las 00:00 del día. `fin` puede pasar de 1440. */
export interface Tramo {
  dia: number
  ini: number
  fin: number
}

const leidos = new Map<string, Tramo[]>()

export function leeHorario(texto: string): Tramo[] {
  let tramos = leidos.get(texto)
  if (!tramos) leidos.set(texto, (tramos = lee(texto)))
  return tramos
}

function lee(texto: string): Tramo[] {
  const semana: Tramo[][] = DIAS.map(() => [])
  for (const regla of texto.split(';')) {
    const m = regla.trim().match(/^(?:((?:Mo|Tu|We|Th|Fr|Sa|Su)[\w,-]*) )?(.+)$/)
    if (!m) continue
    const dias = m[1] ? leeDias(m[1]) : DIAS.map((_, i) => i)
    const horas = [...m[2].matchAll(/(\d{1,2}):(\d{2})-(\d{1,2}):(\d{2})/g)].map((h) => {
      const ini = +h[1] * 60 + +h[2]
      let fin = +h[3] * 60 + +h[4]
      if (fin <= ini) fin += DIA
      return { ini, fin }
    })
    // Como en OSM, una regla posterior sustituye a la anterior en los mismos días
    for (const dia of dias) semana[dia] = horas.map((h) => ({ dia, ...h }))
  }
  // Hay quien parte la noche en dos: "Fr 20:00-24:00; Sa 00:00-03:00"
  const tramos = semana.flat()
  return tramos.filter((t) => {
    const antes = t.ini === 0 && t.fin < DIA / 2 && tramos.find((o) => o.fin === DIA && o.dia === (t.dia + 6) % 7)
    if (antes) antes.fin += t.fin
    return !antes
  })
}

function leeDias(texto: string): number[] {
  return texto.split(',').flatMap((t) => {
    const [a, b] = t.split('-').map((d) => DIAS.indexOf(d as (typeof DIAS)[number]))
    if (a < 0) return []
    if (b === undefined || b < 0) return [a]
    const n = ((b - a + 7) % 7) + 1
    return Array.from({ length: n }, (_, i) => (a + i) % 7)
  })
}

/** Minuto de la semana (lunes 00:00 = 0) en la hora local del sitio. */
export function minutoSemana(fecha: Date, lon: number): number {
  const partes = new Intl.DateTimeFormat('en-GB', {
    timeZone: lon < -13 ? 'Atlantic/Canary' : 'Europe/Madrid',
    weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(fecha)
  const de = (t: string) => partes.find((p) => p.type === t)!.value
  const dia = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(de('weekday'))
  return dia * DIA + +de('hour') * 60 + +de('minute')
}

export type Estado =
  | { abierto: true; cierra: string; quedan: number }
  | { abierto: false; abre: string; dia: number; faltan: number }

/** Si está abierto en ese minuto de la semana y cuándo cambia. Sin tramos devuelve null. */
export function estado(texto: string | undefined, ahora: number): Estado | null {
  const tramos = texto ? leeHorario(texto) : []
  if (!tramos.length) return null
  let quedan = -1
  let proximo = { faltan: Infinity, ini: 0 }
  for (const t of tramos) {
    const ini = t.dia * DIA + t.ini
    const desde = (ahora - ini + 2 * SEMANA) % SEMANA
    if (desde < t.fin - t.ini) quedan = Math.max(quedan, t.fin - t.ini - desde)
    const faltan = (ini - ahora + 2 * SEMANA) % SEMANA
    if (faltan < proximo.faltan) proximo = { faltan, ini: ini % SEMANA }
  }
  if (quedan >= 0) return { abierto: true, cierra: hora(ahora + quedan), quedan }
  return { abierto: false, abre: hora(proximo.ini), dia: Math.floor(proximo.ini / DIA), faltan: proximo.faltan }
}

export function hora(min: number): string {
  const m = ((min % DIA) + DIA) % DIA
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

/** El día de la semana al que pertenece la noche: hasta las seis sigue siendo la de ayer. */
export const nocheDe = (ahora: number) => Math.floor(((ahora + SEMANA - 360) % SEMANA) / DIA)

/** Hora a la que cierra como tarde cada clase de local en Madrid, por la Orden de 21 de abril de 2022. */
const TOPE = { discoteca: 330, sala: 330, espectaculo: 330, copas: 180, bar: 120 }
const finde = (noche: number) => +(noche === 4 || noche === 5)

/** Hasta cuándo pueden abrir en cada comunidad, en minutos: a diario, y viernes, sábados y vísperas. */
export interface Norma {
  donde: string
  copas: [number, number]
  discoteca: [number, number]
  url: string
}
// shortcut: solo las comunidades cuya norma se ha podido leer, y sin lo que alargan en verano; completar cuando se lean las demás
const NORMAS: [provincias: string, norma: Norma][] = [
  ['28', { donde: 'la Comunidad de Madrid', copas: [180, 210], discoteca: [330, 360], url: 'https://www.bocm.es/boletin/CM_Orden_BOCM/2022/04/29/BOCM-20220429-10.PDF' }],
  ['04 11 14 18 21 23 29 41', { donde: 'Andalucía', copas: [180, 240], discoteca: [360, 420], url: 'https://www.iberley.es/legislacion/decreto-155-2018-31-jul-c-andalucia-catalogo-espectaculos-publicos-actividades-recreativas-establecimientos-publicos-modalidades-regimen-apertura-instalacion-horarios-apertura-cierre-25980294' }],
  ['08 17 25 43', { donde: 'Cataluña', copas: [150, 180], discoteca: [300, 360], url: 'https://noticias.juridicas.com/base_datos/CCAA/ca-o358-2011-int.html' }],
  ['03 12 46', { donde: 'la Comunitat Valenciana', copas: [240, 240], discoteca: [450, 450], url: 'https://dogv.gva.es/datos/2025/12/22/pdf/2025_48041_es.pdf' }],
  ['22 44 50', { donde: 'Aragón', copas: [210, 270], discoteca: [330, 390], url: 'https://zaragoza.es/sede/servicio/normativa/1582' }],
  ['05 09 24 34 37 40 42 47 49', { donde: 'Castilla y León', copas: [270, 270], discoteca: [270, 390], url: 'https://www.elespanol.com/castilla-y-leon/economia/empresas/20250708/castilla-leon-estrena-dias-nuevos-horarios-bares-ferias-discotecas-verbenas-consulta-novedades/1003743838256_0.html' }],
  ['15 27 32 36', { donde: 'Galicia', copas: [240, 270], discoteca: [360, 390], url: 'https://www.xunta.gal/dog/Publicados/2020/20201030/AnuncioG0595-261020-0004_es.html' }],
  ['01 20 48', { donde: 'el País Vasco', copas: [150, 240], discoteca: [270, 360], url: 'https://www.keda.social/planes/bilbao/donde-salir' }],
  ['33', { donde: 'Asturias', copas: [210, 330], discoteca: [300, 450], url: 'https://noticias.juridicas.com/base_datos/CCAA/as-d90-2004.html' }],
  ['35 38', { donde: 'Canarias', copas: [210, 240], discoteca: [360, 360], url: 'https://www.gobiernodecanarias.org/boc/2013/156/001.html' }],
  ['30', { donde: 'la Región de Murcia', copas: [210, 240], discoteca: [390, 420], url: 'https://www.borm.es/services/anuncio/557437/pdf' }],
]
const DE_PROVINCIA = new Map(NORMAS.flatMap(([provincias, norma]) => provincias.split(' ').map((p) => [p, norma] as const)))
/** La de la comunidad en la que está el local, si se conoce. */
export const normaDe = (id: string) => DE_PROVINCIA.get(id.slice(0, 2))

type Suyo = Pick<Local, 'id' | 'tipo' | 'horario' | 'censo'>

/** A qué hora cierra como tarde esa noche. Fuera del censo solo se dice de las discotecas: lo que el mapa llama pub puede ser otra cosa para la norma. */
export function tope({ id, tipo, censo }: Suyo, noche = 0): string | null {
  if (censo) return censo === 'cerrado' || censo === 'baja' ? null : hora(TOPE[censo] + 30 * finde(noche))
  const norma = tipo === 'discoteca' && normaDe(id)
  return norma ? hora(norma.discoteca[finde(noche)]) : null
}

/** Sin saber su horario, si a esta hora podría estar abierto: de mediodía a cuando suele tener que cerrar o, si no se sabe, a las seis. */
export function podria({ id, tipo, horario, censo }: Suyo, ahora: number): boolean {
  if (horario || censo === 'cerrado' || censo === 'baja') return false
  const m = ahora % DIA
  const anoche = finde((Math.floor(ahora / DIA) + 6) % 7)
  return m >= DIA / 2 || m < (censo ? TOPE[censo] + 30 * anoche : normaDe(id)?.[tipo === 'discoteca' || tipo === 'directo' ? 'discoteca' : 'copas'][anoche] ?? 360)
}

/** Si esa noche aguanta hasta las cinco o, sin saber su horario, si puede hacerlo. */
export const trasnocha = (l: Suyo, noche: number) =>
  l.horario ? leeHorario(l.horario).some((t) => {
    const deAyer = +(t.ini < 240) // «sábado de 00:00 a 06:00» es la noche del viernes
    return (t.dia + 7 - deAyer) % 7 === noche && t.fin + deAyer * DIA >= DIA + 300
  }) : (tope(l, noche) ?? '') >= '05:00'

/** Horas de cada día, de lunes a domingo: ["", "", "23:00 – 05:30", …] */
export function tabla(texto: string): string[] {
  const tramos = leeHorario(texto)
  return DIAS.map((_, dia) =>
    tramos.filter((t) => t.dia === dia)
      .map((t) => (t.fin - t.ini >= DIA ? 'Todo el día' : `${hora(t.ini)} – ${hora(t.fin)}`)).join(', '))
}

/** Monta el horario a partir de los días marcados y las horas de un formulario. */
export function escribeHorario(dias: boolean[], abre: string, cierra: string): string | null {
  if (!dias.some(Boolean) || !/^\d{2}:\d{2}$/.test(abre) || !/^\d{2}:\d{2}$/.test(cierra)) return null
  // Quien marca "jueves de 00:30 a 06:00" habla de la noche del jueves
  const [h, m] = abre.split(':').map(Number)
  const [hc, mc] = cierra.split(':').map(Number)
  const madrugada = h < 6 && (hc < 12 && hc * 60 + mc > h * 60 + m)
  const f = (hh: number, mm: number) => `${String(hh + (madrugada ? 24 : 0)).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
  return `${DIAS.filter((_, i) => dias[i]).join(',')} ${f(h, m)}-${f(hc, mc)}`
}
