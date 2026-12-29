import { C, COLOR_NIVEL } from './colores'
import type { Nivel } from './precio'
import type { Tipo } from './tipos'
import { LLENO, VASOS } from './vasos'

/** Lo que enseña el marcador de un local. Su clave es el nombre de la imagen en el mapa. */
export interface Placa {
  tipo: Tipo
  nivel: Nivel
  entrada: string
  copa: string
  abierto: boolean
}

export const clavePlaca = (p: Placa) => ['placa', p.tipo, p.nivel, p.entrada, p.copa, +p.abierto].join('|')

export function leePlaca(clave: string): Placa | null {
  const [marca, tipo, nivel, entrada, copa, abierto] = clave.split('|')
  return marca === 'placa' ? { tipo: tipo as Tipo, nivel: +nivel as Nivel, entrada, copa, abierto: abierto === '1' } : null
}

const LETRA = '700 12.5px "Chakra Petch", sans-serif'
const ALTO = 42
let regla: CanvasRenderingContext2D | null = null

/** Pinta el cóctel de neón con el precio de la entrada (en su tique) y el de la copa. */
export function pintaPlaca({ tipo, nivel, entrada, copa, abierto }: Placa, escala: number): ImageData {
  regla ??= document.createElement('canvas').getContext('2d')!
  regla.font = LETRA
  const conPrecio = Boolean(entrada || copa)
  const ancho = conPrecio ? Math.ceil(40 + Math.max(regla.measureText(entrada).width + 6, regla.measureText(copa).width)) + 8 : 32
  const alto = conPrecio ? ALTO : 34
  const margen = 5
  const lienzo = document.createElement('canvas')
  lienzo.width = (ancho + margen * 2) * escala
  lienzo.height = (alto + margen * 2) * escala
  const c = lienzo.getContext('2d')!
  c.scale(escala, escala)
  c.translate(margen, margen)
  const color = COLOR_NIVEL[nivel]

  // Placa con las esquinas cortadas
  const corte = conPrecio ? 8 : 6
  c.beginPath()
  c.moveTo(corte, 0)
  c.lineTo(ancho, 0)
  c.lineTo(ancho, alto - corte)
  c.lineTo(ancho - corte, alto)
  c.lineTo(0, alto)
  c.lineTo(0, corte)
  c.closePath()
  c.save()
  if (conPrecio) {
    c.shadowColor = color
    c.shadowBlur = 5 * escala
  }
  c.fillStyle = conPrecio ? 'rgba(17, 9, 31, .94)' : 'rgba(17, 9, 31, .82)'
  c.fill()
  c.restore()
  c.lineWidth = conPrecio ? 1.4 : 1
  c.strokeStyle = conPrecio ? color : 'rgba(143, 123, 192, .55)'
  c.stroke()

  // El vaso
  c.save()
  const t = conPrecio ? 1 : 0.78
  c.translate(conPrecio ? 7 : 16 - 12 * t, alto / 2 - 16 * t)
  c.scale(t, t)
  const { vaso, liquido, extra, linea, fondo } = VASOS[tipo]
  if (nivel) {
    c.save()
    c.clip(new Path2D(liquido))
    const arriba = fondo - (fondo - linea) * LLENO[nivel]
    c.fillStyle = color
    c.globalAlpha = 0.85
    c.fillRect(0, arriba, 24, fondo - arriba)
    c.restore()
  }
  c.lineJoin = c.lineCap = 'round'
  c.strokeStyle = nivel ? C.texto : C.lila
  c.lineWidth = 1.6
  c.stroke(new Path2D(extra))
  c.lineWidth = 1.9
  c.stroke(new Path2D(vaso))
  c.restore()

  c.font = LETRA
  c.textBaseline = 'middle'
  const x = 38
  const hayDos = Boolean(entrada && copa)
  if (entrada) {
    // Tique con sus muescas
    const w = c.measureText(entrada).width + 10
    const y = hayDos ? 5 : alto / 2 - 8
    c.beginPath()
    c.roundRect(x - 1, y, w, 16, 2.5)
    c.fillStyle = C.acido
    c.fill()
    c.fillStyle = 'rgb(17, 9, 31)'
    for (const mx of [x - 1, x - 1 + w]) {
      c.beginPath()
      c.arc(mx, y + 8, 2.6, 0, Math.PI * 2)
      c.fill()
    }
    c.fillText(entrada, x + 4, y + 8.8)
  }
  if (copa) {
    c.fillStyle = color
    c.fillText(copa, x, (hayDos ? 31.5 : alto / 2) + 0.8)
  }

  if (abierto) {
    c.beginPath()
    c.arc(ancho - 1, 1, 3.6, 0, Math.PI * 2)
    c.fillStyle = C.lima
    c.shadowColor = C.lima
    c.shadowBlur = 4 * escala
    c.fill()
    c.shadowBlur = 0
    c.lineWidth = 1.4
    c.strokeStyle = C.fondo
    c.stroke()
  }
  return c.getImageData(0, 0, lienzo.width, lienzo.height)
}

/** El número de una parada de la ruta. */
export function pintaParada(n: string, escala: number): ImageData {
  const lienzo = document.createElement('canvas')
  lienzo.width = lienzo.height = 34 * escala
  const c = lienzo.getContext('2d')!
  c.scale(escala, escala)
  c.beginPath()
  c.arc(17, 17, 14, 0, Math.PI * 2)
  c.fillStyle = C.acido
  c.fill()
  c.lineWidth = 2.5
  c.strokeStyle = C.fondo
  c.stroke()
  c.fillStyle = C.fondo
  c.font = '700 15px "Chakra Petch", sans-serif'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillText(n, 17, 18)
  return c.getImageData(0, 0, lienzo.width, lienzo.height)
}
