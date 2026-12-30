import { deFiar, porLocal, resume } from '../dominio/resumen.ts'
import { TESTIGOS } from '../dominio/tipos.ts'
import type { AporteAjeno, Cambio, Resumen, Yo } from '../dominio/tipos.ts'
import type { Puertos, Quien } from '../puertos.ts'

const ANYO = 365 * 86400_000

export const yo = async (p: Puertos, { id, alias, rol }: Quien): Promise<Yo> => ({ id, alias, rol, datos: await p.almacen.datosDe(id) })
export const cambia = (p: Puertos, { id }: Quien, cambios: Cambio[]) => p.almacen.aplica(id, cambios, p.ahora())
export const cambiaAlias = (p: Puertos, { id }: Quien, alias: string) => p.almacen.cambiaAlias(id, alias)
export const borraCuenta = (p: Puertos, { id }: Quien) => p.almacen.borraUsuario(id)

/** Lo que cuenta la gente de los locales de una provincia en el último año, menos lo que TESTIGOS personas dicen que no es verdad. */
export async function gente(p: Puertos, provincia: string): Promise<Resumen[]> {
  // shortcut: se resume cada vez que se pide, guárdalo ya hecho cuando pase de unos 5.000 chivatazos por provincia
  const aportes = deFiar(await p.almacen.aportesDe(provincia, p.ahora() - ANYO, TESTIGOS))
  return [...porLocal(aportes)].map(([local, de]) => resume(local, de))
}
export const avisa = (p: Puertos, { id }: Quien, local: string) => p.almacen.avisa(id, local, p.ahora())

/** Para moderar: primero los que alguien dice que no son verdad y luego los últimos, con su autor. */
export const ultimosAportes = (p: Puertos): Promise<AporteAjeno[]> => p.almacen.ultimosAportes(60)
export const retiraAporte = (p: Puertos, usuario: string, local: string) => p.almacen.retiraAporte(usuario, local)
export const daPorBueno = (p: Puertos, local: string) => p.almacen.daPorBueno(local)
export const veta = (p: Puertos, usuario: string) => p.almacen.veta(usuario)
