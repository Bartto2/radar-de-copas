import type { Punto } from './tipos'

/** Oeste, sur, este y norte de lo que se ve entre el buscador y la hoja. */
export type Vista = [oeste: number, sur: number, este: number, norte: number, zoom: number]
/** Lo que tapan el buscador, la hoja y el panel, en píxeles. */
export interface Hueco { arriba: number; abajo: number; izquierda: number }

/** Por donde empieza el mapa: el centro de Madrid. */
export const CENTRO: Punto = [-3.7033, 40.4208]
export const ZOOM = 13.1

/** Lo que se ve al arrancar. Así hay lista desde el primer momento, sin esperar a que baje el mapa. */
export function vistaInicial(ancho: number, alto: number, { arriba, abajo, izquierda }: Hueco): Vista {
  const mundo = 512 * 2 ** ZOOM
  const y0 = Math.log(Math.tan(Math.PI / 4 + (CENTRO[1] * Math.PI) / 360))
  const lon = (x: number) => CENTRO[0] + ((x - ancho / 2) / mundo) * 360
  const lat = (y: number) => (Math.atan(Math.exp(y0 - ((y - alto / 2) / mundo) * 2 * Math.PI)) * 360) / Math.PI - 90
  return [lon(izquierda), lat(Math.max(alto - abajo, arriba + 40)), lon(ancho), lat(arriba), ZOOM]
}
