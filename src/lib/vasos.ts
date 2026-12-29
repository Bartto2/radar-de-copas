import type { Tipo } from './tipos'

/**
 * Un vaso por tipo de local, en una caja de 24 × 32. `vaso` es el contorno; `liquido`, la forma que se rellena por
 * debajo de `linea`, y `extra`, los adornos (pajita, sombrilla, pie…).
 */
export interface Vaso {
  vaso: string
  liquido: string
  extra: string
  /** Altura a la que empieza el líquido y altura del fondo. */
  linea: number
  fondo: number
}

export const VASOS: Record<Tipo, Vaso> = {
  // Cubata de tubo con pajita
  discoteca: {
    vaso: 'M5 7h14l-1.6 22.2a1.6 1.6 0 0 1-1.6 1.5H8.2a1.6 1.6 0 0 1-1.6-1.5z',
    liquido: 'M5 7h14l-1.6 22.2a1.6 1.6 0 0 1-1.6 1.5H8.2a1.6 1.6 0 0 1-1.6-1.5z',
    extra: 'M12.6 24.5 16.4 1.6h4',
    linea: 11, fondo: 30.7,
  },
  // Jarra con espuma
  pub: {
    vaso: 'M3.5 9h13v19.4a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2zM16.5 13.5h2.7a2.6 2.6 0 0 1 2.6 2.6v6a2.6 2.6 0 0 1-2.6 2.6h-2.7',
    liquido: 'M3.5 9h13v19.4a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2z',
    extra: 'M3.5 9.4a3 3 0 0 1 1.4-5.5 4.2 4.2 0 0 1 7.6-.6 3.3 3.3 0 0 1 4 6.1M8 15v10M12 15v10',
    linea: 12, fondo: 30.4,
  },
  // Martini con aceituna
  cocteleria: {
    vaso: 'M2 7h20L12 19zM12 19v11M6.8 30.4h10.4',
    liquido: 'M2 7h20L12 19z',
    extra: 'M9.6 13.4 18.8 2.6M14.6 9.6a1.7 1.7 0 1 0-2.6-2.2 1.7 1.7 0 0 0 2.6 2.2z',
    linea: 9.4, fondo: 19,
  },
  // Copa balón con rodaja
  directo: {
    vaso: 'M4.6 6.5h14.8c1.9 7.2-1.4 13.7-7.4 13.7S2.7 13.7 4.6 6.5zM12 20.2v9.9M7 30.4h10',
    liquido: 'M4.6 6.5h14.8c1.9 7.2-1.4 13.7-7.4 13.7S2.7 13.7 4.6 6.5z',
    extra: 'M14.4 6.5a4.2 4.2 0 1 1 7.4 2.7M18.4 2.4v4.1M18.4 6.5l3.2-2.4',
    linea: 10, fondo: 20.2,
  },
  // Chupito
  karaoke: {
    vaso: 'M5 11h14l-2 17.4a2 2 0 0 1-2 1.8H9a2 2 0 0 1-2-1.8z',
    liquido: 'M5 11h14l-2 17.4a2 2 0 0 1-2 1.8H9a2 2 0 0 1-2-1.8z',
    extra: 'M7.4 25.4h9.2M6 5.4l1.6 2.2M12 3.4v2.8M18 5.4l-1.6 2.2',
    linea: 15, fondo: 25.4,
  },
}

/** Cuanto más caro, más lleno. */
export const LLENO = [0, 0.4, 0.6, 0.82, 1]
