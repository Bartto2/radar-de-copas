import { describe, expect, it } from 'vitest'
import { fraseEstado } from './frases'
import { DIAS, escribeHorario, estado, leeHorario, minutoSemana, nocheDe, normaDe, podria, tabla, tope, trasnocha } from './horario'
import type { Local } from './tipos'

/** "Th 23:30" → minuto de la semana */
const en = (t: string) => {
  const [d, h] = t.split(' ')
  const [hh, mm] = h.split(':').map(Number)
  return DIAS.indexOf(d as never) * 1440 + hh * 60 + mm
}

const sitio = (x: Partial<Local>) => ({ id: '45aaaaaaaaaa', tipo: 'pub' as const, ...x })

describe('lo que dice la norma', () => {
  it('la madrugada es de la noche anterior', () => {
    expect(nocheDe(en('Sa 05:59'))).toBe(4)
    expect(nocheDe(en('Sa 06:00'))).toBe(5)
    expect(nocheDe(en('Mo 02:00'))).toBe(6)
  })
  it('viernes y sábado, media hora más', () => {
    const de = (censo: Local['censo'], noche?: number) => tope(sitio({ censo }), noche)
    expect(de('discoteca', 3)).toBe('05:30')
    expect(de('discoteca', 4)).toBe('06:00')
    expect(de('copas', 5)).toBe('03:30')
    expect(de('copas', 6)).toBe('03:00')
    expect(de('bar')).toBe('02:00')
    expect(de('cerrado', 4)).toBeNull()
    expect(de('baja', 4)).toBeNull()
    expect(de(undefined, 4)).toBeNull()
  })
  it('fuera del censo manda la de su comunidad, y solo se afirma de las discotecas', () => {
    const disco = (provincia: string, noche: number) => tope(sitio({ id: `${provincia}aaaaaaaaaa`, tipo: 'discoteca' }), noche)
    expect([disco('28', 3), disco('28', 5), disco('41', 5), disco('46', 0), disco('48', 0)]).toEqual(['05:30', '06:00', '07:00', '07:30', '04:30'])
    expect(disco('45', 5)).toBeNull() // de esta no se ha leído la norma
    expect(tope(sitio({ id: '28aaaaaaaaaa' }), 5)).toBeNull()
    expect(normaDe('29aaaaaaaaaa')?.donde).toBe('Andalucía')
  })
  it('sin horario, puede estar abierto de mediodía a su tope', () => {
    const el = (dia: number, h: number, m = 0) => dia * 1440 + h * 60 + m
    expect(podria(sitio({ censo: 'copas' }), el(3, 23))).toBe(true)
    expect(podria(sitio({ censo: 'copas' }), el(4, 2, 59))).toBe(true) // la noche del jueves
    expect(podria(sitio({ censo: 'copas' }), el(4, 3))).toBe(false)
    expect(podria(sitio({ censo: 'copas' }), el(5, 3, 15))).toBe(true) // la del viernes, media hora más
    expect(podria(sitio({}), el(2, 5))).toBe(true) // sin saber qué es, hasta las seis
    expect(podria(sitio({}), el(2, 10))).toBe(false)
    const andaluz = (tipo: Local['tipo'], ...hora: [number, number, number?]) => podria(sitio({ id: '41aaaaaaaaaa', tipo }), el(...hora))
    expect([andaluz('discoteca', 6, 6, 30), andaluz('discoteca', 0, 6, 30)]).toEqual([true, false]) // la noche del sábado llega a las siete; la del domingo, no
    expect([andaluz('pub', 6, 3, 30), andaluz('pub', 6, 4, 30)]).toEqual([true, false])
    expect(podria(sitio({ censo: 'cerrado' }), el(5, 1))).toBe(false)
    expect(podria(sitio({ horario: 'Mo 10:00-12:00' }), el(5, 1))).toBe(false) // de este sí se sabe
  })
  it('trasnocha quien cierra a partir de las cinco, y su horario manda sobre la norma', () => {
    expect(trasnocha(sitio({ horario: 'Fr,Sa 24:00-30:00' }), 4)).toBe(true)
    expect(trasnocha(sitio({ horario: 'Th 23:00-05:30' }), 3)).toBe(true)
    expect(trasnocha(sitio({ horario: 'Fr 20:00-03:30', censo: 'discoteca' }), 4)).toBe(false)
    expect(trasnocha(sitio({ horario: 'Mo-Su 08:00-17:00' }), 4)).toBe(false)
    expect(trasnocha(sitio({ censo: 'sala' }), 0)).toBe(true)
    expect(trasnocha(sitio({ censo: 'copas' }), 0)).toBe(false)
    expect(trasnocha(sitio({}), 0)).toBe(false)
    expect([0, 5].map((noche) => trasnocha(sitio({ id: '48aaaaaaaaaa', tipo: 'discoteca' }), noche))).toEqual([false, true])
  })
  it('y cuenta la noche de hoy, no la del sábado', () => {
    const h = 'We 23:00-03:00; Fr,Sa 23:00-06:00'
    expect([2, 3, 4, 5, 6].map((noche) => trasnocha(sitio({ horario: h }), noche))).toEqual([false, false, true, true, false])
    expect([4, 5].map((noche) => trasnocha(sitio({ horario: 'Sa 00:00-06:00' }), noche))).toEqual([true, false]) // el sábado a las 00:00 aún es viernes
  })
})

describe('horario', () => {
  it('sigue abierto pasada la medianoche', () => {
    const h = 'Th 23:00-05:30; Fr,Sa 23:00-06:00'
    expect(estado(h, en('Fr 05:29'))).toMatchObject({ abierto: true, cierra: '05:30', quedan: 1 })
    expect(estado(h, en('Fr 05:30'))).toMatchObject({ abierto: false, abre: '23:00', dia: 4 })
    expect(estado(h, en('Su 05:00'))).toMatchObject({ abierto: true, cierra: '06:00' }) // la noche del sábado
    expect(estado(h, en('Su 07:00'))).toMatchObject({ abierto: false, dia: 3 })
  })
  it('entiende las horas a partir de las 24', () => {
    const h = 'We-Sa 24:00-30:00'
    expect(estado(h, en('Th 00:00'))).toMatchObject({ abierto: true, cierra: '06:00', quedan: 360 })
    expect(estado(h, en('We 23:00'))).toMatchObject({ abierto: false, abre: '00:00', dia: 3, faltan: 60 })
    expect(estado(h, en('Su 02:00'))).toMatchObject({ abierto: true })
    expect(estado(h, en('Mo 02:00'))).toMatchObject({ abierto: false })
  })
  it('da la vuelta al domingo', () => {
    expect(estado('Su 22:00-04:00', en('Mo 03:00'))).toMatchObject({ abierto: true, cierra: '04:00' })
    expect(estado('Sa-Mo 22:00-23:00', en('Su 22:30'))).toMatchObject({ abierto: true })
  })
  it('junta la noche partida a las 00:00', () => {
    const h = 'Fr,Sa 20:00-24:00; Sa,Su 00:00-03:00,20:00-24:00; Mo 00:00-02:00'
    expect(estado(h, en('Fr 23:00'))).toMatchObject({ abierto: true, cierra: '03:00', quedan: 240 })
    expect(estado(h, en('Mo 01:00'))).toMatchObject({ abierto: true, cierra: '02:00' })
    expect(tabla(h)).toEqual(['', '', '', '', '20:00 – 03:00', '20:00 – 03:00', '20:00 – 02:00'])
  })
  it('días sueltos y reglas que pisan a otras', () => {
    expect(estado('Mo-Su 18:00-02:00; Mo off', en('Mo 20:00'))).toMatchObject({ abierto: false, dia: 1 })
    expect(estado('18:00-02:00', en('Tu 01:00'))).toMatchObject({ abierto: true })
    expect(estado('Fr 12:00-16:00,20:00-02:00', en('Fr 17:00'))).toMatchObject({ abierto: false, abre: '20:00' })
  })
  it('sin horario no se moja', () => {
    expect(estado(undefined, 0)).toBeNull()
    expect(estado('Mo-Su off', 0)).toBeNull()
    expect(estado('a saber', 0)).toBeNull()
  })
  it('pinta la semana', () => {
    expect(tabla('Th 24:00-29:30; Fr,Sa 23:00-06:00')).toEqual(['', '', '', '00:00 – 05:30', '23:00 – 06:00', '23:00 – 06:00', ''])
  })
  it('Canarias va una hora por detrás', () => {
    const f = new Date('2026-07-04T22:30:00Z') // sábado, 00:30 del domingo en Madrid
    expect(minutoSemana(f, -3.7)).toBe(en('Su 00:30'))
    expect(minutoSemana(f, -15.4)).toBe(en('Sa 23:30'))
  })
  it('monta el horario de un formulario', () => {
    const dias = [false, false, false, true, true, true, false]
    expect(escribeHorario(dias, '23:00', '06:00')).toBe('Th,Fr,Sa 23:00-06:00')
    expect(escribeHorario(dias, '00:30', '06:00')).toBe('Th,Fr,Sa 24:30-30:00')
    expect(escribeHorario(dias, '12:00', '02:00')).toBe('Th,Fr,Sa 12:00-02:00')
    expect(escribeHorario(dias.map(() => false), '23:00', '06:00')).toBeNull()
    expect(escribeHorario(dias, '', '06:00')).toBeNull()
    for (const [a, b] of [['23:00', '06:00'], ['00:30', '06:00']]) {
      expect(leeHorario(escribeHorario(dias, a, b)!)).toHaveLength(3)
    }
  })
})

describe('cuándo abre, en cristiano', () => {
  const di = (h: string, t: string) => fraseEstado(estado(h, en(t)), Math.floor(en(t) / 1440)).corto
  it.each([
    ['Th 24:00-30:00', 'Th 20:00', 'Abre esta noche a las 00:00'],
    ['Th 24:00-30:00', 'We 20:00', 'Abre mañana por la noche a las 00:00'],
    ['Th 24:00-30:00', 'Mo 20:00', 'Abre la noche del jueves a las 00:00'],
    ['Th 26:00-30:00', 'Fr 00:15', 'Abre esta noche a las 02:00'],
    ['Fr 23:00-06:00', 'Fr 12:00', 'Abre hoy a las 23:00'],
    ['Fr 23:00-06:00', 'Th 12:00', 'Abre mañana a las 23:00'],
    ['Fr 23:00-06:00', 'Fr 23:30', 'Abierto hasta las 06:00'],
    ['Fr 23:00-06:00', 'Sa 12:00', 'Abre el viernes a las 23:00'],
    ['Fr 23:00-06:00', 'Fr 22:15', 'Abre en 45 min'],
    ['Fr 01:00-05:00', 'Fr 12:00', 'Abre la noche del jueves a las 01:00'],
  ])('%s un %s', (h, t, sale) => expect(di(h, t)).toBe(sale))
})
