import type { Rol } from './tipos.ts'

export type Acceso = 'publico' | 'usuario' | 'admin'

export const permite = (acceso: Acceso, rol: Rol | null): boolean =>
  acceso === 'publico' || rol === 'admin' || (acceso === 'usuario' && rol === 'usuario')
