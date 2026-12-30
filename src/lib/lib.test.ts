import { describe, expect, it } from 'vitest'
import { leePrecio } from '../componentes/Chivato'
import { completa } from './datos'
import { enlaceMaps, entradas } from './enlaces'
import { casi, cuantos, erratas, nombreZonas, norma, parecido, pasa, porCerca, SIN_FILTROS } from './filtros'
import { dicho } from './frases'
import { aplica, comoCambios, NADA } from './misdatos'
import { clavePlaca, leePlaca } from './placa'
import type { Placa } from './placa'
import { bebida, copaEstimada, corto, euros, gasto, gastoEstimado, loNormal, nivel } from './precio'
import { enlaceRuta, largo, minutosAPie, ordenaCerca } from './ruta'
import type { Aporte, Cambio, Local, Resumen } from './tipos'
import { CENTRO, vistaInicial } from './vista'

const local = (x: Partial<Local> = {}): Local => ({
  id: 'aaaaaaaaaaaa', nombre: 'La Prueba', tipo: 'discoteca', lon: -3.7, lat: 40.42, zona: 0,
  precios: {}, musica: [], ofrece: [], fuentes: [], ...x,
})
const guia = (min: number, max = min) => ({ rango: [min, max] as [number, number], origen: 'guia' as const })
const chivatazo = (x: Partial<Aporte>): Aporte => ({ local_id: 'aaaaaaaaaaaa', precios: {}, musica: [], ofrece: [], horario: null, ...x })

describe('precios', () => {
  it('se escriben a la española', () => {
    expect(euros([12, 16])).toBe('12–16 €')
    expect(euros([3.5, 4.5])).toBe('3,5–4,5 €')
    expect(euros([4.25, 4.25])).toBe('4,25 €')
    expect(euros([0, 0])).toBe('Gratis')
    expect(euros([0, 10])).toBe('0–10 €')
    expect(corto([3.5, 4.5])).toBe('3-5€')
    expect(corto([4.5, 4.5])).toBe('4,5€')
  })
  it('lo normal sale de los parecidos de por allí y, si son pocos, de los demás', () => {
    const alcala = { lon: -3.36, lat: 40.48 }
    const madrid = [5, 14, 16, 18, 20, 60].map((v) => local({ precios: { entrada: guia(v) } }))
    const otros = [...madrid, ...Array(4).fill(local({ tipo: 'pub', precios: { cerveza: guia(3, 4) } }))]
    expect(loNormal(local({}), ['entrada'], otros)).toEqual({ concepto: 'entrada', cerca: true, rango: [14, 20] })
    expect(loNormal(local(alcala), ['entrada'], otros)).toEqual({ concepto: 'entrada', cerca: false, rango: [14, 20] })
    expect(loNormal(local({ tipo: 'pub' }), ['copa', 'cerveza'], otros)).toEqual({ concepto: 'cerveza', cerca: true, rango: [4, 4] })
    expect(loNormal(local({ tipo: 'karaoke' }), ['copa'], otros)).toBeNull()
  })
  it('la copa se estima con los más cercanos del mismo tipo', () => {
    const a = (lon: number, copa: number, x: Partial<Local> = {}) => local({ lon, precios: { copa: guia(copa) }, ...x })
    const cerca = [a(-3.7, 10), a(-3.701, 12), a(-3.702, 13), a(-3.703, 14), a(-3.704, 60)]
    expect(copaEstimada(local(), [...cerca, a(-3.8, 5), a(-3.81, 5)])).toEqual({ precio: 13, cerca: true }) // la mediana: el de 60 no manda
    expect(copaEstimada(local(), [a(-3.7, 10), a(-3.701, 13)])).toEqual({ precio: 12, cerca: true })
    expect(copaEstimada(local(), [a(-3.7, 20), a(-3.7, 20, { tipo: 'pub' }), a(2.1, 20)])).toEqual({ precio: 11, cerca: false }) // uno solo no basta
  })
  it('para estimar mandan los más cercanos, estén en el orden que estén, y a más de 20 km no cuenta nadie', () => {
    const a = (lon: number, copa: number) => local({ lon, precios: { copa: guia(copa) } })
    expect(copaEstimada(local(), [...Array(5).fill(a(-3.8, 30)), ...Array(5).fill(a(-3.7, 10))])).toEqual({ precio: 10, cerca: true })
    expect(copaEstimada(local(), [a(-3.95, 30), a(-3.95, 30), local({ precios: { cerveza: guia(3) } })])).toEqual({ precio: 11, cerca: false })
  })
  it('para ordenar por barato, lo que no consta es gratis o estimado', () => {
    const conocidos = [guia(12), guia(12)].map((copa) => local({ precios: { copa } }))
    const sale = (precios: Local['precios'], incluye?: number) => gastoEstimado(local({ precios, incluye }), conocidos)
    expect([sale({}), sale({ entrada: guia(20) }), sale({ copa: guia(9) }), sale({ entrada: guia(20) }, 1), sale({ cerveza: guia(3) }), sale({ entrada: guia(0), copa: guia(7) })]).toEqual([12, 32, 9, 20, 3, 7])
  })
  it('el nivel sale de la copa y, si no hay, de lo que se sepa', () => {
    expect(nivel(local())).toBe(0)
    expect(nivel(local({ precios: { entrada: guia(20) } }))).toBe(0)
    expect(nivel(local({ precios: { copa: guia(8), coctel: guia(20) } }))).toBe(1)
    expect(nivel(local({ precios: { copa: guia(10, 12) } }))).toBe(2)
    expect(nivel(local({ precios: { coctel: guia(12, 18) } }))).toBe(3)
    expect(nivel(local({ precios: { copa: guia(18, 25) } }))).toBe(4)
    expect(nivel(local({ precios: { cerveza: guia(3) } }))).toBe(1)
    expect(bebida(local({ precios: { cerveza: guia(3), coctel: guia(12) } }))!.concepto).toBe('coctel')
  })
  it('la copa que va con la entrada no se paga dos veces', () => {
    expect(gasto(local({ precios: { entrada: guia(20), copa: guia(10) } }))).toBe(30)
    expect(gasto(local({ precios: { entrada: guia(20), copa: guia(10) }, incluye: 1 }))).toBe(20)
    expect(gasto(local({ precios: { copa: guia(10) }, incluye: 1 }))).toBe(10)
    expect(gasto(local())).toBeNull()
  })
  it('lo que uno ha dicho se lee en cristiano', () => {
    const de = (horario: string) => dicho({ precios: { copa: 9.5 }, musica: ['pop'], ofrece: ['lgtbi'], horario })
    expect(de('Fr,Sa 23:00-06:00')).toBe('Copa 9,5 € · Vie, Sáb 23:00 – 06:00 · Pop · LGTBI+')
    expect(de('Mo-Su 20:00-02:00')).toContain('· Todos los días 20:00 – 02:00 ·')
  })
  it('lee lo que se escribe en el móvil', () => {
    expect(leePrecio('12,5')).toBe(12.5)
    expect(leePrecio(' 10 € ')).toBe(10)
    expect(leePrecio('0')).toBe(0)
    expect(leePrecio('')).toBeUndefined()
    for (const malo of ['-3', 'diez', '1e9', '12,5,5', 'NaN', 'Infinity']) expect(leePrecio(malo)).toBeNull()
  })
})

describe('de dónde sale cada dato', () => {
  const ficha = { precios: { copa: [10, 12] as [number, number] }, horario: 'Fr 23:00-06:00', musica: ['rock'], fuentes: ['https://ejemplo.es'] }
  const gente = (n: number): Resumen => ({ local_id: 'aaaaaaaaaaaa', precios: { copa: { p: 14, n }, chupito: { p: 3, n: 1 } }, musica: ['pop'], oyen: n, ofrece: [], horario: 'Sa 23:00-06:00', abren: n, n })
  it('la guía manda hasta que coinciden tres', () => {
    expect(completa(local(), ficha, gente(2)).precios.copa).toMatchObject({ rango: [10, 12], origen: 'guia' })
    expect(completa(local(), ficha, gente(3)).precios.copa).toMatchObject({ rango: [14, 14], origen: 'gente', votos: 3 })
    expect(completa(local(), ficha, gente(2)).precios.chupito).toMatchObject({ origen: 'gente', votos: 1 })
    expect(completa(local(), ficha, gente(3)).horario).toBe('Fr 23:00-06:00')
  })
  it('lo de uno rellena huecos', () => {
    const l = completa(local(), ficha, undefined, chivatazo({ precios: { copa: 99, agua: 2 }, musica: ['electrónica'] }))
    expect(l.precios).toMatchObject({ copa: { origen: 'guia' }, agua: { rango: [2, 2], origen: 'yo' } })
    expect(l.musica).toEqual(['rock', 'electrónica'])
  })
  it('tu horario manda sobre el de OpenStreetMap, y el comprobado sobre el tuyo', () => {
    const l = local({ horario: 'Mo-Su 20:00-02:00', origenHorario: 'osm' })
    const mio = chivatazo({ horario: 'Fr 24:00-30:00' })
    expect(completa(l, undefined, undefined, chivatazo({}))).toMatchObject({ horario: 'Mo-Su 20:00-02:00', origenHorario: 'osm' })
    expect(completa(l, undefined, undefined, mio)).toMatchObject({ horario: 'Fr 24:00-30:00', origenHorario: 'yo' })
    expect(completa(l, ficha, undefined, mio)).toMatchObject({ horario: 'Fr 23:00-06:00', origenHorario: 'guia' })
  })
  it('la música deducida del nombre cede ante la comprobada', () => {
    expect(completa(local({ musica: ['latina'] }), ficha).musica).toEqual(['rock'])
    expect(completa(local({ musica: ['latina'] }), undefined, gente(1)).musica).toEqual(['latina'])
    expect(completa(local({ musica: ['latina'] }), undefined, gente(3)).musica).toEqual(['pop'])
  })
  it('con la música, la gente manda si no se sabía nada o si ya son tres', () => {
    expect(completa(local(), undefined, gente(1))).toMatchObject({ musica: ['pop'], origenMusica: 'gente', oyen: 1 })
    expect(completa(local(), ficha, gente(2))).toMatchObject({ musica: ['rock'], origenMusica: undefined, oyen: undefined })
    expect(completa(local(), ficha, gente(3))).toMatchObject({ musica: ['pop'], origenMusica: 'gente', oyen: 3 })
    expect(completa(local(), undefined, undefined, chivatazo({ musica: ['indie'] }))).toMatchObject({ musica: ['indie'], origenMusica: 'yo' })
  })
  it('uno solo no cambia el horario que ya se sabe, y tres sí', () => {
    const l = local({ horario: 'Mo-Su 20:00-02:00', origenHorario: 'osm' })
    expect(completa(l, undefined, gente(2))).toMatchObject({ origenHorario: 'osm' })
    expect(completa(l, undefined, gente(3))).toMatchObject({ horario: 'Sa 23:00-06:00', origenHorario: 'gente' })
    expect(completa(local(), undefined, gente(1))).toMatchObject({ origenHorario: 'gente' })
  })
  it('el precio que solo dice uno tiene que parecerse a los de alrededor', () => {
    const conocidos = [8, 9, 10, 11, 12].map((v) => local({ precios: { copa: guia(v, v), entrada: guia(v, v) } }))
    const dice = (copa: number, n = 1, entrada = 10) => completa(local(), undefined, { ...gente(1), precios: { copa: { p: copa, n }, entrada: { p: entrada, n } } }, undefined, conocidos).precios
    expect(dice(15).copa?.rango).toEqual([15, 15]) // vez y media lo que suelen cobrar
    expect(dice(16).copa).toBeUndefined()
    expect(dice(23).copa).toBeUndefined()
    expect(dice(23, 2).copa).toBeUndefined()
    expect(dice(23, 3).copa?.votos).toBe(3)
    expect(dice(4).copa).toBeUndefined()
    expect(dice(10, 1, 0).entrada?.rango).toEqual([0, 0]) // entrar gratis se cree
    expect(dice(10, 1, 40).entrada).toBeUndefined()
    // Sin nada cerca con qué comparar, tampoco cuela cualquier cosa
    const solo = (precios: Resumen['precios']) => Object.keys(completa(local({ tipo: 'pub' }), undefined, { ...gente(1), precios }).precios)
    expect(solo({ copa: { p: 12, n: 1 }, entrada: { p: 30, n: 1 }, botella: { p: 200, n: 1 }, agua: { p: 2, n: 1 } })).toEqual(['entrada', 'copa', 'agua', 'botella'])
    expect(solo({ copa: { p: 29.99, n: 1 }, coctel: { p: 29.99, n: 2 }, entrada: { p: 99.99, n: 1 }, botella: { p: 999, n: 1 }, agua: { p: 0.5, n: 1 } })).toEqual([])
    // Con el cóctel de una guía ya se sabe a cuánto se bebe: uno solo no le planta una copa delante
    const chicote = (n: number) => Object.keys(completa(local({ tipo: 'pub' }), { precios: { coctel: [10, 14] }, fuentes: [] }, { ...gente(1), precios: { copa: { p: 11, n } } }).precios)
    expect([chicote(1), chicote(3)]).toEqual([['coctel'], ['copa', 'coctel']])
  })
  it('sin nada nuevo devuelve el mismo objeto', () => {
    const l = local()
    expect(completa(l)).toBe(l)
  })
})

describe('filtros', () => {
  const l = local({ precios: { entrada: guia(10, 20), copa: guia(8, 10) }, musica: ['electrónica', 'pop'], ofrece: ['dj', 'terraza'], horario: 'Fr 23:00-06:00' })
  const con = (f: Partial<typeof SIN_FILTROS>, x = l) => pasa(x, { ...SIN_FILTROS, ...f }, 4, [])
  it('pasa y no pasa', () => {
    expect(con({})).toBe(true)
    expect(con({ tipos: ['pub'] })).toBe(false)
    expect(con({ tipos: ['pub', 'discoteca'] })).toBe(true)
    expect(con({ musica: ['electrónica', 'rock'] })).toBe(true) // cualquiera de las músicas
    expect(con({ ofrece: ['dj', 'karaoke'] })).toBe(false) // pero todo lo que se pide
    expect(con({ copaMax: 9 })).toBe(true)
    expect(con({ copaMax: 8 })).toBe(false)
    expect(con({ entradaMax: 10 })).toBe(true)
    expect(con({ entradaMax: 5 })).toBe(false)
    expect(con({ copaMax: 9, conPrecio: true })).toBe(true)
    expect(con({ copaMax: 5 }, local({ precios: { cerveza: guia(3) } }))).toBe(false) // una caña no es una copa
  })
  it('sin entrada conocida puede ser gratis, y sin copa cuenta la estimada', () => {
    const pub = local({ tipo: 'pub' })
    expect(con({ entradaMax: 0 }, pub)).toBe(true)
    expect(con({ copaMax: 8 }, pub)).toBe(true)
    expect(con({ copaMax: 7 }, pub)).toBe(false)
    const caros = [guia(20), guia(22)].map((copa) => local({ tipo: 'pub', precios: { copa } }))
    expect(pasa(pub, { ...SIN_FILTROS, copaMax: 8 }, 4, caros)).toBe(false) // en esta zona se paga más
  })
  it('si se piden precios seguros, no vale lo que no se sabe', () => {
    expect(con({ conPrecio: true }, local())).toBe(false)
    const soloCaña = local({ precios: { cerveza: guia(3) } })
    expect([con({ conPrecio: true }, soloCaña), con({ conPrecio: true, copaMax: 20 }, soloCaña)]).toEqual([false, false]) // la caña no dice ni la entrada ni la copa
    const soloCoctel = local({ precios: { coctel: guia(15) } })
    expect([con({ copaMax: 12 }, soloCoctel), con({ copaMax: 15 }, soloCoctel)]).toEqual([false, true])
    const soloCopa = local({ precios: { copa: guia(8) } })
    expect(con({ conPrecio: true }, soloCopa)).toBe(true)
    expect(con({ conPrecio: true, copaMax: 8 }, soloCopa)).toBe(true)
    expect(con({ conPrecio: true, entradaMax: 0 }, soloCopa)).toBe(false)
  })
  it('los recién llegados', () => {
    expect(con({ nuevo: true }, local({ nuevo: true }))).toBe(true)
    expect(con({ nuevo: true }, local())).toBe(false)
  })
  it('los que aguantan hasta tarde', () => {
    expect(con({ tarde: true }, local({ censo: 'discoteca' }))).toBe(true)
    expect(con({ tarde: true }, local({ censo: 'copas' }))).toBe(false)
  })
  it('cuenta los puestos', () => expect(cuantos({ ...SIN_FILTROS, tipos: ['pub'], zonas: [28001, 28002], abierto: true, copaMax: 0 })).toBe(4))
  it('dice qué zonas hay puestas', () => {
    const z = (i: number, nombre: string, ciudad: number) => ({ i, nombre, ciudad, esBarrio: true, punto: [0, 0] as [number, number], n: 1 })
    const lugares = {
      zonas: { 1: z(1, 'Centro', 1), 2: z(2, 'Puerto', 1), 3: z(3, 'Playa', 3) },
      ciudades: { 1: { i: 1, nombre: 'Cádiz', provincia: 'Cádiz', punto: [0, 0] as [number, number], n: 2 } },
    }
    expect(nombreZonas([2], lugares)).toBe('Puerto')
    expect(nombreZonas([2, 1], lugares)).toBe('Cádiz')
    expect(nombreZonas([1, 3], lugares)).toBe('2 zonas')
  })
  it('busca sin tildes y prefiere el principio', () => {
    expect(parecido('La Vía Láctea', norma('VIA'))).toBe(2)
    expect(parecido('Vía Láctea', norma('via l'))).toBe(3)
    expect(parecido('Octavia', norma('via'))).toBe(1)
    expect(parecido('Malasaña', norma('malasana'))).toBe(4)
    expect(parecido('Penta', norma('x'))).toBe(0)
  })
  it('perdona las erratas de las tantas', () => {
    expect(erratas('Tupperware', 'tuperware')).toBe(1)
    expect(erratas('La Vía Láctea', 'via latea')).toBe(1)
    expect(erratas('Teatro Kapital', 'kapitol')).toBe(1)
    expect(erratas('El Penta', 'penta')).toBe(0)
    expect(erratas('El Penta', 'zzqqxx')).toBeGreaterThan(3)
    expect([casi('Torrejón de Ardoz', 'torejon'), casi('Móstoles', 'mostolez'), casi('Sol', 'sal'), casi('Getafe', 'zzqqxx')]).toEqual([true, true, false, false])
  })
  it('lo de aquí va antes que lo de otra provincia aunque se llame igual que lo buscado', () => {
    const de = (p: number, m: number) => ({ p, m })
    const [santiago, teatro, reves, vecino] = [de(4, 480_000), de(2, 1200), de(1, 300), de(2, 400)]
    expect([santiago, reves, teatro, vecino].sort(porCerca)).toEqual([vecino, teatro, santiago, reves])
  })
})

describe('rutas', () => {
  const en = (id: string, lon: number) => local({ id, lon })
  it('acorta el paseo sin mover la primera parada', () => {
    const orden = ordenaCerca([en('a', -3.7), en('b', -3.67), en('c', -3.69), en('d', -3.68)]).map((l) => l.id)
    expect(orden).toEqual(['a', 'c', 'd', 'b'])
  })
  it('también con muchas paradas y sin perder ninguna', () => {
    const muchas = Array.from({ length: 15 }, (_, i) => en(`p${i}`, -3.7 + ((i * 7) % 15) / 100))
    const orden = ordenaCerca(muchas)
    expect(new Set(orden.map((l) => l.id)).size).toBe(15)
    const m = (ls: Local[]) => largo(ls.map((l) => [l.lon, l.lat]))
    expect(orden[0].id).toBe('p0')
    expect(m(orden)).toBeLessThan(m(muchas))
  })
  it('una o dos paradas se quedan como están', () => {
    const dos = [en('a', -3.7), en('b', -3.6)]
    expect(ordenaCerca(dos)).toBe(dos)
    expect(minutosAPie(0)).toBe(1)
  })
  it('se abre en Google Maps, andando y con todas las paradas', () => {
    const u = new URL(enlaceRuta([en('a', -3.7), en('b', -3.69), en('c', -3.68)]))
    expect(Object.fromEntries(u.searchParams)).toEqual({ api: '1', travelmode: 'walking', origin: '40.42,-3.7', waypoints: '40.42,-3.69', destination: '40.42,-3.68' })
    expect(new URL(enlaceRuta([en('a', -3.7)])).searchParams.has('origin')).toBe(false)
  })
})

describe('entradas', () => {
  it('primero la taquilla, luego su web y, si no, a buscar', () => {
    expect(entradas({ ...local({ taquilla: 'https://xceed.me/x' }), web: 'otra.es' }, 'Madrid')).toEqual({ url: 'https://xceed.me/x', clase: 'taquilla' })
    expect(entradas({ ...local(), web: 'site.fourvenues.com/es/x' }, 'Madrid')).toEqual({ url: 'https://site.fourvenues.com/es/x', clase: 'taquilla' })
    expect(entradas({ ...local(), web: 'http://prueba.es' }, 'Madrid')).toEqual({ url: 'http://prueba.es', clase: 'web' })
    expect(entradas(local(), 'Madrid')).toMatchObject({ clase: 'busqueda', url: 'https://www.google.com/search?q=entradas%20La%20Prueba%20Madrid' })
  })
  it('un pub sin entrada no la vende', () => {
    expect(entradas(local({ tipo: 'pub' }), 'Madrid')).toBeNull()
    expect(entradas(local({ tipo: 'pub', precios: { entrada: guia(0) } }), 'Madrid')).toBeNull()
    expect(entradas(local({ tipo: 'pub', precios: { entrada: guia(5) } }), 'Madrid')).not.toBeNull()
  })
  it('una red social o una guía no son su web', () => {
    for (const web of ['https://twitter.com/x', 'm.facebook.com/x', 'discotecasgratis.com/x', 'https://share.google/x', 'maps.app.goo.gl/x', 'www.tripadvisor.es/x']) {
      expect(entradas({ ...local(), web }, 'Madrid')!.clase, web).toBe('busqueda')
    }
    for (const web of ['pubtwitter.com', 'linktr.ee/x', 'x-club.es']) expect(entradas({ ...local(), web }, 'Madrid')!.clase, web).toBe('web')
  })
  it('no se deja engañar por un dominio parecido', () => expect(entradas({ ...local(), web: 'noesdice.fm' }, 'Madrid')!.clase).toBe('web'))
  it('la ficha de Google Maps se busca por nombre y dirección', () =>
    expect(decodeURIComponent(enlaceMaps({ ...local(), dir: 'Calle Falsa, 1' }, 'Madrid'))).toContain('query=La Prueba, Calle Falsa, 1, Madrid'))
})

describe('mis datos', () => {
  const ruta = { id: 'r1', nombre: 'Lío', paradas: ['a', 'b', 'a'] }
  const cambios: Cambio[] = [
    { que: 'favorito', id: 'a', si: true }, { que: 'favorito', id: 'b', si: true }, { que: 'favorito', id: 'a', si: true },
    { que: 'ruta', ruta }, { que: 'ruta', ruta: { id: 'r2', nombre: 'Otra', paradas: [] } }, { que: 'ruta', ruta: { ...ruta, nombre: 'Lío gordo' } },
    { que: 'aporte', aporte: chivatazo({ precios: { copa: 9 } }) }, { que: 'aporte', aporte: chivatazo({ precios: { copa: 10 } }) },
  ]
  const d = cambios.reduce(aplica, NADA)
  it('apunta sin repetir', () => {
    expect(d.favoritos).toEqual(['a', 'b'])
    expect(d.rutas).toEqual([{ id: 'r2', nombre: 'Otra', paradas: [] }, { id: 'r1', nombre: 'Lío gordo', paradas: ['a', 'b'] }])
    expect(d.aportes).toEqual([chivatazo({ precios: { copa: 10 } })])
  })
  it('borra', () => {
    const v = ([{ que: 'favorito', id: 'a', si: false }, { que: 'favorito', id: 'b', si: false }, { que: 'borra-ruta', id: 'r1' }, { que: 'borra-ruta', id: 'r2' }, { que: 'borra-aporte', id: 'aaaaaaaaaaaa' }] as Cambio[]).reduce(aplica, d)
    expect(v).toEqual(NADA)
  })
  it('lo del móvil sube a la cuenta en el mismo orden', () => expect(comoCambios(d).reduce(aplica, NADA)).toEqual(d))
})

it('la clave del marcador va y vuelve', () => {
  const p: Placa = { tipo: 'directo', nivel: 3, entrada: '10-15€', copa: '', abierto: true }
  expect(leePlaca(clavePlaca(p))).toEqual(p)
  expect(leePlaca('otra-cosa')).toBeNull()
})

it('lo que se ve al arrancar rodea el centro de Madrid', () => {
  const [oeste, sur, este, norte] = vistaInicial(390, 844, { arriba: 118, abajo: 132, izquierda: 0 })
  expect(CENTRO[0] - oeste).toBeCloseTo(este - CENTRO[0], 6)
  expect((este - oeste) * 111.32 * Math.cos((40.42 * Math.PI) / 180)).toBeCloseTo(2.65, 1) // kilómetros de lado a lado
  expect((norte - sur) * 111.2).toBeCloseTo((2.65 * (844 - 118 - 132)) / 390, 1)
  expect(sur).toBeLessThan(CENTRO[1])
  // En un ordenador, el panel tapa la izquierda
  expect(vistaInicial(1280, 800, { arriba: 128, abajo: 20, izquierda: 496 })[0]).toBeGreaterThan(vistaInicial(1280, 800, { arriba: 128, abajo: 20, izquierda: 0 })[0])
})
