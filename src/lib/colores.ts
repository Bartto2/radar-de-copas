import type { Nivel } from './precio'

/** Los mismos valores que en estilos.css, para lo que se pinta en canvas y en el mapa. */
export const C = {
  fondo: '#0b0714', panel: '#150d24', linea: '#3a2456', magenta: '#ff2e88', cian: '#19e3ff', acido: '#f7f052',
  lima: '#7cff6b', naranja: '#ffa62b', texto: '#f4ecff', apagado: '#a795c4', lila: '#8f7bc0',
}

/** Color del líquido según lo que cueste beber: apagado, baratita, se deja querer, pica y te deja en bolas. */
export const COLOR_NIVEL: Record<Nivel, string> = [C.lila, C.lima, C.cian, C.naranja, C.magenta] as never
