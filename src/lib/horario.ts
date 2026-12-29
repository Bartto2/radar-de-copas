import type { Censo, Local } from './tipos'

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
const limite = (censo: keyof typeof TOPE, noche: number) => TOPE[censo] + (noche === 4 || noche === 5 ? 30 : 0) // viernes y sábado, media hora más
export function tope(censo: Censo | undefined, noche = 0): string | null {
  return !censo || censo === 'cerrado' || censo === 'baja' ? null : hora(limite(censo, noche))
}

/** Sin saber su horario, si a esta hora podría estar abierto: de mediodía a cuando cierra como tarde o, si no se sabe, a las seis. */
export function podria({ horario, censo }: Pick<Local, 'horario' | 'censo'>, ahora: number): boolean {
  if (horario || censo === 'cerrado' || censo === 'baja') return false
  const m = ahora % DIA
  return m >= DIA / 2 || m < (censo ? limite(censo, nocheDe(ahora)) : 360)
}

/** Si esa noche aguanta hasta las cinco o, sin saber su horario, si puede hacerlo. */
export const trasnocha = ({ horario, censo }: Pick<Local, 'horario' | 'censo'>, noche: number) =>
  horario ? leeHorario(horario).some((t) => {
    const deAyer = +(t.ini < 240) // «sábado de 00:00 a 06:00» es la noche del viernes
    return (t.dia + 7 - deAyer) % 7 === noche && t.fin + deAyer * DIA >= DIA + 300
  }) : tope(censo) === '05:30'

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
