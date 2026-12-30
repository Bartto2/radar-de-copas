import type { Estado } from './horario'
import { DIAS_CORTOS, DIAS_LARGOS, tabla } from './horario'
import { euros } from './precio'
import type { Nivel } from './precio'
import { CONCEPTOS } from './tipos'
import type { Aporte, Censo, Concepto, Tipo } from './tipos'

export const TIPO: Record<Tipo, { uno: string; varios: string }> = {
  discoteca: { uno: 'Discoteca', varios: 'Discotecas' },
  pub: { uno: 'Pub', varios: 'Pubs' },
  cocteleria: { uno: 'Coctelería', varios: 'Coctelerías' },
  directo: { uno: 'Sala con directo', varios: 'Música en directo' },
  karaoke: { uno: 'Karaoke', varios: 'Karaokes' },
}

export const EN_CENSO: Record<Exclude<Censo, 'cerrado' | 'baja'>, string> = {
  discoteca: 'discoteca', sala: 'sala de fiestas', espectaculo: 'café espectáculo', copas: 'bar de copas', bar: 'bar o restaurante',
}

export const CONCEPTO: Record<Concepto, string> = {
  entrada: 'Entrada', copa: 'Copa', coctel: 'Cóctel', cerveza: 'Cerveza', chupito: 'Chupito', refresco: 'Refresco',
  agua: 'Agua', cachimba: 'Cachimba', botella: 'Botella en reservado', guardarropa: 'Guardarropa',
}

const SIGLAS: Record<string, string> = { dj: 'DJ', lgtbi: 'LGTBI+' }
/** Una música o algo que ofrece el local, para enseñarlo. */
export const etiqueta = (t: string) => SIGLAS[t] ?? t.charAt(0).toUpperCase() + t.slice(1)

/** Otras maneras de pedir una música en el buscador. */
export const TAMBIEN: Record<string, string> = {
  electrónica: 'techno tecno house hardcore trance', reguetón: 'reggaeton perreo dembow', latina: 'salsa bachata merengue cumbia',
  'rock and roll': 'rockabilly', 'metal y punk': 'heavy', 'hip hop': 'rap', '80s-90s': 'ochentas noventas remember', española: 'pachanga copla',
}

/** Lo que se pone donde aún no hay dato: es mejor que inventarlo. */
export const PENDIENTE = 'Próximamente'
export const SIN_ENTRADA = 'En puerta o gratis'

export const NIVEL: Record<Nivel, { nombre: string; pista: string }> = {
  0: { nombre: 'Se hace la interesante', pista: 'Aún no ha soltado el precio.' },
  1: { nombre: 'Baratita', pista: 'Tu cartera ni se entera.' },
  2: { nombre: 'Se deja querer', pista: 'Precio de colega con derecho a roce.' },
  3: { nombre: 'Pica', pista: 'Escuece un poquito, pero gusta.' },
  4: { nombre: 'Te deja en bolas', pista: 'Ponte ropa interior decente.' },
}

const BARRIO: Record<string, string> = {
  Malasaña: 'Vas a por una y sales con tres bigotes nuevos.',
  Chueca: 'Brilla más que la bola de espejos.',
  Huertas: 'Cervantes vivía aquí. Normal que escribiera.',
  Lavapiés: 'Terracita a las seis, techno a las seis.',
  'La Latina y Ópera': 'Aquí el domingo empieza el jueves.',
  'Sol y Gran Vía': 'Kilómetro cero de las malas decisiones.',
  Moncloa: 'Mañana hay examen. O no.',
  Argüelles: 'Los bajos con más altos de Madrid.',
  Azca: 'Torres altas, luces bajas.',
  Ponzano: 'Se liga con una croqueta en la mano.',
  Olavide: 'Te sientas al sol y se te hace de noche.',
  Recoletos: 'Camisa planchada y cartera temblando.',
  Goya: 'De compras hasta las nueve; de lío, hasta las seis.',
  Castellana: 'Aquí hasta el hielo lleva apellido compuesto.',
  Almagro: 'Entras por la barra y sales por la portada.',
  Arapiles: 'Más salas de conciertos que semáforos.',
  Vallehermoso: 'De día, corredores. De noche, también, pero detrás del bus.',
  'Costa Fleming': 'Leyenda viva de la noche. Y de la noche siguiente.',
  'Palos de la Frontera': 'Cerca de Atocha: puedes huir en AVE.',
  Imperial: 'El Calderón ya no está; la sed, sí.',
  'El Viso': 'Chalés, silencio y un portero que te mira los zapatos.',
  Pacífico: 'De pacífico tiene el nombre.',
  Delicias: 'Hace honor al nombre a partir de las doce.',
  Legazpi: 'Naves donde antes había vacas y ahora hay bajos.',
}
const DE_CUALQUIERA = [
  'Pequeñito, pero matón.', 'Barrio serio hasta las doce.', 'Aquí se viene a lo que se viene.',
  'El camarero ya sabe tu nombre. El de verdad.', 'Ni en la guía ni falta que hace.', 'Entra uno y salen dos. A veces, tres.',
  'Dices que te vas y te sacan a bailar.', 'Mucho ojo con la mirada de la barra.', 'De aquí no se va nadie a su hora.',
]

/** Siempre la misma para el mismo sitio. */
const elige = (lista: string[], clave: string) => lista[[...clave].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7) % lista.length]

export const fraseBarrio = (nombre: string) => BARRIO[nombre] ?? elige(DE_CUALQUIERA, nombre)

export const CARGA = [
  'Convenciendo al portero…', 'Metiendo hielo en el mapa…', 'Buscando el mechero…', 'Haciendo cola en el baño…', 'Planchando la camisa…',
]

export const VACIO = {
  filtros: { titulo: 'Aquí no hay ni hielo', texto: 'Con tantos caprichos no sale ningún garito. Quita alguno, que la noche es joven.' },
  vista: { titulo: 'Por aquí, silencio', texto: 'Mueve el mapa: la fiesta está en otra parte.' },
  busca: { titulo: 'No me suena', texto: 'Ni el portero lo conoce. Prueba con otro nombre o con el barrio.' },
  pecados: { titulo: 'Vida ejemplar', texto: 'No tienes ningún pecado guardado. Toca el corazón de un garito y empieza a llenar el historial.' },
}

export const PECADO = ['Pecado guardado. No se lo diremos a tu madre.', 'Apuntado. Tu almohada ya sospecha.', 'Guardado. Esto acaba en anécdota.']
export const PERDON = 'Pecado perdonado. Ve en paz.'

/** Un chivatazo en una línea. */
/** «Vie, Sáb 23:00 – 06:00», y no como se guarda. */
function dias(horario: string): string {
  const t = tabla(horario)
  return [...new Set(t.filter(Boolean))].map((h) => `${t.every((x) => x === h) ? 'Todos los días' : DIAS_CORTOS.filter((_, i) => t[i] === h).join(', ')} ${h}`).join('; ')
}
export const dicho = (a: Pick<Aporte, 'precios' | 'horario' | 'musica' | 'ofrece'>) =>
  [
    ...CONCEPTOS.flatMap((k) => (a.precios[k] === undefined ? [] : [`${CONCEPTO[k]} ${euros([a.precios[k], a.precios[k]])}`])),
    a.horario && dias(a.horario), ...a.musica.map(etiqueta), ...a.ofrece.map(etiqueta),
  ].filter(Boolean).join(' · ')

export const RANGOS: [desde: number, nombre: string][] = [
  [0, 'Abstemio total'], [1, 'Primera caña'], [5, 'Paladar fino'], [15, 'Leyenda de la barra'], [40, 'Patrimonio de la noche'],
]
export const rango = (n: number) => RANGOS.findLast(([desde]) => n >= desde)![1]

export function dura(min: number): string {
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  return min % 60 && h < 4 ? `${h} h ${min % 60} min` : `${h} h`
}

/** Titular y coletilla según esté abierto o cerrado. */
export function fraseEstado(e: Estado | null, hoy: number): { corto: string; largo: string; guasa: string } {
  if (!e) return { corto: 'Horario sin confirmar', largo: 'Horario sin confirmar', guasa: 'Llama antes de ponerte los tacones.' }
  if (e.abierto) {
    const guasa =
      e.quedan <= 45 ? 'Están a punto de encender la luz. Peligro.'
      : e.quedan <= 120 ? 'Te da para un baile y un arrepentimiento.'
      : e.quedan <= 240 ? 'Con calma, que da tiempo a liarla.' : 'Hay noche para rato.'
    return { corto: e.quedan <= 45 ? `Cierra en ${dura(e.quedan)}` : `Abierto hasta las ${e.cierra}`, largo: `Abierto · cierra a las ${e.cierra} (en ${dura(e.quedan)})`, guasa }
  }
  if (e.faltan <= 60) return { corto: `Abre en ${dura(e.faltan)}`, largo: `Cerrado · abre en ${dura(e.faltan)}`, guasa: 'Ve planchándote la camisa.' }
  // Lo que abre el jueves a las 00:00 es, para cualquiera, la noche del miércoles
  const noche = +e.abre.slice(0, 2) < 6
  const dia = noche ? (e.dia + 6) % 7 : e.dia
  const hoyMismo = (dia === hoy && e.faltan < 1440) || (noche && e.faltan < 360)
  const cuando =
    hoyMismo ? (noche ? 'esta noche' : 'hoy')
    : dia === (hoy + 1) % 7 ? (noche ? 'mañana por la noche' : 'mañana')
    : noche ? `la noche del ${DIAS_LARGOS[dia]}` : `el ${DIAS_LARGOS[dia]}`
  return {
    corto: `Abre ${cuando} a las ${e.abre}`,
    largo: `Cerrado · abre ${cuando} a las ${e.abre}`,
    guasa: hoyMismo ? 'Échate una siesta, que luego vienen los lloros.' : 'Hidrátate mientras tanto.',
  }
}
