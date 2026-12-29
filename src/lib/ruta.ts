import type { Local, Punto } from './tipos'

export function metros([lon1, lat1]: Punto, [lon2, lat2]: Punto): number {
  const r = Math.PI / 180
  const x = (lon2 - lon1) * r * Math.cos(((lat1 + lat2) / 2) * r)
  return Math.hypot(x, (lat2 - lat1) * r) * 6371000
}

/** Andando por la calle se recorre algo más que en línea recta. */
const RODEO = 1.3
const METROS_MINUTO = 75

export const minutosAPie = (m: number) => Math.max(1, Math.round((m * RODEO) / METROS_MINUTO))

export const distancia = (m: number) => (m < 950 ? `${Math.round(m / 50) * 50 || 50} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`)

export function largo(puntos: Punto[]): number {
  return puntos.slice(1).reduce((s, p, i) => s + metros(puntos[i], p), 0)
}

/** Reordena las paradas para andar menos, respetando la primera. Prueba todos los órdenes hasta 8 paradas. */
export function ordenaCerca(paradas: Local[]): Local[] {
  if (paradas.length < 4 && paradas.length !== 3) return paradas
  const punto = (l: Local): Punto => [l.lon, l.lat]
  if (paradas.length > 8) {
    const [primera, ...resto] = paradas
    const orden = [primera]
    while (resto.length) {
      const aqui = punto(orden.at(-1)!)
      const i = resto.reduce((m, l, k) => (metros(aqui, punto(l)) < metros(aqui, punto(resto[m])) ? k : m), 0)
      orden.push(...resto.splice(i, 1))
    }
    return orden
  }
  let mejor = paradas
  let corto = largo(paradas.map(punto))
  const prueba = (hechas: Local[], faltan: Local[], m: number) => {
    if (m >= corto) return
    if (!faltan.length) {
      mejor = hechas
      corto = m
      return
    }
    faltan.forEach((l, i) => prueba([...hechas, l], faltan.filter((_, k) => k !== i), m + metros(punto(hechas.at(-1)!), punto(l))))
  }
  prueba([paradas[0]], paradas.slice(1), 0)
  return mejor
}

/** Ruta a pie en Google Maps con todas las paradas. */
export function enlaceRuta(paradas: Local[]): string {
  const p = (l: Local) => `${l.lat},${l.lon}`
  const u = new URL('https://www.google.com/maps/dir/?api=1&travelmode=walking')
  if (paradas.length > 1) u.searchParams.set('origin', p(paradas[0]))
  u.searchParams.set('destination', p(paradas.at(-1)!))
  if (paradas.length > 2) u.searchParams.set('waypoints', paradas.slice(1, -1).map(p).join('|'))
  return u.href
}
