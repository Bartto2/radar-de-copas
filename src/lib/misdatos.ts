import { MAX_PARADAS } from '../../api/dominio/tipos.ts'
import type { Cambio, MisDatos } from '../../api/dominio/tipos.ts'

export const NADA: MisDatos = { favoritos: [], rutas: [], aportes: [] }

export function aplica(d: MisDatos, c: Cambio): MisDatos {
  switch (c.que) {
    case 'favorito': {
      const otros = d.favoritos.filter((id) => id !== c.id)
      return { ...d, favoritos: c.si ? [c.id, ...otros] : otros }
    }
    case 'ruta': {
      const ruta = { ...c.ruta, paradas: [...new Set(c.ruta.paradas)].slice(0, MAX_PARADAS) }
      const hay = d.rutas.some((r) => r.id === ruta.id)
      return { ...d, rutas: hay ? d.rutas.map((r) => (r.id === ruta.id ? ruta : r)) : [ruta, ...d.rutas] }
    }
    case 'borra-ruta':
      return { ...d, rutas: d.rutas.filter((r) => r.id !== c.id) }
    case 'aporte':
      return { ...d, aportes: [c.aporte, ...d.aportes.filter((a) => a.local_id !== c.aporte.local_id)] }
    case 'borra-aporte':
      return { ...d, aportes: d.aportes.filter((a) => a.local_id !== c.id) }
  }
}

/** Todo lo que hay en el móvil, como cambios para subir a una cuenta. */
export const comoCambios = (d: MisDatos): Cambio[] => [
  ...d.favoritos.toReversed().map((id): Cambio => ({ que: 'favorito', id, si: true })),
  ...d.rutas.toReversed().map((ruta): Cambio => ({ que: 'ruta', ruta })),
  ...d.aportes.toReversed().map((aporte): Cambio => ({ que: 'aporte', aporte })),
]
