/** Lo que viaja entre la app y la API. Lo usan las dos, así que aquí no entra nada del navegador ni del servidor. */

export const CONCEPTOS = [
  'entrada', 'copa', 'coctel', 'cerveza', 'chupito', 'refresco', 'agua', 'cachimba', 'botella', 'guardarropa',
] as const
export type Concepto = (typeof CONCEPTOS)[number]
/** Desde aquí un precio huele a broma: algo más de lo que cobran los más caros de Ibiza. No cuenta hasta que lo digan TESTIGOS personas. */
export const TECHO: Record<Concepto, number> = {
  entrada: 100, copa: 30, coctel: 30, cerveza: 20, chupito: 15, refresco: 20, agua: 20, cachimba: 80, botella: 1000, guardarropa: 15,
}
export const TESTIGOS = 3

export const MUSICAS = [
  'electrónica', 'reguetón', 'urbano y trap', 'comercial', 'pop', 'latina', 'rock', 'rock and roll', 'metal y punk', 'indie',
  'hip hop', '80s-90s', 'funk y soul', 'jazz y blues', 'española', 'flamenco', 'reggae', 'experimental',
] as const

export const OFERTAS = [
  'conciertos', 'dj', 'cócteles', 'terraza', 'karaoke', 'lgtbi', 'reservados', 'varias salas', 'billar', 'dardos',
  'cachimba', 'comida', 'comedia', 'espectáculo', 'piano', 'accesible',
] as const

/** Lo que un usuario cuenta de un local. */
export interface Aporte {
  local_id: string
  precios: Partial<Record<Concepto, number>>
  musica: string[]
  ofrece: string[]
  horario: string | null
}

/** Lo que cuenta la gente de un local, ya resumido y sin nombres. */
export interface Resumen {
  local_id: string
  precios: Partial<Record<Concepto, { p: number; n: number }>>
  /** Lo que más repiten, hasta MAX_SUENA. */
  musica: string[]
  /** Cuántos han dicho qué suena. */
  oyen: number
  ofrece: string[]
  /** El que más repiten. */
  horario: string | null
  /** Cuántos dicen ese horario. */
  abren: number
  n: number
}
export const MAX_SUENA = 4

/** Un chivatazo con su autor. Solo los ve un admin. */
export interface AporteAjeno extends Aporte {
  usuario: string
  alias: string
  cambiado: number
  /** Cuántos han avisado después de que no es verdad. */
  avisos: number
}

export interface Ruta {
  id: string
  nombre: string
  paradas: string[]
}
export const MAX_PARADAS = 20

/** Lo que guarda cada usuario: sus pecados (favoritos), sus rutas y lo que ha chivado. */
export interface MisDatos {
  favoritos: string[]
  rutas: Ruta[]
  aportes: Aporte[]
}

/** Un cambio. Se aplica en el móvil al momento y se manda a la API cuando se puede. */
export type Cambio =
  | { que: 'favorito'; id: string; si: boolean }
  | { que: 'ruta'; ruta: Ruta }
  | { que: 'borra-ruta'; id: string }
  | { que: 'aporte'; aporte: Aporte }
  | { que: 'borra-aporte'; id: string }
/** Cuántos cambios caben en una petición. */
export const LOTE = 40

export type Rol = 'usuario' | 'admin'
export const PROVEEDORES = ['google', 'apple', 'correo'] as const
export type Proveedor = (typeof PROVEEDORES)[number]

export interface Yo {
  id: string
  alias: string
  rol: Rol
  datos: MisDatos
}

export interface Sesion {
  /** Las formas de entrar que están configuradas. Sin ninguna, no hay cuentas. */
  accesos: Proveedor[]
  yo: Yo | null
}
