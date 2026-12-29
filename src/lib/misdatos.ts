import type { Aporte, Ruta } from './tipos'

/** Lo que guarda cada usuario: sus pecados (favoritos), sus rutas y lo que ha chivado. */
export interface MisDatos {
  favoritos: string[]
  rutas: Ruta[]
  aportes: Aporte[]
}

export const NADA: MisDatos = { favoritos: [], rutas: [], aportes: [] }
export const MAX_PARADAS = 20

/** Un cambio. Se aplica en el móvil al momento y se manda a la nube cuando se puede. */
export type Cambio =
  | { que: 'favorito'; id: string; si: boolean }
  | { que: 'ruta'; ruta: Ruta }
  | { que: 'borra-ruta'; id: string }
  | { que: 'aporte'; aporte: Aporte }
  | { que: 'borra-aporte'; id: string }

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
