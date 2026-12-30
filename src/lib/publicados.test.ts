import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { leeHorario } from './horario'
import { COPA_NORMAL } from './precio'
import { CENSO, CONCEPTOS, MUSICAS, OFERTAS, TIPOS } from './tipos'
import type { Ficha } from './tipos'

/** Repasa los datos que se publican en public/datos. */
const lee = (n: string) => JSON.parse(readFileSync(`public/datos/${n}.json`, 'utf8'))
const espana = lee('espana')
const codigos = readdirSync('public/datos').flatMap((n) => n.match(/^(\d\d)\.json$/)?.[1] ?? [])
const provincias: [codigo: string, datos: any, detalle: any][] = codigos.map((c) => [c, lee(c), lee(`${c}-d`)])
const locales: any[][] = provincias.flatMap(([, d]) => d.locales)
const detalles: any[][] = provincias.flatMap(([, , d]) => d.locales)
const porId = new Map(locales.map((l) => [l[0], l]))
// URL.canParse de Node 22 falla a ratos con las eñes, en cuanto V8 la optimiza
const esWeb = (u: string) => { try { return Boolean(new URL(/^https?:/.test(u) ? u : `https://${u}`)) } catch { return false } }
const malos = (f: (l: any[], d: any[]) => boolean) => locales.filter((l, i) => !f(l, detalles[i])).slice(0, 5)

it('hay locales de sobra en las 52 provincias, también en Madrid', () => {
  expect(codigos.length).toBe(52)
  expect(locales.length).toBeGreaterThan(20_000)
  expect(provincias.find(([c]) => c === '28')![1].locales.length).toBeGreaterThan(2000)
  expect(espana.tipos).toEqual(TIPOS)
  expect(espana.clases).toEqual(CENSO)
})
it('cada local tiene lo suyo y cae en su provincia', () => {
  expect(porId.size).toBe(locales.length)
  for (const [c, { version, zonas, locales: ls }, d] of provincias) {
    expect(d.version, c).toBe(version) // las dos listas van en el mismo orden
    expect(d.locales.length, c).toBe(ls.length)
    expect(ls.filter((l: any[]) => !(l[0].startsWith(c) && /^[0-9a-f]{12}$/.test(l[0]) && l[1].trim().length > 1 && l[2] < TIPOS.length && zonas[l[5]])).slice(0, 5)).toEqual([])
    const [oeste, sur, este, norte] = espana.provincias[c].caja
    expect(ls.every((l: any[]) => l[3] >= oeste && l[3] <= este && l[4] >= sur && l[4] <= norte), c).toBe(true)
    expect(Math.max(este - oeste, norte - sur), c).toBeLessThan(3.5) // ningún pueblo en la otra punta de España
  }
  expect(malos((l) => l[3] > -18.5 && l[3] < 4.6 && l[4] > 27.4 && l[4] < 44)).toEqual([])
  expect(malos((_, d) => !d[1] || /^\d{5}$/.test(d[1]))).toEqual([])
  expect(malos((_, d) => !d[2] || esWeb(d[2]))).toEqual([])
  expect(malos((l, d) => (l[6] ? leeHorario(l[6]).length > 0 && d[6] >= 2021 : !d[6]))).toEqual([]) // y de qué año es
  expect(malos((l) => [...(l[7] || [])].every((m) => MUSICAS.includes(m)) && [...(l[8] || [])].every((o) => OFERTAS.includes(o)))).toEqual([])
})
it('la copa normal de cada tipo es la que cobran los que se saben', () => {
  for (const [i, tipo] of TIPOS.entries()) {
    const xs = provincias.filter(([c]) => c !== '07').flatMap(([, { locales: ls, fichas }]) => ls.flatMap((l: any[]) => {
      const p = l[2] === i && (fichas[l[0]]?.precios?.copa ?? fichas[l[0]]?.precios?.coctel)
      return p ? [(p[0] + p[1]) / 2] : []
    })).sort((a, b) => a - b)
    if (xs.length > 2) expect(Math.abs(xs[xs.length >> 1] - COPA_NORMAL[tipo]), tipo).toBeLessThanOrEqual(2)
  }
})
it('el censo solo habla de Madrid y de casi toda su noche', () => {
  const madrid = provincias.find(([c]) => c === '28')![1]
  const deCenso = (l: any[]) => l[9] && CENSO[l[9] - 1] !== 'baja'
  expect(malos((l) => !deCenso(l) || l[0].startsWith('28'))).toEqual([])
  expect(madrid.locales.filter((l: any[]) => deCenso(l) && madrid.zonas[l[5]][2] !== 0)).toEqual([])
  expect(madrid.locales.filter((l: any[]) => deCenso(l) && CENSO[l[9] - 1] !== 'cerrado').length).toBeGreaterThan(1000)
})
it('el índice cuenta lo mismo que las provincias', () => {
  expect(espana.provincias['28'].ciudades[0][0]).toBe('Madrid') // la app arranca en la 28000
  for (const [c, { nombre, ciudades, zonas, locales: ls }] of provincias) {
    const i = espana.provincias[c]
    expect(i.nombre).toBe(nombre)
    expect(i.ciudades).toEqual(ciudades)
    expect(i.zonas.map((z: any) => (typeof z === 'number' ? [ciudades[z][0], 0, z, 0, ...ciudades[z].slice(1)] : z)), c).toEqual(zonas)
    for (const [k, z] of zonas.entries()) expect(ls.filter((l: any[]) => l[5] === k).length, z[0]).toBe(z[6])
    for (const [k, x] of ciudades.entries()) expect(zonas.filter((z: any[]) => z[2] === k).reduce((s: number, z: any[]) => s + z[6], 0), x[0]).toBe(x[3])
    if (existsSync(`public/datos/${c}-b.json`)) for (const f of lee(`${c}-b`).features) expect(zonas[f.id - +c * 1000][3]).toBe(1)
  }
})
it('cada ficha es de un local de su provincia, con precios lógicos y fuente', () => {
  for (const [c, { fichas }] of provincias) for (const [id, f] of Object.entries<Ficha>(fichas)) {
    const quien = porId.get(id)?.[1]
    expect(quien && id.startsWith(c), id).toBeTruthy()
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
  expect(locales.filter((l) => l[10]).map((l) => l[0]).sort()).toEqual(Object.keys(nuevos).sort())
  expect(Object.keys(cerrados).filter((id) => porId.has(id))).toEqual([])
})
it('las rutas de la casa llevan a sitios que existen', () => {
  expect(espana.rutas.length).toBeGreaterThan(3)
  for (const r of espana.rutas) {
    expect(r.paradas.length, r.nombre).toBeGreaterThan(2)
    for (const p of r.paradas) expect(porId.has(p), r.nombre).toBe(true)
  }
})
