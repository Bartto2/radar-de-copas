import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { api, RUTAS } from './adaptadores/http.ts'
import { gente } from './casos/datos.ts'
import { NoVale } from './dominio/errores.ts'
import { permite } from './dominio/permisos.ts'
import { buzon, persona, leeAlias, leeCambio, leeCambios, leeCodigo, leeCorreo, leeLocal, leeToken, leeUuid, objeto } from './dominio/reglas.ts'
import { deFiar, resume } from './dominio/resumen.ts'
import { MAX_SUENA, MUSICAS } from './dominio/tipos.ts'
import type { Aporte } from './dominio/tipos.ts'
import type { Puertos } from './puertos.ts'
import { redDe } from './worker.ts'

const L = '28ae19f4bda1'
const U = 'aaaaaaaa-1111-4111-8111-111111111111'
const aporte: Aporte = { local_id: L, precios: { copa: 9.999, entrada: 0 }, musica: ['pop', 'rock', 'pop'], ofrece: [], horario: 'Fr,Sa 24:30-30:00' }

describe('la arquitectura', () => {
  // Las dependencias van siempre hacia dentro: el dominio no conoce a nadie, y los casos de uso solo a los puertos
  const puede: Record<string, RegExp> = {
    dominio: /^\.\//,
    casos: /^(\.\/|\.\.\/(dominio\/|puertos\.ts))/,
    adaptadores: /^(\.\/|\.\.\/(dominio\/|casos\/|puertos\.ts))/,
  }
  it.each(Object.keys(puede))('%s solo importa lo que puede', (capa) => {
    const carpeta = new URL(`./${capa}/`, import.meta.url)
    for (const f of readdirSync(carpeta)) {
      const texto = readFileSync(new URL(f, carpeta), 'utf8')
      for (const [, de] of texto.matchAll(/from '([^']+)'/g)) expect(de, `${capa}/${f}`).toMatch(puede[capa])
      if (capa !== 'adaptadores') expect(texto, `${capa}/${f} no sabe de HTTP ni de bases de datos`).not.toMatch(/\bfetch\(|\bRequest\b|\bResponse\b|SELECT|INSERT/)
    }
  })
  it('ninguna orden de la base de datos lleva nada pegado', () => {
    const d1 = readFileSync(new URL('./adaptadores/d1.ts', import.meta.url), 'utf8')
    const pegado = [...new Set([...d1.matchAll(/`[^`]*?\$\{([^}]+)\}/g)].map((m) => m[1]))]
    expect(pegado.sort()).toEqual(['AVISOS', 'provincia', 'tabla']) // un trozo de orden fijo, escrito ahí; un valor, que no es una orden, y una lista también escrita ahí
  })
})

describe('los permisos', () => {
  it('cada cual entra donde puede', () => {
    expect([null, 'usuario', 'admin'].map((rol) => ['publico', 'usuario', 'admin'].map((a) => permite(a as 'admin', rol as 'admin'))))
      .toEqual([[true, false, false], [true, true, false], [true, true, true]])
  })
  it('todas las rutas dicen de quién son, y sin cuenta solo se lee o se entra', () => {
    const publicas = [...RUTAS].flatMap(([camino, m]) => Object.entries(m).filter(([, r]) => r.acceso === 'publico').map(([metodo]) => `${metodo} ${camino}`))
    expect(publicas.filter((r) => !/^GET \/api\/gente\/\d\d$/.test(r)).sort()).toEqual([
      'GET /api/entrar/apple', 'GET /api/entrar/apple/vuelta', 'GET /api/entrar/google', 'GET /api/entrar/google/vuelta', 'GET /api/sesion',
      'POST /api/entrar/codigo', 'POST /api/entrar/correo',
    ])
    expect([...RUTAS].flatMap(([camino, m]) => Object.entries(m).filter(([, r]) => r.acceso === 'admin').map(([metodo]) => `${metodo} ${camino}`)).sort())
      .toEqual(['GET /api/moderar', 'POST /api/moderar/bueno', 'POST /api/moderar/retirar', 'POST /api/moderar/vetar'])
  })
})

describe('la puerta', () => {
  // Lo que el servidor local no deja probar en tests/ataques.mjs, porque arregla esa cabecera antes de que llegue
  const almacen = { sesion: async () => ({ id: U, alias: 'Ana', rol: 'usuario', vence: Date.now() + 1e10 }), cierraSesion: async () => {} }
  const puerta = api({ almacen, freno: { general: async () => true, pasa: async () => true }, identidades: {}, firma: async (t: string) => t, ahora: Date.now } as unknown as Puertos)
  const sale = (origin: string) => puerta(new Request('https://radar.example/api/salir', {
    method: 'POST', headers: { origin, cookie: `__Host-sesion=${'a'.repeat(43)}`, 'content-type': 'application/json' }, body: '{"todos":false}',
  }), '1.1.1.1')
  it('solo acepta cambios desde la propia app, con el mismo candado', async () => {
    expect((await sale('https://radar.example')).status).toBe(204)
    for (const o of ['http://radar.example', 'https://radar.example.malo.example', 'https://otro.radar.example', 'https://radar.example:8443', 'null', '']) expect((await sale(o)).status, o).toBe(403)
  })
})

describe('lo que llega de fuera', () => {
  it('acepta lo que manda la app', () => {
    expect(leeCambio({ que: 'favorito', id: L, si: true })).toEqual({ que: 'favorito', id: L, si: true })
    expect(leeCambio({ que: 'aporte', aporte })).toEqual({ que: 'aporte', aporte: { ...aporte, precios: { copa: 10, entrada: 0 }, musica: ['pop', 'rock'] } })
    expect(leeCambio({ que: 'ruta', ruta: { id: U, nombre: '  Cumple 🏳️‍🌈 ', paradas: [L, L] } })).toEqual({ que: 'ruta', ruta: { id: U, nombre: 'Cumple 🏳️‍🌈', paradas: [L] } })
    expect(leeCambio({ que: 'borra-ruta', id: U })).toEqual({ que: 'borra-ruta', id: U })
    expect(leeCambio({ que: 'borra-aporte', id: L })).toEqual({ que: 'borra-aporte', id: L })
    expect(leeCorreo('  Ana.Pi+x@Ejemplo.ES ')).toBe('ana.pi+x@ejemplo.es')
  })

  const ruta = { id: U, nombre: 'x', paradas: [] }
  const malos: [string, unknown][] = [
    ['nada', null], ['una lista', []], ['un texto', 'favorito'], ['sin decir qué', {}], ['algo inventado', { que: 'hazme-admin' }],
    ['un campo de más', { que: 'favorito', id: L, si: true, usuario: U }], ['un campo de menos', { que: 'favorito', id: L }],
    ['un sí que no lo es', { que: 'favorito', id: L, si: 'true' }], ['un local que no lo es', { que: 'favorito', id: "28' OR 1=1", si: true }],
    ['un local en mayúsculas', { que: 'favorito', id: L.toUpperCase(), si: true }], ['una provincia que no existe', { que: 'favorito', id: '99ae19f4bda1', si: true }],
    ['un local con salto de línea', { que: 'favorito', id: `${L}\n`, si: true }], ['un local en una lista', { que: 'favorito', id: [L], si: true }],
    ['una ruta sin nombre', { que: 'ruta', ruta: { ...ruta, nombre: ' \u200b ' } }], ['un nombre de 61', { que: 'ruta', ruta: { ...ruta, nombre: 'a'.repeat(61) } }],
    ['una ruta con otro id', { que: 'ruta', ruta: { ...ruta, id: '1' } }], ['21 paradas', { que: 'ruta', ruta: { ...ruta, paradas: Array(21).fill(L) } }],
    ['una parada que no es', { que: 'ruta', ruta: { ...ruta, paradas: [null] } }], ['la ruta con dueño', { que: 'ruta', ruta: { ...ruta, usuario: U } }],
    ...[{ copa: -1 }, { copa: 2001 }, { copa: '9' }, { copa: null }, { copa: NaN }, { beso: 1 }, [1], null, JSON.parse('{"__proto__": 1}'), { constructor: 1 }]
      .map((precios): [string, unknown] => [`precios ${JSON.stringify(precios)}`, { que: 'aporte', aporte: { ...aporte, precios } }]),
    ['música inventada', { que: 'aporte', aporte: { ...aporte, musica: ['gregoriano'] } }], ['algo que nadie ofrece', { que: 'aporte', aporte: { ...aporte, ofrece: ['__proto__'] } }],
    ['un horario raro', { que: 'aporte', aporte: { ...aporte, horario: 'cuando quiera' } }], ['un horario con cola', { que: 'aporte', aporte: { ...aporte, horario: 'Fr 23:00-06:00; DROP TABLE aportes' } }],
  ]
  it.each(malos)('no se traga %s', (_, x) => { expect(() => leeCambio(x)).toThrow(NoVale) })

  it('ni lotes vacíos o enormes, ni códigos, tokens o correos que no lo son', () => {
    for (const x of [null, [], {}, Array(41).fill({ que: 'favorito', id: L, si: true })]) expect(() => leeCambios(x)).toThrow(NoVale)
    for (const x of ['1234567', '123456789', '1234567a', 12345678, '１２３４５６７８']) expect(() => leeCodigo(x)).toThrow(NoVale)
    for (const x of [undefined, '', 'a'.repeat(42), `${'a'.repeat(42)};`]) expect(() => leeToken(x)).toThrow(NoVale)
    for (const x of ['ana', 'ana@', '@x.es', 'a b@x.es', 'ana@x', 'ana@x.es\nbcc: otro@x.es', 'ana@x.es,otro@x.es', '"a"@x.es', `${'a'.repeat(65)}@x.es`, ['a@x.es'], 'ана@x.es']) {
      expect(() => leeCorreo(x), JSON.stringify(x)).toThrow(NoVale)
    }
    expect(() => leeUuid(U.toUpperCase())).toThrow(NoVale)
    expect(() => leeLocal(undefined)).toThrow(NoVale)
    expect(() => objeto({ a: 1 }, 'a', 'b')).toThrow(NoVale)
    expect(() => objeto(Object.create({ a: 1, b: 2 }), 'a', 'b')).toThrow(NoVale)
  })

  it('a los nombres les quita lo que no se ve', () => {
    expect(leeAlias('Ana\u202e\u0000 Pi\u200b')).toBe('Ana Pi')
    expect(leeAlias('<b>Ana</b>')).toBe('<b>Ana</b>') // la app lo enseña tal cual, como texto
    expect(() => leeAlias('\u0000\u202e')).toThrow(NoVale)
    expect(leeAlias('🍸'.repeat(30))).toBe('🍸'.repeat(30))
  })

  it('sabe qué correos llegan al mismo buzón', () => {
    for (const de of [buzon, persona]) expect(['a.n.a+1@gmail.com', 'ana@googlemail.com', 'ana@gmail.com'].map(de)).toEqual(Array(3).fill('ana@gmail.com'))
    expect(['Ana.b+1@hotmail.es', 'ana.b+x+y@icloud.com', 'ana.b+1@hotmail.es.malo.com'].map((c) => persona(c.toLowerCase()))).toEqual(['ana.b@hotmail.es', 'ana.b@icloud.com', 'ana.b+1@hotmail.es.malo.com'])
    for (const d of ['outlook.com', 'outlook.es', 'live.com', 'me.com', 'mac.com', 'proton.me', 'protonmail.com']) expect(persona(`ana+1@${d}`)).toBe(`ana@${d}`)
    expect(persona('ana+1@mioutlook.com')).toBe('ana+1@mioutlook.com')
    // En otro sitio, ana+1 puede ser otra persona: si fueran la misma cuenta, entraría en la de Ana
    expect([buzon('a.na+1@ejemplo.es'), persona('a.na+1@ejemplo.es')]).toEqual(['a.na@ejemplo.es', 'a.na+1@ejemplo.es'])
  })

  it('una casa entera de IPv6 cuenta como una red', () => {
    expect(redDe('83.44.1.2')).toBe('83.44.1.2')
    expect(redDe('2a0c:5a80:1:2:3:4:5:6')).toBe('2a0c:5a80:1:2')
    expect(redDe('2a0c:5a80:1:2::9')).toBe('2a0c:5a80:1:2')
    expect(redDe('2a0c:5a80::9')).toBe('2a0c:5a80:0:0')
  })
})

describe('el resumen de lo que cuenta la gente', () => {
  const de = (x: Partial<Aporte>): Aporte => ({ local_id: L, precios: {}, musica: [], ofrece: [], horario: null, ...x })
  it('da la media, lo que repite la mitad y cuántos son, y nada más', () => {
    expect(resume(L, [
      de({ precios: { copa: 10, entrada: 0 }, musica: ['electrónica'], horario: 'Fr,Sa 24:30-30:00' }),
      de({ precios: { copa: 12.5 }, musica: ['electrónica', 'rock'] }),
      de({ precios: { copa: 900 }, musica: ['electrónica'] }),
      de({}),
    ])).toEqual({ local_id: L, precios: { copa: { p: 11.25, n: 2 }, entrada: { p: 0, n: 1 } }, musica: ['electrónica'], oyen: 3, ofrece: [], horario: 'Fr,Sa 24:30-30:00', abren: 1, n: 4 })
    expect(resume(L, [de({ precios: { copa: 9 } }), de({ precios: { copa: 10.5 } })]).precios.copa).toEqual({ p: 9.75, n: 2 })
  })
  it('de la música sale lo que suele sonar: lo que repite la mitad o, si cada uno dice una cosa, lo más repetido', () => {
    const suena = (...xs: string[][]) => { const { musica, oyen } = resume(L, xs.map((musica) => de({ musica }))); return [musica, oyen] }
    expect(suena([])).toEqual([[], 0])
    expect(suena(['pop'], [], ['pop', 'rock'], ['pop'])).toEqual([['pop'], 3])
    expect(suena(['pop'], ['pop'], ['rock'], ['indie'], ['latina'])).toEqual([['pop'], 5])
    expect(suena(['pop'], ['rock'], ['indie'])).toEqual([['indie', 'pop', 'rock'], 3])
    expect(suena(['pop', 'rock'], ['pop', 'rock'], ['pop'])[0]).toEqual(['pop', 'rock'])
    expect((suena([...MUSICAS])[0] as string[]).length).toBe(MAX_SUENA) // quien lo marca todo no dice nada
  })
  it('lo que ofrece lo tienen que decir dos, y lo que es para bromas, tres', () => {
    const ofrece = (...xs: string[][]) => resume(L, xs.map((x) => de({ ofrece: x }))).ofrece
    expect(ofrece(['lgtbi', 'dj'])).toEqual([])
    expect(ofrece(['lgtbi', 'dj', 'accesible'], ['lgtbi', 'dj', 'accesible'])).toEqual(['dj'])
    expect(ofrece(['lgtbi'], ['lgtbi'], ['lgtbi', 'accesible'])).toEqual(['lgtbi'])
    expect(ofrece(['dj'], ['dj'], ['karaoke'], ['karaoke'])).toEqual(['dj', 'karaoke'])
    expect(ofrece(...Array(3).fill(['lgtbi', 'dj']), ...Array(9).fill([]))).toEqual(['dj', 'lgtbi']) // quien calla no lleva la contraria…
    expect(ofrece(...Array(3).fill(['lgtbi', 'dj']), ...Array(10).fill([]))).toEqual(['dj']) // …salvo que sean muchos y sea para bromas
    expect(ofrece(['lgtbi'], ['lgtbi'], ['lgtbi'], ['dj'], ['dj'], ['dj'], ['dj'])).toEqual(['dj']) // tres graciosos contra cuatro
  })
  it('dice cuántos dan el mismo horario', () => {
    const [a, b] = ['Fr 23:00-06:00', 'Sa 23:00-06:00']
    expect(resume(L, [a, b, b].map((horario) => de({ horario })))).toMatchObject({ horario: b, abren: 2 })
    expect(resume(L, [de({})])).toMatchObject({ horario: null, abren: 0 })
    for (const n of [1, 3]) expect(resume(L, [...Array(n).fill(a), ...Array(n).fill(b)].map((horario) => de({ horario })))).toMatchObject({ horario: null, abren: 0 }) // empate
    const parecidos = ['Fr 23:00-05:00', 'Fr 23:30-06:00', 'Fr 23:00-05:30', 'Fr 24:00-30:00']
    expect(resume(L, [b, b, b, ...parecidos].map((horario) => de({ horario })))).toMatchObject({ horario: null, abren: 0 }) // tres compinchados no mandan
  })
  it('a quien miente por costumbre no se le cree en ningún sitio de esa provincia', () => {
    const sitios = ['28aaaaaaaaa1', '28aaaaaaaaa2', '28aaaaaaaaa3', '28aaaaaaaaa4']
    const dice = (usuario: string, copa: number, cuales = sitios) => cuales.map((local_id) => ({ ...de({ precios: { copa } }), local_id, usuario }))
    const quedan = (...xs: ReturnType<typeof dice>[]) => [...new Set(deFiar(xs.flat()).map((a) => a.usuario))].join('')
    const verdad = [dice('a', 10), dice('b', 11), dice('c', 9)]
    expect(quedan(...verdad, dice('z', 25, sitios.slice(0, 3)), dice('z', 28, ['28bbbbbbbbb1']))).toBe('abc')
    expect(quedan(...verdad, dice('z', 1))).toBe('abc') // tirando para abajo, igual
    expect(quedan(...verdad, dice('z', 25, sitios.slice(0, 2)))).toBe('abcz') // dos veces, un despiste
    expect(quedan(...verdad, dice('z', 0))).toBe('abcz') // a unos les sale gratis y a otros no
    expect(quedan(...verdad.slice(0, 2), dice('z', 25))).toBe('abz') // dos no bastan para desmentir a nadie
    const muchos = Array.from({ length: 4 }, (_, i) => `28ccccccccc${i}`)
    expect(quedan(...verdad, dice('z', 25), ...['a', 'b', 'c', 'z'].map((u) => dice(u, 10, muchos)))).toBe('abcz') // acierta tantas como falla
    expect(quedan(...verdad, dice('z', 20))).toBe('abcz') // el doble justo aún no es mentir
    // Tres compinchados no echan a quien ha contado muchos sitios, y si van empatados no se echa a nadie
    expect(quedan(dice('a', 10, [...sitios.slice(0, 3), ...muchos, '28ddddddddd1', '28ddddddddd2', '28ddddddddd3']), dice('x', 25), dice('y', 25), dice('z', 25))).toBe('axyz')
    expect(quedan(...verdad, dice('x', 25), dice('y', 25), dice('z', 25))).toBe('abcxyz')
    expect(quedan(...verdad, dice('y', 25), dice('z', 25))).toBe('abc') // dos contra tres, sí
    // Al que desmienten más de tres no le vale contar otros muchos sitios; si son los mismos tres, uno de cada tres
    const mas = (n: number) => Array.from({ length: n }, (_, i) => `28eeeeeeeee${i}`)
    expect(quedan(...verdad, dice('d', 10, sitios.slice(0, 1)), dice('z', 25, sitios.slice(0, 3)), dice('z', 10, mas(9)))).toBe('abcd')
    expect([6, 7].map((n) => quedan(...verdad, dice('z', 25, sitios.slice(0, 3)), dice('z', 10, mas(n))))).toEqual(['abc', 'abcz'])
    const varios = (usuario: string, cerveza: number) => sitios.map((local_id) => ({ ...de({ precios: { copa: 10, cerveza } }), local_id, usuario }))
    expect(quedan(varios('a', 5), varios('b', 5), varios('c', 5), varios('z', 15))).toBe('abc') // acertar en la copa no tapa la cerveza
  })
  it('lo de un año, sin quien miente por costumbre', async () => {
    const sitios = [1, 2, 3].map((i) => `28aaaaaaaaa${i}`)
    const todos = Object.entries({ a: 10, b: 10, c: 10, z: 25 }).flatMap(([usuario, copa]) => sitios.map((local_id) => ({ ...de({ precios: { copa } }), local_id, usuario })))
    const pedido: unknown[] = []
    const p = { ahora: () => 1e12, almacen: { aportesDe: async (...x: unknown[]) => { pedido.push(...x); return todos } } } as unknown as Puertos
    expect((await gente(p, '28')).map((r) => [r.local_id, r.n])).toEqual(sitios.map((s) => [s, 3]))
    expect(pedido).toEqual(['28', 1e12 - 365 * 86400_000, 3])
  })
  it('los disparates no cuentan, salvo que lo digan tres', () => {
    const copa = (...xs: number[]) => resume(L, xs.map((x) => de({ precios: { copa: x } }))).precios.copa
    expect(copa(1000)).toBeUndefined()
    expect(copa(30, 50)).toBeUndefined()
    expect(copa(10, 1000)).toEqual({ p: 10, n: 1 })
    expect(copa(10, 29)).toEqual({ p: 10, n: 1 }) // uno contra uno, el barato
    expect(copa(10, 20)).toEqual({ p: 15, n: 2 })
    expect(copa(10, 10, 15, 20)).toEqual({ p: 11.67, n: 3 })
    for (const mitad of [2, 3, 4]) expect(copa(...Array(mitad).fill(10), ...Array(mitad).fill(24))).toBeUndefined() // empate: manda la guía
    expect(copa(10, 11, 13, 24, 24, 24)).toBeUndefined() // y si los honrados no dicen todos lo mismo, igual
    expect(copa(32, 35, 38)).toEqual({ p: 35, n: 3 }) // si es verdad, sale
    expect(copa(10, 11, 12, 25, 1)).toEqual({ p: 11, n: 3 })
    expect(copa(10, 10, 15)).toEqual({ p: 11.67, n: 3 }) // justo una vez y media: cuenta
    expect(copa(10, 10, 15.1)).toEqual({ p: 10, n: 2 }) // un poco más, ya no
    expect(copa(10, 10, 11, 9, 900, 900, 900)).toEqual({ p: 10, n: 4 }) // tres graciosos contra cuatro
    expect(resume(L, [0, 15].map((entrada) => de({ precios: { entrada } }))).precios.entrada).toBeUndefined() // 7,50 € no los cobra nadie
    expect(resume(L, [de({ precios: { entrada: 0 } }), de({ precios: { entrada: 0 } }), de({ precios: { entrada: 15 } })]).precios.entrada).toEqual({ p: 0, n: 2 })
  })
})
