import { Frena, NoPasa } from '../dominio/errores.ts'
import { buzon, persona } from '../dominio/reglas.ts'
import { PROVEEDORES } from '../dominio/tipos.ts'
import type { Proveedor } from '../dominio/tipos.ts'
import type { Puertos, Quien } from '../puertos.ts'
import { alAzar, huella, token } from './azar.ts'

type DeFuera = Exclude<Proveedor, 'correo'>

const HORA = 3600
const DIA = 24 * HORA
/** Lo que dura una sesión sin usarla, en segundos. */
export const SESION = 90 * DIA
/** Lo que hay para acabar de entrar una vez que se empieza. */
export const ESPERA = 600
const INTENTOS = 5

/** Las formas de entrar que están configuradas. */
export const accesos = (p: Puertos) => PROVEEDORES.filter((x) => (x === 'correo' ? p.correo : p.identidades[x]))

/**
 * Manda un código de ocho cifras y devuelve la otra mitad, que se queda en el navegador que lo ha pedido. Hacen falta las
 * dos: nadie puede probar ni gastar los códigos de otro. Da igual si ese correo tiene cuenta o no: la respuesta es la misma.
 */
export async function pideCodigo(p: Puertos, correo: string): Promise<string> {
  if (!p.correo) throw new NoPasa()
  const de = await p.firma(`buzon:${buzon(correo)}`)
  // shortcut: mil correos al día entre todos para que nadie nos arruine, súbelo cuando haya más gente
  for (const [clave, maximo, segundos] of [[`hora:${de}`, 4, HORA], [`dia:${de}`, 10, DIA], ['correos', 1000, DIA]] as const) {
    if (!(await p.freno.pasa(clave, maximo, segundos))) throw new Frena(segundos)
  }
  const intento = token()
  const codigo = String(alAzar(1e8)).padStart(8, '0')
  await p.almacen.guardaCodigo({
    huella: await huella(intento), sujeto: await p.firma(`correo:${persona(correo)}`), codigo: await p.firma(`codigo:${intento}:${codigo}`),
    vence: p.ahora() + ESPERA * 1000,
  })
  await p.correo.manda(correo, `${codigo} es tu código de Radar de Copas`,
    `Tu código para entrar en Radar de Copas es ${codigo}\n\nCaduca en diez minutos. No se lo des a nadie: nunca te lo vamos a pedir. Si no lo has pedido tú, no hagas nada, que sin él no entra nadie.`)
  return intento
}

export async function entraConCodigo(p: Puertos, intento: string, codigo: string): Promise<string> {
  const h = await huella(intento)
  const c = await p.almacen.gastaIntento(h, p.ahora(), INTENTOS)
  // Si llegan dos a la vez con el bueno, solo entra el que lo quema
  if (!c || c.codigo !== await p.firma(`codigo:${intento}:${codigo}`) || !(await p.almacen.quemaCodigo(h))) throw new NoPasa()
  return abre(p, 'correo', c.sujeto)
}

/** Dónde se entra con Google o Apple, y el secreto que se queda el navegador hasta que vuelva. */
export async function vaA(p: Puertos, proveedor: DeFuera, vuelta: string): Promise<{ secreto: string; destino: string }> {
  const identidad = p.identidades[proveedor]
  if (!identidad) throw new NoPasa()
  const secreto = token()
  return { secreto, destino: await identidad.ida(secreto, vuelta) }
}

export async function vuelveDe(p: Puertos, proveedor: DeFuera, respuesta: URLSearchParams, secreto: string, vuelta: string): Promise<string> {
  const identidad = p.identidades[proveedor]
  if (!identidad) throw new NoPasa()
  return abre(p, proveedor, await identidad.vuelta(respuesta, secreto, vuelta))
}

/** Una sesión nueva, con su token. El alias es inventado: ni el nombre ni el correo de nadie se guardan. */
async function abre(p: Puertos, proveedor: Proveedor, sujeto: string): Promise<string> {
  const usuario = await p.almacen.usuarioDe(proveedor, sujeto, { id: crypto.randomUUID(), alias: `Ave nocturna ${1000 + alAzar(9000)}`, creado: p.ahora() })
  const t = token()
  await p.almacen.abreSesion(await huella(t), usuario, p.ahora() + SESION * 1000)
  return t
}

/** De quién es una sesión, y si se acaba de alargar. */
export async function quienEs(p: Puertos, t: string): Promise<{ quien: Quien; alargada: boolean } | null> {
  const h = await huella(t)
  const s = await p.almacen.sesion(h, p.ahora())
  if (!s) return null
  const alargada = s.vence - p.ahora() < SESION * 1000 * 0.9
  if (alargada) await p.almacen.alargaSesion(h, p.ahora() + SESION * 1000)
  return { quien: { id: s.id, alias: s.alias, rol: s.rol }, alargada }
}

export const sal = async (p: Puertos, t: string) => p.almacen.cierraSesion(await huella(t))
export const salDeTodos = (p: Puertos, { id }: Quien) => p.almacen.cierraSesiones(id)
