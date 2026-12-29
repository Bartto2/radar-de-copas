import type { Detalle } from './datos'
import type { Local } from './tipos'

/** Ficha del sitio en Google Maps, con sus fotos, reseñas y horario. */
export function enlaceMaps(l: Local & Detalle, ciudad: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([l.nombre, l.dir, ciudad].filter(Boolean).join(', '))}`
}

export const direccionWeb = (web: string) => (/^https?:/.test(web) ? web : `https://${web}`)
export const dominio = (url: string) => new URL(url).hostname.replace(/^www\./, '')

const TAQUILLAS = /(^|\.)(fourvenues|xceed|dice|oneboxtds|ticketmaster|entradium|eventbrite|feverup|wegow|taquilla|atrapalo)\.(com|me|fm|es)$/

export interface Entradas {
  url: string
  /** taquilla: venta del propio local · web: su página, sin venta confirmada · busqueda: Google */
  clase: 'taquilla' | 'web' | 'busqueda'
}

/** Dónde comprar la entrada. Los pubs y coctelerías sin entrada no llevan botón. */
export function entradas(l: Local & Detalle, ciudad: string): Entradas | null {
  const web = l.web ? direccionWeb(l.web) : null
  if (l.taquilla) return { url: l.taquilla, clase: 'taquilla' }
  if (web && TAQUILLAS.test(new URL(web).hostname)) return { url: web, clase: 'taquilla' }
  const cobra = (l.precios.entrada?.rango[1] ?? 0) > 0
  if (!cobra && l.tipo !== 'discoteca' && l.tipo !== 'directo') return null
  if (web) return { url: web, clase: 'web' }
  return { url: `https://www.google.com/search?q=${encodeURIComponent(`entradas ${l.nombre} ${ciudad}`)}`, clase: 'busqueda' }
}
