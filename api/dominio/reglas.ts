import { NoVale } from './errores.ts'
import { CONCEPTOS, LOTE, MAX_PARADAS, MUSICAS, OFERTAS } from './tipos.ts'
import type { Aporte, Cambio, Ruta } from './tipos.ts'

// Lo que llega de fuera no se cree: o cumple todo lo que se pide aquí, o se lanza NoVale y no se hace nada.

export const LOCAL = /^(0[1-9]|[1-4]\d|5[0-2])[0-9a-f]{10}$/
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
const HORARIO = /^(Mo|Tu|We|Th|Fr|Sa|Su)(,(Mo|Tu|We|Th|Fr|Sa|Su)){0,6} [0-3]\d:[0-5]\d-[0-3]\d:[0-5]\d$/
const CORREO = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-z0-9-]{1,63}(\.[a-z0-9-]{1,63}){1,4}$/
const TOKEN = /^[\w-]{43}$/
/** Lo que no se ve o le da la vuelta al texto. Se libran los que montan emojis y banderas. */
const INVISIBLE = /(?![\u200d\u{e0020}-\u{e007f}])[\p{Cc}\p{Cf}\p{Cs}]/gu

function suelto(x: unknown): Record<string, unknown> {
  if (typeof x !== 'object' || x === null || Array.isArray(x)) throw new NoVale()
  return x as Record<string, unknown>
}
/** Un objeto con esas claves exactas: ni una de más, que por ahí se cuela el «rol: admin». */
export function objeto<K extends string>(x: unknown, ...claves: K[]): Record<K, unknown> {
  const o = suelto(x)
  if (Object.keys(o).length !== claves.length || !claves.every((c) => Object.hasOwn(o, c))) throw new NoVale()
  return o as Record<K, unknown>
}

function casa(x: unknown, patron: RegExp): string {
  if (typeof x !== 'string' || !patron.test(x)) throw new NoVale()
  return x
}
export const leeLocal = (x: unknown) => casa(x, LOCAL)
export const leeUuid = (x: unknown) => casa(x, UUID)
export const leeToken = (x: unknown) => casa(x, TOKEN)
export const leeCodigo = (x: unknown) => casa(x, /^\d{8}$/)
export const leeCorreo = (x: unknown) => casa(typeof x === 'string' && x.length <= 254 ? x.trim().toLowerCase() : x, CORREO)

export function leeNombre(x: unknown, max: number): string {
  if (typeof x !== 'string') throw new NoVale()
  const nombre = x.replace(INVISIBLE, '').normalize('NFC').trim()
  if (!nombre || [...nombre].length > max) throw new NoVale()
  return nombre
}
export const leeAlias = (x: unknown) => leeNombre(x, 30)

function leeLista(x: unknown, max: number, uno: (v: unknown) => string): string[] {
  if (!Array.isArray(x) || x.length > max) throw new NoVale()
  return [...new Set(x.map(uno))]
}
const leeDe = (validos: readonly string[]) => (x: unknown) =>
  leeLista(x, validos.length, (v) => { if (!validos.includes(v as string)) throw new NoVale(); return v as string })

function leePrecios(x: unknown): Aporte['precios'] {
  return Object.fromEntries(Object.entries(suelto(x)).map(([k, v]) => {
    if (!(CONCEPTOS as readonly string[]).includes(k) || typeof v !== 'number' || !(v >= 0 && v <= 2000)) throw new NoVale()
    return [k, Math.round(v * 100) / 100]
  }))
}

function leeRuta(x: unknown): Ruta {
  const r = objeto(x, 'id', 'nombre', 'paradas')
  return { id: leeUuid(r.id), nombre: leeNombre(r.nombre, 60), paradas: leeLista(r.paradas, MAX_PARADAS, leeLocal) }
}

function leeAporte(x: unknown): Aporte {
  const a = objeto(x, 'local_id', 'precios', 'musica', 'ofrece', 'horario')
  return {
    local_id: leeLocal(a.local_id), precios: leePrecios(a.precios), musica: leeDe(MUSICAS)(a.musica), ofrece: leeDe(OFERTAS)(a.ofrece),
    horario: a.horario === null ? null : casa(a.horario, HORARIO),
  }
}

export function leeCambio(x: unknown): Cambio {
  const que = (x as { que?: unknown } | null)?.que
  switch (que) {
    case 'favorito': {
      const c = objeto(x, 'que', 'id', 'si')
      if (typeof c.si !== 'boolean') throw new NoVale()
      return { que, id: leeLocal(c.id), si: c.si }
    }
    case 'ruta': return { que, ruta: leeRuta(objeto(x, 'que', 'ruta').ruta) }
    case 'borra-ruta': return { que, id: leeUuid(objeto(x, 'que', 'id').id) }
    case 'aporte': return { que, aporte: leeAporte(objeto(x, 'que', 'aporte').aporte) }
    case 'borra-aporte': return { que, id: leeLocal(objeto(x, 'que', 'id').id) }
    default: throw new NoVale()
  }
}

export function leeCambios(cambios: unknown): Cambio[] {
  if (!Array.isArray(cambios) || !cambios.length || cambios.length > LOTE) throw new NoVale()
  return cambios.map(leeCambio)
}

/** Correos en los que nadie puede registrarse con un «+», así que ana+1 es siempre Ana. */
const CON_MAS = /^((hotmail|outlook|live)\.(com|es)|(icloud|me|mac)\.com|proton\.me|protonmail\.com)$/
/** Con +algo, o en Gmail con puntos, es la misma persona, así que es una sola cuenta. En otros sitios podría ser de otro. */
export function persona(correo: string): string {
  const [quien, donde] = correo.split('@')
  const sinMas = quien.replace(/\+.*/, '')
  if (/^(gmail|googlemail)\.com$/.test(donde)) return `${sinMas.replaceAll('.', '')}@gmail.com`
  return CON_MAS.test(donde) ? `${sinMas}@${donde}` : correo
}
/** El buzón al que llega de verdad, para contar envíos. */
export const buzon = (correo: string) => persona(correo).replace(/\+.*@/, '@')
