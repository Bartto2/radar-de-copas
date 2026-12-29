import { resume } from '../dominio/resumen.ts'
import type { Aporte, AporteAjeno, Cambio, Resumen, Yo } from '../dominio/tipos.ts'
import type { Puertos, Quien } from '../puertos.ts'

const ANYO = 365 * 86400_000

export const yo = async (p: Puertos, { id, alias, rol }: Quien): Promise<Yo> => ({ id, alias, rol, datos: await p.almacen.datosDe(id) })
export const cambia = (p: Puertos, { id }: Quien, cambios: Cambio[]) => p.almacen.aplica(id, cambios, p.ahora())
export const cambiaAlias = (p: Puertos, { id }: Quien, alias: string) => p.almacen.cambiaAlias(id, alias)
export const borraCuenta = (p: Puertos, { id }: Quien) => p.almacen.borraUsuario(id)

/** Lo que cuenta la gente de los locales de una provincia en el último año. */
export async function gente(p: Puertos, provincia: string): Promise<Resumen[]> {
  // shortcut: se resume cada vez que se pide, guárdalo ya hecho cuando pase de unos 5.000 chivatazos por provincia
  const de = new Map<string, Aporte[]>()
  for (const a of await p.almacen.aportesDe(provincia, p.ahora() - ANYO)) {
    const ya = de.get(a.local_id)
    if (ya) ya.push(a)
    else de.set(a.local_id, [a])
  }
  return [...de].map(([local, aportes]) => resume(local, aportes))
}

/** Para moderar: los últimos, con su autor. */
export const ultimosAportes = (p: Puertos): Promise<AporteAjeno[]> => p.almacen.ultimosAportes(60)
export const retiraAporte = (p: Puertos, usuario: string, local: string) => p.almacen.retiraAporte(usuario, local)
