import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { leeHorario } from './horario'
import { CENSO, CONCEPTOS, MUSICAS, OFERTAS, TIPOS } from './tipos'
import type { Ficha } from './tipos'

/** Repasa los datos que se publican en public/datos. */
const lee = (n: string) => JSON.parse(readFileSync(`public/datos/${n}.json`, 'utf8'))
const madrid: any[][] = lee('madrid')
const locales: any[][] = [...madrid, ...lee('resto')]
const { zonas, ciudades, provincias, tipos, censo } = lee('zonas')
const fichas: Record<string, Ficha> = lee('fichas').fichas
const porId = new Map(locales.map((l) => [l[0], l]))
const malos = (f: (l: any[]) => boolean) => locales.filter((l) => !f(l)).slice(0, 5)

it('hay locales de sobra, también en Madrid', () => {
  expect(locales.length).toBeGreaterThan(20_000)
  expect(madrid.length).toBeGreaterThan(2000)
  expect(tipos).toEqual(TIPOS)
})
it('cada local tiene lo suyo y cae en España', () => {
  expect(porId.size).toBe(locales.length)
  expect(malos((l) => /^[0-9a-f]{12}$/.test(l[0]) && l[1].trim().length > 1 && l[2] < TIPOS.length && Boolean(zonas[l[5]]))).toEqual([])
  expect(malos((l) => l[3] > -18.5 && l[3] < 4.6 && l[4] > 27.4 && l[4] < 44)).toEqual([])
  expect(malos((l) => !l[7] || /^\d{5}$/.test(l[7]))).toEqual([])
  expect(malos((l) => !l[8] || URL.canParse(/^https?:/.test(l[8]) ? l[8] : `https://${l[8]}`))).toEqual([])
  expect(malos((l) => (l[12] ? leeHorario(l[12]).length > 0 && l[15] >= 2021 : !l[15]))).toEqual([]) // y de qué año es
  expect(malos((l) => [...(l[13] || [])].every((m) => MUSICAS.includes(m)) && [...(l[14] || [])].every((o) => OFERTAS.includes(o)))).toEqual([])
})
it('el censo solo habla de Madrid y de casi toda su noche', () => {
  expect(censo.clases).toEqual(CENSO)
  expect(malos((l) => !l[16] || CENSO[l[16] - 1] === 'baja' || (CENSO[l[16] - 1] && ciudades[zonas[l[5]][2]][0] === 'Madrid'))).toEqual([])
  expect(madrid.filter((l) => l[16] && !['cerrado', 'baja'].includes(CENSO[l[16] - 1])).length).toBeGreaterThan(1000)
})
it('las zonas apuntan a ciudades y provincias que existen y todas tienen nombre', () => {
  expect(zonas.every((z: any[]) => z[0] && ciudades[z[2]])).toBe(true)
  expect(ciudades.every((c: any[]) => c[0] && provincias[c[1]])).toBe(true)
  expect(ciudades[0][0]).toBe('Madrid') // la app arranca en la ciudad 0
  for (const f of lee('barrios').features) expect(zonas[f.id][3]).toBe(1)
})
it('cada ficha es de un local, con precios lógicos y fuente', () => {
  for (const [id, f] of Object.entries(fichas)) {
    const quien = porId.get(id)?.[1]
    expect(quien, id).toBeTruthy()
    expect(f.fuentes.length, quien).toBeGreaterThan(0)
    for (const u of f.fuentes) expect(new URL(u).protocol, quien).toMatch(/^https?:$/)
    if (f.taquilla) expect(new URL(f.taquilla).protocol, quien).toBe('https:') // ahí se paga
    for (const [k, [min, max]] of Object.entries(f.precios ?? {})) {
      expect(CONCEPTOS, quien).toContain(k)
      expect(min >= 0 && min <= max && max <= 2000, `${quien}: ${k}`).toBe(true)
    }
    if (f.horario) expect(leeHorario(f.horario).length, quien).toBeGreaterThan(0)
    for (const m of f.musica ?? []) expect(MUSICAS, quien).toContain(m)
    for (const o of f.ofrece ?? []) expect(OFERTAS, quien).toContain(o)
  }
})
it('los cambios cuadran con lo publicado', () => {
  const { fecha, nuevos, cerrados } = lee('cambios')
  expect(fecha).toMatch(/^20\d\d-\d\d-\d\d$/)
  expect(Object.keys(nuevos).filter((id) => !porId.has(id))).toEqual([])
  expect(Object.keys(cerrados).filter((id) => porId.has(id))).toEqual([])
})
it('las rutas de la casa llevan a sitios que existen', () => {
  for (const r of lee('rutas')) {
    expect(r.paradas.length, r.nombre).toBeGreaterThan(2)
    for (const p of r.paradas) expect(porId.has(p), r.nombre).toBe(true)
  }
})
