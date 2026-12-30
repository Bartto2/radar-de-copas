// Prueba la app en un navegador de verdad, con tamaño de móvil y el dedo. Uso: npm run test:web [parte del nombre]
// La sirve como en Cloudflare: con sus cabeceras, la API y su base de datos. Solo el Google y el buzón son de mentira.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { build, preview } from 'vite'
import { arranca } from './servidor.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')
const carpeta = mkdtempSync(join(tmpdir(), 'radar-'))
const AHORA = new Date('2027-01-02T00:30:00Z') // sábado, 01:30 en Madrid: media ciudad abierta
/** En GitHub el mapa se pinta sin tarjeta gráfica y todo va más despacio. */
const LENTO = process.env.CI ? 3 : 1
const MOVIL = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }

const pruebas = {
  async 'el portero pregunta la edad una vez'({ abre }) {
    const p = await abre('', { pase: false })
    await p.getByRole('button', { name: 'Aún no' }).click()
    await p.getByText('Vuelve cuando los tengas').waitFor()
    await p.keyboard.press('Escape')
    assert(await p.getByRole('dialog').isVisible(), 'con Esc no se cuela nadie')
    await p.getByRole('button', { name: 'Le he dado sin querer' }).click()
    await p.getByRole('button', { name: /me cruje la rodilla/ }).click()
    await p.reload()
    await p.locator('.cabecera h2').waitFor()
    assert.equal(await p.getByRole('dialog').count(), 0)
  },

  async 'el mapa pinta los cócteles y se pueden tocar'({ abre }) {
    const p = await abre()
    await p.waitForTimeout(2500 * LENTO)
    const colores = await cuentaColores(p, { tique: [247, 240, 82], magenta: [255, 46, 136], cian: [25, 227, 255] }, { x: 0, y: 130, width: 390, height: 500 })
    assert(colores.tique > 1500, `faltan tiques de entrada en el mapa (${colores.tique} píxeles)`)
    await busca(p, 'la via lactea', /La Vía Láctea/)
    await p.waitForTimeout(1500 * LENTO)
    await p.getByRole('button', { name: 'Cerrar la ficha' }).click()
    await p.getByText('1 garito con ese nombre').waitFor() // vuelve a la búsqueda
    await p.getByRole('button', { name: 'Borrar la búsqueda' }).click()
    await p.waitForTimeout(800 * LENTO)
    // El local ha quedado en mitad del hueco que dejaba la ficha
    const alto = 844 - 66 - 60
    await p.touchscreen.tap(195, 66 + (alto - Math.round(alto * 0.56)) / 2)
    await p.locator('.cabecera h2', { hasText: 'La Vía Láctea' }).waitFor()
  },

  async 'la ficha enseña precios, entradas y Google Maps'({ abre }) {
    const p = await abre()
    await busca(p, 'lula club', /Lula Club/)
    await p.locator('.asa').click()
    const ficha = p.locator('.ficha')
    assert.match(await ficha.locator('.cuenta').innerText(), /Entrada\s+12–20 €[\s\S]*Copa\s+14–18 €/)
    assert.match(await ficha.locator('.estado').innerText(), /^Abierto · cierra a las/)
    const compra = ficha.getByRole('link', { name: /Comprar entradas/ })
    assert.match(await compra.getAttribute('href'), /^https:\/\//)
    assert.equal(await compra.getAttribute('target'), '_blank')
    const maps = new URL(await ficha.getByRole('link', { name: /Google Maps/ }).getAttribute('href'))
    assert.equal(maps.hostname, 'www.google.com')
    assert.match(maps.searchParams.get('query'), /^Lula Club, .+, Madrid$/)
    assert(await ficha.locator('.fuentes a').count() > 0, 'los precios llevan su fuente')
    // De una discoteca sin taquilla conocida se dice que es una búsqueda
    const mudo = await p.evaluate(async () => {
      const lee = async (n) => (await fetch(`datos/${n}.json`)).json()
      const [{ fichas, locales }, detalle] = await Promise.all([lee('28'), lee('28-d')])
      return locales.find((l, i) => l[2] === 0 && !detalle.locales[i][2] && !fichas[l[0]])[0]
    })
    await p.evaluate((id) => { location.hash = `/g/${id}` }, mudo)
    await p.getByText('En Google: no conocemos su taquilla').waitFor()
    assert.match(await p.locator('.cuenta').innerText(), /En puerta o gratis\s+No lo sabemos\. Si cobran, suele ser \d+–\d+ €\s+Copa\s+Unos \d+ €\s+Es una estimación[^]*sitios parecidos de por aquí/)
  },

  async 'busca sin tildes por local, barrio y ciudad'({ abre }) {
    const p = await abre()
    await p.getByRole('searchbox').fill('malasana')
    await p.locator('.sitios button', { hasText: 'Malasaña' }).click()
    await p.locator('.cabecera h2', { hasText: 'Malasaña' }).waitFor()
    await p.getByRole('searchbox').fill('cadiz')
    assert.equal(await p.locator('.sitios b').first().innerText(), 'Cádiz', 'antes que la Carretera de Cádiz de Málaga')
    await p.locator('.sitios button').first().click()
    await p.waitForFunction(() => /^[1-9]\d* garitos a la vista/.test(document.querySelector('.cabecera h2')?.textContent ?? ''))
    await p.locator('.asa').click()
    await p.locator('.tarjeta', { hasText: 'Cádiz' }).first().waitFor()
    await p.getByRole('searchbox').fill('zzqqxx')
    await p.getByText('Ni el portero lo conoce').waitFor()
    // El pueblo de al lado va antes que los tocayos de otra provincia, y con una falta también sale
    const primero = await abre()
    for (const [busco, sale] of [['alcala', 'Alcalá de Henares'], ['pozuelo', 'Pozuelo de Alarcón'], ['torrejon', 'Torrejón de Ardoz'], ['torejon', 'Torrejón de Ardoz']]) {
      await primero.getByRole('searchbox').fill(busco)
      await primero.waitForFunction((s) => document.querySelector('.sitios b')?.innerText === s, sale)
    }
  },

  async 'filtra por entrada, copa, tipo, zona y música'({ abre }) {
    const p = await abre()
    const v = p.getByRole('dialog')
    const chip = (nombre) => p.locator('.chips').getByRole('button', { name: nombre })
    const hay = async () => Number((await v.getByRole('button', { name: /^Ver .* garito/ }).innerText()).replace(/\D/g, ''))
    /** Espera a que el recuento baje, y devuelve en cuánto se queda. */
    const baja = async (de) => {
      await p.waitForFunction((n) => { const t = document.querySelector('dialog footer .acido').innerText.replace(/\D/g, ''); return t && +t < n }, de)
      return hay()
    }
    await chip('Entrada').click()
    const todos = await hay()
    await v.getByRole('slider').fill('15')
    const baratos = await baja(todos)
    assert(baratos > 2, `${baratos} con entrada de hasta 15 €`)
    await v.getByRole('button', { name: /^Ver/ }).click()
    await p.locator('.tarjeta').first().waitFor()
    for (const t of await p.locator('.tarjeta .tique').allInnerTexts()) assert(t === 'Gratis' || parseFloat(t) <= 15, t)
    // La que no se sabe puede ser gratis: sale también, detrás de las que sí, y con «Precio seguro» no
    const deQue = () => p.locator('.tarjeta .precios > span:first-child').evaluateAll((xs) => xs.map((x) => (x.querySelector('.tique') ? 'sabe' : x.innerText.replace(/\s+/g, ' '))))
    const entradas = await deQue()
    const sabidas = entradas.filter((x) => x === 'sabe').length
    assert(sabidas > 0 && entradas.every((x, i) => x === (i < sabidas ? 'sabe' : 'Entrada En puerta o gratis')), entradas.join())
    await chip('Entrada hasta 15 €').click()
    await v.getByRole('slider').fill('0')
    await v.getByText('Donde no sabemos la entrada pone «En puerta o gratis»').waitFor()
    const gratis = await baja(baratos)
    assert(gratis > 100, `${gratis} gratis o en puerta`)
    await v.getByRole('button', { name: 'Precio seguro' }).click()
    assert(await baja(gratis) < 100)
    await v.getByRole('button', { name: /^Ver/ }).click()
    await p.waitForFunction(() => [...document.querySelectorAll('.tarjeta')].every((t) => /^(Gratis|0–)/.test(t.querySelector('.tique')?.innerText)))
    await chip('Entrada gratis').click()
    await v.getByRole('button', { name: 'Precio seguro' }).click()
    await v.getByRole('button', { name: 'Quitar' }).click()
    assert.equal(await v.getByRole('slider').inputValue(), '45', 'en el tope, da igual')
    await v.getByRole('button', { name: 'Cerrar' }).click()

    await chip('Copa').click()
    await v.getByRole('slider').fill('10')
    const copas = await baja(todos)
    assert(copas > 100 && copas < todos, `${copas} con copa de hasta 10 €, estimadas incluidas`)
    await v.getByRole('button', { name: /^Ver/ }).click()
    await p.locator('.tarjeta', { hasText: /unos \d+ €/ }).first().waitFor()
    for (const t of await p.locator('.tarjeta').allInnerTexts()) assert(+(/unos (\d+) €/.exec(t)?.[1] ?? 0) <= 10, t)
    // Lo estimado sale de los vecinos: hay discotecas a «unos 10 €», aunque lo normal en una son 11
    await chip('Tipo').click()
    await v.getByRole('button', { name: 'Discotecas' }).click()
    await v.getByRole('button', { name: /^Ver/ }).click()
    await p.locator('.tarjeta', { hasText: /Discoteca[^]*unos (\d|10) €/ }).first().waitFor()
    await chip('Discotecas').click()
    await v.getByRole('button', { name: 'Quitar' }).click()
    await v.getByRole('button', { name: 'Cerrar' }).click()
    await chip('Copa hasta 10 €').click()
    await v.getByRole('button', { name: 'Quitar' }).click()
    await v.getByRole('button', { name: 'Cerrar' }).click()

    await chip('Tipo').click()
    await v.getByRole('button', { name: 'Discotecas' }).click()
    const discotecas = await baja(todos)
    await v.getByRole('button', { name: 'Cerrar' }).click()
    await chip('Discotecas').waitFor()
    await chip('Música').click()
    await v.getByRole('button', { name: 'Electrónica', exact: true }).click()
    const electronica = await baja(discotecas)
    assert(electronica > 0)
    await v.getByRole('button', { name: 'Cerrar' }).click()

    await p.getByRole('button', { name: 'Filtros: 2 puestos' }).click()
    await v.getByRole('button', { name: 'Quitar todo' }).click()
    await v.getByRole('button', { name: 'Cerrar' }).click()
    await chip('Zona').click()
    await v.getByRole('button', { name: /^Malasaña/ }).click()
    await v.getByRole('searchbox', { name: 'Buscar zona' }).fill('justicia') // por su nombre oficial
    await v.getByRole('button', { name: /^Chueca/ }).click()
    await v.getByRole('button', { name: /^Ver/ }).click()
    await p.locator('.cabecera h2', { hasText: '2 zonas' }).waitFor()
    const donde = await p.locator('.tarjeta .datos small:first-of-type').allInnerTexts()
    assert(donde.length > 20 && donde.every((t) => /Malasaña|Chueca/.test(t)))
    await p.getByRole('button', { name: 'Quitar la zona' }).click()
    await p.getByText(/garitos a la vista$/).waitFor()
  },

  async 'el botón saca los abiertos de lo que se ve en el mapa'({ abre }) {
    const p = await abre()
    const boton = p.getByRole('button', { name: /^Abiertos por aquí/ })
    await p.waitForFunction(() => /· \d/.test(document.querySelector('.lima').innerText))
    const n = Number((await boton.innerText()).match(/· (\d+)/)[1])
    assert(n > 20)
    await boton.click()
    await p.getByText(`${n} abiertos por aquí`).waitFor()
    assert.equal(await p.locator('.hoja').getAttribute('data-altura'), 'media')
    const tarjetas = await p.locator('.tarjeta').count()
    assert(tarjetas > 4)
    assert.equal(await p.locator('.tarjeta .abierto').count(), tarjetas, 'todos abiertos')
    // De los demás no se sabe el horario: se avisa y se pueden enseñar
    const mas = Number((await p.getByText(/sin horario confirmado\.$/).or(p.locator('.nota', { hasText: 'sin horario confirmado' })).first().innerText()).match(/Hay ([\d.]+)/)[1].replace('.', ''))
    await p.getByRole('button', { name: 'Enséñamelos también' }).click()
    await p.getByText(`${(n + mas).toLocaleString('es-ES')} garitos por aquí`).waitFor()
    await p.getByRole('button', { name: 'Solo los seguros' }).click()
    // Si se mueve el mapa, la lista va detrás
    await vaA(p, 'Malasaña')
    await p.getByRole('button', { name: 'Quitar la zona' }).click()
    await p.waitForFunction((n) => { const t = document.querySelector('.cabecera h2').innerText.match(/^(\d+) abiertos por aquí/); return t && +t[1] < n }, n)
    await boton.click()
    await p.getByText(/garitos a la vista$/).waitFor()
  },

  async 'si no hay nadie abierto dice quién abre el primero'({ abre }) {
    const p = await abre('', { ahora: new Date('2027-01-05T05:40:00Z') }) // martes, 06:40: ya no queda nadie
    await p.getByRole('button', { name: /^Abiertos por aquí/ }).click()
    await p.getByText('Por aquí, todo cerrado').waitFor()
    await p.getByText(/El primero en levantar la persiana será .+\. Abre /).waitFor()
    await p.locator('.vacio button').click()
    await p.locator('.ficha .estado', { hasText: /^Cerrado · abre/ }).waitFor()
  },

  async 'solo se baja la provincia que se mira'({ abre }) {
    const pedidos = []
    const p = await abre('', { antes: (c) => c.on('request', (r) => { const m = r.url().match(/datos\/(\d\d)\.json/); if (m) pedidos.push(m[1]) }) })
    await p.waitForTimeout(1500)
    assert.deepEqual([...new Set(pedidos)], ['28'])
    await p.getByRole('button', { name: 'Barrios', exact: true }).click()
    await p.getByRole('button', { name: 'Barcelona', exact: true }).click()
    await p.locator('.barrio').first().click()
    await p.locator('.tarjeta').first().waitFor()
    assert(pedidos.includes('08') && new Set(pedidos).size < 6, pedidos.join())
    // De lejos salen las ciudades con su recuento, sin bajar los locales de media España
    await p.getByRole('button', { name: 'Quitar la zona' }).click()
    await p.locator('.asa').click()
    await p.locator('.asa').click()
    await p.mouse.move(195, 300)
    await p.waitForFunction(() => document.querySelector('.maplibregl-canvas'))
    // Cuánto se aleja con cada giro depende de lo rápido que pinte
    const lejos = p.getByText(/^22\.\d{3} garitos en España$/)
    for (let i = 0; i < 30 && !(await lejos.isVisible()); i++) { await p.mouse.wheel(0, 900); await p.waitForTimeout(250) }
    await lejos.waitFor()
    assert(new Set(pedidos).size < 12, `ha bajado ${new Set(pedidos).size} provincias`)
    await p.locator('.asa').click()
    await p.locator('.sitios button', { hasText: 'Barcelona' }).click()
    await p.getByText(/garitos a la vista$/).waitFor()
  },

  async 'sin WebGL no hay mapa, pero sí lista, barrios y buscador'({ abre }) {
    const p = await abre('', { fallos: /WebGL/i, antes: (c) => c.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null }) })
    await p.getByText('El mapa se ha quedado dormido').waitFor()
    await p.locator('.asa').click()
    await p.locator('.tarjeta').first().waitFor()
    await vaA(p, 'Malasaña')
    await p.locator('.tarjeta', { hasText: 'Malasaña' }).first().waitFor()
  },

  async 'fuera de Madrid, la norma y las pistas son las de allí'({ abre }) {
    const p = await abre()
    const mudos = await p.evaluate(() => Promise.all(['28', '29', '45'].map(async (c) => {
      const { ciudades, zonas, fichas, locales } = await (await fetch(`datos/${c}.json`)).json()
      return locales.find((l) => l[2] === 0 && !l[6] && !l[9] && !fichas[l[0]] && (c !== '28' || ciudades[zonas[l[5]][2]][0] === 'Aranjuez'))[0]
    })))
    const nota = async (id, frase) => {
      await p.evaluate((i) => { location.hash = `/g/${i}` }, id)
      return p.locator('.ficha .nota', { hasText: frase }).innerText()
    }
    assert.match(await nota(mudos[0], 'En la Comunidad de Madrid'), /una discoteca a las 05:30; los viernes, sábados y vísperas, a las 03:30 y las 06:00/)
    assert.match(await p.locator('.cuenta').innerText(), /en otras zonas es \d+–\d+ €[^]*sitios parecidos de otras zonas/)
    assert.match(await nota(mudos[1], 'En Andalucía'), /como tarde a las 03:00 y una discoteca a las 06:00/)
    assert.match(await p.locator('.estado').innerText(), /Hoy, hasta las 07:00 como mucho/) // noche del viernes
    assert.match(await nota(mudos[2], 'Próximamente: nadie'), /confirmado\.$/) // de Castilla-La Mancha no se afirma nada
  },

  async 'sin horario confirmado, la ficha dice hasta cuándo como mucho'({ abre }) {
    const p = await abre()
    await busca(p, 'trashcan', /Trashcan/)
    await p.getByText('Horario sin confirmar').first().waitFor()
    await p.locator('.estado', { hasText: 'Hoy, hasta las 06:00 como mucho' }).waitFor() // noche del viernes
    await p.locator('.asa').click()
    assert.match(await p.locator('.ficha .cuenta').innerText(), /Entrada\s+En puerta o gratis\s+No lo sabemos\.\s+Copa\s+Unos \d+ €\s+Es una estimación/)
    const nota = p.locator('.ficha .nota', { hasText: 'consta como café espectáculo' })
    assert.match(await nota.innerText(), /cierra como tarde a las 05:30\. Media hora más los viernes/)
    assert.match(await nota.getByRole('link', { name: 'censo de Madrid' }).getAttribute('href'), /^https:\/\/datos\.madrid\.es\//)
    await p.getByRole('button', { name: 'Cerrar la ficha' }).click()
    await p.getByRole('button', { name: 'Borrar la búsqueda' }).click()
    // Los que aguantan: discotecas del censo aunque no se sepa su horario, pero ningún bar de copas
    await p.getByRole('button', { name: 'Hasta las 5' }).click()
    await p.getByText(/1 capricho puesto/).waitFor()
    await p.waitForFunction(() => [...document.querySelectorAll('.tarjeta')].every((t) => !/hasta las 0[23]:\d\d como mucho/.test(t.innerText)))
    assert(await p.locator('.tarjeta', { hasText: 'hasta las 06:00 como mucho' }).count() > 0)
  },

  async 'un pueblo que no tiene lo que pides no es un pueblo que no exista'({ abre }) {
    const p = await abre()
    await p.locator('.chips').getByRole('button', { name: 'Tipo' }).click()
    await p.getByRole('dialog').getByRole('button', { name: 'Karaokes' }).click()
    await p.getByRole('dialog').getByRole('button', { name: /^Ver/ }).click()
    await p.getByRole('button', { name: 'Barrios', exact: true }).click()
    await p.getByRole('searchbox', { name: 'Buscar barrio' }).fill('torrejon de velasco')
    await p.getByText('Por ahí no hay nada con los filtros que has puesto.').waitFor()
    await p.getByRole('button', { name: 'Quitar filtros' }).click()
    await p.getByRole('button', { name: /^Torrejón de Velasco/ }).waitFor()
  },

  async 'los barrios llevan a sus locales y se ordenan por precio'({ abre }) {
    const p = await abre('#/barrios')
    await p.getByRole('searchbox', { name: 'Buscar barrio' }).fill('mostolez') // con los dedos torpes
    await p.getByRole('button', { name: /^Móstoles/ }).waitFor()
    await p.getByRole('searchbox', { name: 'Buscar barrio' }).fill('justicia') // por su nombre oficial
    await p.getByRole('button', { name: /^Chueca/ }).click()
    await p.locator('.cabecera h2', { hasText: 'Chueca' }).waitFor()
    // De menos a más, contando lo estimado: la entrada que no se sabe, gratis
    const cuestan = async () => (await p.locator('.tarjeta .precios').allInnerTexts()).map((t) => {
      const [entrada, beber] = [/Entrada\s+([\d,–]+)/, /(?:Copa|Cóctel|Cerveza)\s+(?:unos )?([\d,–]+)/].map((r) => (r.exec(t)?.[1] ?? '0').split('–').map((x) => +x.replace(',', '.')))
      return (entrada[0] + entrada.at(-1) + beber[0] + beber.at(-1)) / 2
    })
    const vanASubir = (xs) => xs.length > 20 && xs.every((x, i) => !i || x >= xs[i - 1])
    assert(!vanASubir(await cuestan()))
    await p.getByRole('button', { name: 'Más baratos' }).click()
    await p.locator('button[aria-pressed=true]', { hasText: 'Más baratos' }).waitFor()
    const ahora = await cuestan()
    assert(vanASubir(ahora), ahora.join())
    assert(await p.locator('.tarjeta').evaluateAll((ts) => ts.every((t) => t.innerText.includes('Chueca'))))
    await p.getByRole('button', { name: 'Barrios', exact: true }).click()
    await p.getByRole('button', { name: 'Barcelona', exact: true }).click()
    await p.locator('.barrio').first().waitFor()
    await p.getByLabel('Otra ciudad').selectOption({ label: 'Toledo' })
    await p.getByRole('button', { name: /^Toledo/ }).first().waitFor()
  },

  async 'los pecados se guardan en el móvil'({ abre }) {
    const p = await abre()
    await busca(p, 'penta', /El Penta/)
    await p.getByRole('button', { name: 'Guardar en tus pecados' }).click()
    await p.getByRole('status').getByText(/Pecado guardado/).waitFor()
    await p.reload()
    await p.getByRole('button', { name: 'Pecados', exact: true }).click()
    await p.locator('.tarjeta', { hasText: 'El Penta' }).click()
    await p.getByRole('button', { name: 'Quitar de tus pecados' }).click()
    await p.goBack()
    await p.getByText('Vida ejemplar').waitFor()
  },

  async 'enseña lo nuevo y avisa de los que han cerrado'({ abre }) {
    const p = await abre('#/pecados', { antes: async (c) => {
      const pon = (id) => localStorage.setItem('radar-de-copas:v1', JSON.stringify({ usuario: null, datos: { favoritos: [id], rutas: [], aportes: [] }, cola: [] }))
      const viejo = '280123456789', trashcan = '28ae19f4bda1'
      const cambios = { fecha: '2027-01-01', nuevos: { [trashcan]: '2027-01-01' }, cerrados: { [viejo]: ['Bar Difunto', 'Malasaña, Madrid', '2026-12-31'] } }
      await c.route(/datos\/cambios\.json/, (r) => r.fulfill({ json: cambios }))
      await c.route(/datos\/28\.json/, async (r) => {
        const d = await (await r.fetch()).json()
        for (const l of d.locales) l[10] = +(l[0] === trashcan)
        await r.fulfill({ json: d })
      })
      await c.addInitScript(pon, viejo)
    } })
    await p.getByText('Bar Difunto').waitFor()
    await p.getByText('Malasaña, Madrid · desde el 31/12/2026').waitFor()
    await p.getByRole('button', { name: 'Quitar Bar Difunto' }).click()
    await p.getByText('Vida ejemplar').waitFor()
    await p.getByRole('button', { name: 'Yo', exact: true }).click()
    await p.getByText(/Al día el 1\/1\/2027/).waitFor()
    await p.getByText(/1 garito nuevo en el mapa y 1 que ya no está/).waitFor()
    await p.getByRole('button', { name: 'Mapa', exact: true }).click()
    await p.getByRole('button', { name: 'Nuevos' }).click()
    await p.locator('.asa').click()
    await p.locator('.tarjeta', { hasText: 'Trashcan' }).getByText('Nuevo').waitFor()
    assert.equal(await p.locator('.tarjeta').count(), 1)
  },

  async 'una ruta se monta, se ordena, se comparte y se copia'({ abre }) {
    const p = await abre()
    await busca(p, 'penta', /El Penta/)
    await p.locator('.asa').click()
    await p.getByRole('button', { name: 'A la ruta' }).click()
    await p.getByRole('textbox', { name: /gesta/ }).fill('Cumple 100% sin/rehenes')
    await p.getByRole('button', { name: 'Crear la ruta' }).click()
    await p.getByRole('button', { name: 'Hecho' }).click()
    for (const [t, n] of [['sala siroco', /Siroco/], ['la via lactea', /La Vía Láctea/]]) {
      await busca(p, t, n)
      await p.locator('.asa').click()
      await p.getByRole('button', { name: 'A la ruta' }).click()
      await p.getByRole('dialog').getByRole('button', { name: /Cumple 100%/ }).click()
      await p.getByRole('button', { name: 'Hecho' }).click()
    }
    await p.getByRole('button', { name: 'Rutas', exact: true }).click()
    await p.getByRole('button', { name: /Cumple 100%/ }).click()
    const nombres = () => p.locator('.paradas strong').allInnerTexts()
    await p.locator('.paradas strong').nth(2).waitFor()
    assert.deepEqual(await nombres(), ['El Penta', 'Sala Siroco', 'La Vía Láctea'])
    await p.locator('.asa').click()
    await p.getByRole('button', { name: /^Reordenar/ }).click()
    assert.deepEqual(await nombres(), ['El Penta', 'La Vía Láctea', 'Sala Siroco'])
    await p.getByRole('button', { name: 'Atrasar El Penta' }).click()
    assert.deepEqual(await nombres(), ['La Vía Láctea', 'El Penta', 'Sala Siroco'])
    assert.match(await p.getByRole('link', { name: /Ir andando/ }).getAttribute('href'), /travelmode=walking.*waypoints=/)
    await p.evaluate(() => { navigator.share = undefined })
    await p.getByRole('button', { name: 'Liar a la gente' }).click()
    await p.getByText('Enlace copiado').waitFor()
    const enlace = (await p.evaluate(() => navigator.clipboard.readText())).match(/http\S+$/)[0]

    const otro = await abre(enlace.slice(enlace.indexOf('#')))
    await otro.locator('.cabecera h2', { hasText: 'Cumple 100% sin/rehenes' }).waitFor()
    assert.equal(await otro.locator('.paradas > li').count(), 3)
    await otro.locator('.asa').click()
    await otro.getByRole('button', { name: 'Quedármela' }).click()
    await otro.getByRole('button', { name: 'Cambiar nombre' }).click()
    await otro.getByRole('textbox').fill('La copiada')
    await otro.getByRole('button', { name: 'Guardar' }).click()
    await otro.locator('.cabecera h2', { hasText: 'La copiada' }).waitFor()
    await otro.getByRole('button', { name: 'Borrar' }).dblclick()
    await otro.getByRole('button', { name: 'Mejor no' }).click()
    await otro.locator('.cabecera h2', { hasText: 'La copiada' }).waitFor()
    await otro.getByRole('button', { name: 'Borrar' }).click()
    await otro.getByRole('button', { name: 'Sí, borrarla' }).click()
    await otro.getByText('Las de la casa').waitFor()
    assert.equal(await otro.getByText('La copiada').count(), 0)
  },

  async 'un chivatazo enciende el neón'({ abre }) {
    const p = await abre()
    await busca(p, 'malaba club', /Malaba Club/)
    await p.locator('.asa').click()
    await p.getByRole('button', { name: '¿Lo sabes tú? Chívate' }).click()
    const v = p.getByRole('dialog')
    await v.getByRole('button', { name: 'Soltarlo todo' }).click()
    await v.getByText('Suelta algo').waitFor()
    assert(await v.getByRole('alert').evaluate((e) => { const r = e.getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight }), 'el error se ve sin bajar')
    await v.getByRole('textbox', { name: 'Copa' }).fill('gratis')
    await v.getByRole('button', { name: 'Soltarlo todo' }).click()
    await v.getByText(/no hay quien se lo beba/).waitFor()
    await v.getByRole('textbox', { name: 'Copa' }).fill('50')
    await v.getByText('¿50 € de copa? Se guarda, pero a los demás no les sale hasta que lo digan 3 personas.').waitFor()
    await v.getByRole('textbox', { name: 'Copa' }).fill('9,5')
    assert.equal(await v.getByText('¿9,5 €').count(), 0)
    await v.getByRole('button', { name: 'Vie' }).click()
    await v.getByLabel('De').fill('23:00')
    await v.getByRole('button', { name: 'Soltarlo todo' }).click()
    await v.getByText('Al horario le falta algo').waitFor()
    await v.getByLabel('a', { exact: true }).fill('06:00')
    await v.getByRole('button', { name: 'Electrónica', exact: true }).click()
    await v.getByRole('button', { name: 'Soltarlo todo' }).click()
    await p.getByText('Guardado, pero solo lo ves tú.').waitFor() // sin cuenta no se publica
    assert.match(await p.locator('.cuenta').innerText(), /9,5 €\s+lo dices tú/)
    await p.getByText('Tú has dicho: Copa 9,5 €').waitFor()
    assert.match(await p.locator('.ficha').innerText(), /Lo que suele sonar\s+Electrónica\s+Lo dices tú\./i)
    await p.getByText('De momento solo lo ves tú, en este móvil.').waitFor()
    assert.match(await p.locator('.estado').innerText(), /^Abierto · cierra a las 06:00/) // la noche del viernes
    await p.getByRole('button', { name: 'Yo', exact: true }).click()
    await p.getByText('Primera caña').waitFor()
    await p.locator('.elige-ruta button', { hasText: 'Copa 9,5 €' }).click()
    await p.locator('.asa').click()
    await p.getByRole('button', { name: 'Cambiar mi chivatazo' }).click()
    assert.equal(await p.getByRole('textbox', { name: 'Copa' }).inputValue(), '9,5')
    await p.getByRole('button', { name: 'Retirarlo' }).click()
    assert.match(await p.locator('.cuenta').innerText(), /Copa\s+Unos \d+ €/)
  },

  async 'quien sabe lo que suena lo dice, y en el buscador el techno es electrónica'({ abre }) {
    const p = await abre()
    await busca(p, 'malaba club', /Malaba Club/)
    await p.locator('.asa').click()
    await p.getByRole('button', { name: '¿Qué suena? Dilo tú' }).click()
    const v = p.getByRole('dialog')
    assert.equal(await v.locator('h3').first().innerText(), '¿Qué suele sonar?', 'la música va lo primero')
    await v.getByRole('button', { name: 'Rock and roll' }).click()
    await v.getByRole('button', { name: 'Experimental' }).click()
    await v.getByRole('button', { name: 'Soltarlo todo' }).click()
    await p.locator('.etiquetas', { hasText: 'Rock and roll' }).getByText('Experimental').waitFor()
    assert.equal(await p.getByRole('button', { name: /Dilo tú/ }).count(), 0)
    await p.getByRole('button', { name: 'Cerrar la ficha' }).click()
    await p.getByRole('searchbox').first().fill('techno')
    await p.locator('.sitios button', { hasText: 'Electrónica' }).waitFor()
  },

  async 'el botón atrás vuelve a donde estaba'({ abre }) {
    const p = await abre('#/barrios')
    await p.getByRole('button', { name: /^Malasaña/ }).click()
    await p.locator('.tarjeta').first().click()
    await p.locator('.ficha').waitFor()
    await p.goBack()
    await p.locator('.cabecera h2', { hasText: 'Malasaña' }).waitFor()
    assert.equal(await p.locator('.hoja').getAttribute('data-altura'), 'media')
    await p.goBack()
    await p.getByText('¿Por dónde caes?').waitFor()
    // Quien entra por un enlace a un local no se queda encerrado en él
    const otro = await abre(`#/g/${await idDe(p, 'El Penta')}`)
    await otro.locator('.cabecera h2', { hasText: 'El Penta' }).waitFor()
    await otro.getByRole('button', { name: 'Cerrar la ficha' }).click()
    await otro.getByText(/a la vista$/).waitFor()
  },

  async 'cerrar una ficha deja la lista y el mapa como estaban'({ abre }) {
    const p = await abre()
    await p.locator('.asa').click()
    await p.locator('.asa').click()
    const titulo = p.locator('.cabecera h2', { hasText: /garitos a la vista$/ })
    const antes = await titulo.innerText()
    const lista = p.locator('.cuerpo')
    for (const tanda of [30, 60]) { // hasta bien pasada la primera tanda
      await p.waitForFunction((n) => {
        const e = document.querySelector('.cuerpo')
        e.scrollTop = e.scrollHeight
        return document.querySelectorAll('.tarjeta').length > n
      }, tanda)
    }
    await lista.evaluate((e) => {
      e.scrollTop -= 900
      e.addEventListener('click', () => { window.donde = e.scrollTop }, { capture: true, once: true }) // el propio toque puede moverla un poco
    })
    const n = await p.locator('.tarjeta').count()
    assert(n > 60)
    const i = await p.locator('.tarjeta').evaluateAll((ts) => ts.findIndex((t) => t.getBoundingClientRect().top > 250))
    await p.locator('.tarjeta').nth(i).getByRole('button').first().click()
    await p.locator('.ficha').waitFor()
    await p.waitForTimeout(1200 * LENTO) // que el mapa llegue hasta él
    await p.goBack()
    await titulo.waitFor()
    const [donde, vuelto] = await lista.evaluate((e) => [window.donde, e.scrollTop])
    assert(donde > 900 && Math.abs(vuelto - donde) < 5, `sigue por donde iba: estaba en ${donde} y ha vuelto a ${vuelto}`)
    await p.waitForTimeout(900 * LENTO)
    assert.equal(await titulo.innerText(), antes)
    assert(await p.locator('.tarjeta').count() >= n)
  },

  async 'si aquí no hay, dice dónde está lo más cercano'({ abre }) {
    const p = await abre()
    await vaA(p, 'Aravaca')
    await p.waitForTimeout(1200 * LENTO)
    await p.getByRole('button', { name: 'Quitar la zona' }).click()
    await p.getByText(/a la vista$/).waitFor()
    await p.locator('.chips').getByRole('button', { name: 'Música' }).click()
    const v = p.getByRole('dialog')
    await v.getByRole('button', { name: 'Flamenco', exact: true }).click()
    await v.getByRole('button', { name: /^Ver/ }).click()
    await p.getByText('Aquí no, pero cerca sí').waitFor()
    await p.getByText(/El más cercano es .+, a [\d,]+ k?m\./).waitFor()
    await p.getByRole('button', { name: 'Llévame' }).click()
    await p.locator('.tarjeta').first().waitFor()
  },

  async 'el buscador perdona erratas, mira cerca y entiende de música'({ abre }) {
    const p = await abre()
    const caja = p.getByRole('searchbox')
    await caja.fill('kapital')
    await p.locator('.tarjeta h3, .tarjeta b').first().waitFor()
    await p.waitForFunction(() => /Teatro Kapital/.test(document.querySelector('.tarjeta')?.innerText ?? ''))
    await caja.fill('tuperware')
    await p.locator('.tarjeta', { hasText: 'Tupperware' }).first().waitFor()
    await caja.fill('regueton')
    await p.locator('.sitios button', { hasText: 'Reguetón' }).click()
    await p.locator('.chips').getByRole('button', { name: 'Reguetón' }).waitFor()
    await p.getByText(/capricho puesto/).waitFor()
  },

  async 'el botón atrás de Android recoge antes de salir'({ abre }) {
    const p = await abre()
    const altura = () => p.locator('.hoja').getAttribute('data-altura')
    await p.locator('.asa').click()
    assert.equal(await altura(), 'media')
    await p.keyboard.press('Escape') // en el ordenador, la misma señal que el botón atrás
    await p.waitForFunction(() => document.querySelector('.hoja').dataset.altura === 'baja')
  },

  async 'en un móvil enano o girado, la ficha cabe'({ abre }) {
    for (const [width, height] of [[320, 568], [740, 360]]) {
      const p = await abre('', { pantalla: { width, height } })
      await busca(p, 'shoko madrid', /Shoko Madrid/)
      await p.waitForTimeout(500 * LENTO)
      const { corta, asoma } = await p.evaluate(() => {
        const caja = document.querySelector('.cuenta').getBoundingClientRect()
        return {
          corta: [...document.querySelectorAll('.cuenta dd, .cuenta .tique')].some((e) => e.getBoundingClientRect().right > caja.right - 6 || e.scrollWidth > e.clientWidth + 1),
          asoma: document.querySelector('.pestanas').getBoundingClientRect().top - document.querySelector('.cuerpo').getBoundingClientRect().top,
        }
      })
      assert(!corta, `a ${width} px se corta algún precio`)
      assert(asoma > 110, `con ${height} px de alto solo asoman ${asoma} de ficha`)
    }
  },

  async 'la hoja sigue al dedo'({ abre }) {
    const p = await abre()
    const altura = () => p.locator('.hoja').getAttribute('data-altura')
    const hoja = async (de, a) => { await desliza(p, 195, de, a); await p.waitForTimeout(450 * LENTO) }
    assert.equal(await altura(), 'baja')
    await hoja(735, 380)
    assert.equal(await altura(), 'media')
    await hoja(470, 100)
    assert.equal(await altura(), 'alta')
    const lista = p.locator('.cuerpo')
    await hoja(600, 300) // arriba del todo, el dedo ya mueve la lista
    assert(await lista.evaluate((e) => e.scrollTop) > 100)
    assert.equal(await altura(), 'alta')
    await lista.evaluate((e) => { e.scrollTop = 0 })
    await hoja(300, 780) // y desde el principio de la lista, la baja
    assert.equal(await altura(), 'baja')
  },

  async 'una vez abierta, funciona sin cobertura'({ abre }) {
    const p = await abre('', { serviceWorkers: 'allow' })
    await p.evaluate(() => navigator.serviceWorker.ready)
    await p.waitForFunction(() => navigator.serviceWorker.controller)
    await p.context().setOffline(true)
    await p.reload()
    await p.getByText(/garitos a la vista$/).waitFor()
    await vaA(p, 'Malasaña')
    await p.locator('.tarjeta').first().click()
    await p.locator('.ficha .contacto').waitFor()
    await p.locator('.maplibregl-canvas').waitFor()
  },

  async 'la ruleta acaba en un local de los que se ven'({ abre }) {
    const p = await abre()
    await p.getByRole('button', { name: '¿Dónde la lío?' }).click()
    await p.getByText('El radar está eligiendo').waitFor()
    await p.locator('.ficha').waitFor({ timeout: 9000 * LENTO })
  },

  async 'con la ubicación salen los más cercanos'({ abre }) {
    const p = await abre('', { permisos: ['geolocation'], sitio: { latitude: 36.5298, longitude: -6.2927 } })
    await p.getByRole('button', { name: 'Ir a donde estoy' }).click()
    await p.locator('.asa').click()
    await p.locator('.tarjeta', { hasText: 'Cádiz' }).first().waitFor()
    const metros = (await p.locator('.tarjeta .datos small:first-of-type').allInnerTexts()).slice(0, 8)
      .map((t) => t.match(/([\d.,]+) (k?m)$/)).map(([, n, u]) => Number(n.replace('.', '').replace(',', '.')) * (u === 'km' ? 1000 : 1))
    assert(metros.length > 3)
    assert.deepEqual(metros, metros.toSorted((a, b) => a - b))
    const sin = await abre('', { permisos: [] })
    await sin.getByRole('button', { name: 'Ir a donde estoy' }).click()
    await sin.getByText('Sin permiso de ubicación').waitFor()
    const fuera = await abre('', { permisos: ['geolocation'], sitio: { latitude: 48.8566, longitude: 2.3522 } })
    await fuera.getByRole('button', { name: 'Ir a donde estoy' }).click()
    await fuera.getByText('Estás fuera de España').waitFor()
    await fuera.getByText(/garitos a la vista$/).waitFor()
  },

  async 'sin cobertura avisa y deja insistir'({ abre }) {
    const p = await abre('', { espera: false, antes: (c) => c.route(/datos\/28\.json/, (r) => r.abort()) })
    await p.getByText('El portero no nos deja pasar').waitFor()
    await p.context().unroute(/datos\/28\.json/)
    await p.getByRole('button', { name: 'Insistir' }).click()
    await p.getByText(/a la vista$/).waitFor()
  },

  ...Object.fromEntries([['móvil pequeño', 320, 568], ['móvil tumbado', 740, 360], ['tableta', 820, 1180], ['ordenador', 1280, 800]].map(([donde, width, height]) => [
    `nada se sale en un ${donde}`,
    async ({ abre }) => {
      const p = await abre('', { pantalla: { width, height } })
      const penta = await idDe(p, 'El Penta')
      const casa = await p.evaluate(async () => (await (await fetch('datos/espana.json')).json()).rutas[0])
      for (const camino of ['/', '/barrios', '/rutas', `/r/${encodeURIComponent(casa.nombre)}/${casa.paradas.join('.')}`, '/pecados', '/yo', `/g/${penta}`]) {
        await p.evaluate((c) => { location.hash = c }, camino)
        await p.waitForTimeout(350 * LENTO)
        const fuera = await p.evaluate(() => {
          const malos = []
          if (document.scrollingElement.scrollWidth > innerWidth) malos.push(`página: ${document.scrollingElement.scrollWidth}`)
          for (const e of document.querySelectorAll('.cuerpo, .cabecera, .cuerpo .boton, .cuerpo h3, .cuerpo p, .cuerpo dd, .tarjeta strong, .pestanas button')) {
            if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') malos.push(`${e.className || e.tagName}: ${e.textContent.slice(0, 40)}`)
          }
          return malos
        })
        assert.deepEqual(fuera, [], camino)
      }
    },
  ])),

  // ---------------------------------------------------------------- Con cuentas

  async 'sin API no hay cuentas, pero todo lo demás va'({ abre }) {
    const p = await abre('#/yo', { url: sola })
    await p.getByRole('heading', { name: 'Modo discreto' }).waitFor()
    await p.getByText('Cuando se abran las cuentas').waitFor()
    assert.equal(await p.getByRole('link', { name: /Entrar con/ }).count(), 0)
    await busca(p, 'penta', /El Penta/)
  },

  async 'cuentas: entra con Google y sube lo que tenía'({ abre }) {
    const p = await abre()
    const penta = await idDe(p, 'El Penta')
    await busca(p, 'penta', /El Penta/)
    await p.getByRole('button', { name: 'Guardar en tus pecados' }).click()
    await entra(p)
    await p.getByText('Todo guardado en tu cuenta.').waitFor()
    assert.deepEqual(await suyos(p), [penta])
    assert.equal(await pecados(p), '1')
    assert.equal(await p.getByText('Moderar chivatazos').count(), 0)

    // El token no está al alcance del código de la página
    const [galleta] = (await p.context().cookies()).filter((c) => c.name === '__Host-sesion')
    assert(galleta.httpOnly && galleta.secure && galleta.sameSite === 'Strict')
    assert(!(await p.evaluate(() => document.cookie + JSON.stringify(localStorage))).includes(galleta.value))

    // Sin cobertura se guarda en el móvil y sube al volver
    await corta(p)
    await p.getByRole('button', { name: 'Rutas', exact: true }).click()
    await p.getByRole('button', { name: 'Montar una ruta' }).click()
    await p.getByRole('textbox', { name: /gesta/ }).fill('Sin cobertura')
    await p.getByRole('button', { name: 'Crear la ruta' }).click()
    await p.getByRole('button', { name: 'Yo', exact: true }).click()
    await p.getByText('1 cambio espera cobertura para subir.').waitFor()
    await vuelve(p)
    await p.evaluate(() => dispatchEvent(new Event('online')))
    await p.getByText('Todo guardado en tu cuenta.').waitFor()
    assert.equal((await sesion(p)).yo.datos.rutas[0].nombre, 'Sin cobertura')

    await p.getByRole('button', { name: 'Cambiar nombre' }).click()
    await p.getByRole('textbox', { name: 'Nombre de guerra' }).fill('La Ana')
    await p.getByRole('button', { name: 'Guardar', exact: true }).click()
    await p.getByRole('heading', { name: 'La Ana' }).waitFor()

    // Al salir no queda nada suyo en el móvil
    await p.getByRole('button', { name: 'Salir', exact: true }).click()
    await p.getByRole('link', { name: 'Entrar con Google' }).waitFor()
    assert.equal(await pecados(p), '0')
    assert(!(await p.evaluate(() => localStorage.getItem('radar-de-copas:v1'))).includes(penta))
    assert.equal((await sesion(p)).yo, null)
  },

  async 'cuentas: lo de un móvil sale en el otro, y desde uno se cierran todos'({ abre }) {
    const uno = await abre('#/yo', { quien: 'berta' })
    const otro = await abre('#/yo', { quien: 'berta' })
    await entra(uno)
    await entra(otro)
    await busca(uno, 'penta', /El Penta/)
    await uno.getByRole('button', { name: 'Guardar en tus pecados' }).click()
    await otro.goto(otro.url().replace(/#.*/, '#/pecados'))
    await otro.reload()
    await otro.getByText('1 y subiendo').waitFor()
    await otro.locator('.tarjeta', { hasText: 'El Penta' }).waitFor()

    await uno.getByRole('button', { name: 'Yo', exact: true }).click()
    await uno.getByRole('button', { name: 'Salir de todos mis móviles' }).click()
    await uno.getByRole('link', { name: 'Entrar con Google' }).waitFor()
    await otro.reload()
    await otro.getByText('Hoja en blanco').waitFor() // ya no enseña lo que era de la cuenta
  },

  async 'cuentas: si la sesión caduca con algo sin subir, espera a que vuelva a entrar'({ abre }) {
    const p = await abre('#/yo', { quien: 'carla' })
    await entra(p)
    await corta(p)
    await busca(p, 'penta', /El Penta/)
    await p.getByRole('button', { name: 'Guardar en tus pecados' }).click()
    await p.context().clearCookies()
    await vuelve(p)
    await p.getByRole('button', { name: 'Yo', exact: true }).click()
    await p.getByText('Tu sesión ha caducado').waitFor()
    assert.equal(await pecados(p), '1')
    await entra(p)
    await p.getByText('Todo guardado en tu cuenta.').waitFor()
    assert.equal((await suyos(p)).length, 1)
  },

  async 'cuentas: con el correo manda un código'({ abre }) {
    const p = await abre('#/yo')
    const correo = 'dora@ejemplo.es'
    await p.getByRole('button', { name: 'Entrar con mi correo' }).click()
    await p.getByRole('textbox', { name: 'Tu correo' }).fill(correo)
    await corta(p)
    await p.getByRole('button', { name: 'Mándame el código' }).click()
    await p.getByRole('alert').getByText('El portero no contesta').waitFor()
    await vuelve(p)
    await p.getByRole('button', { name: 'Mándame el código' }).click()
    await p.getByText(`Te hemos mandado un código de ocho cifras a ${correo}`).waitFor()
    await p.reload() // el móvil ha cerrado la app mientras miraba el correo
    const codigo = p.getByRole('textbox', { name: 'El código' })
    await codigo.fill('00000000')
    await p.getByRole('button', { name: 'Entrar', exact: true }).click()
    await p.getByRole('alert').getByText('Ese código no es').waitFor()
    await codigo.fill(api.falso.correos.find((c) => c.to[0] === correo).subject.replace(/^(\d{4})(\d{4}).*/, '$1 $2'))
    await p.getByRole('button', { name: 'Entrar', exact: true }).click()
    await p.getByText('Todo guardado en tu cuenta.').waitFor()
  },

  async 'cuentas: si no se puede entrar, lo dice'({ abre }) {
    const p = await abre('#/yo/no')
    await p.getByRole('alert').getByText('No hemos podido comprobar quién eres').waitFor()
    await p.getByRole('link', { name: 'Entrar con Apple' }).waitFor()
  },

  async 'cuentas: lo que dice la gente sale en la ficha y un admin lo modera'({ abre }) {
    const p = await abre('', { quien: 'jefa' })
    await busca(p, 'gruta77', /Gruta77/)
    await p.locator('.cuenta', { hasText: '10,5 €' }).getByText('lo dicen 2 personas').waitFor() // los 900 € del gamberro no cuentan
    await p.locator('.ficha').getByText('Lo dicen 3 personas. Si esa noche hay otra fiesta, puede cambiar.').waitFor()
    const avisar = p.getByRole('button', { name: /es mentira\? Avisa/ })
    await p.locator('.asa').click()
    await avisar.click()
    await p.getByText('Entra en tu cuenta y nos lo cuentas.').waitFor()
    await entra(p)
    await busca(p, 'gruta77', /Gruta77/)
    if (!(await avisar.isVisible()) || (await avisar.boundingBox()).y > MOVIL.viewport.height) await p.locator('.asa').click()
    await avisar.click()
    await p.getByText('Apuntado. Si más gente avisa').waitFor()
    await p.goto(p.url().replace(/#.*/, '#/yo'))
    await api.sql("UPDATE usuarios SET rol = 'admin' WHERE id = (SELECT usuario FROM identidades WHERE sujeto = 'jefa')")
    await p.reload()
    await p.getByText('Moderar chivatazos').waitFor()
    await p.getByText('Copa 900 € · metal y punk — Gamberro').waitFor()
    assert.equal(await p.locator('.moderar', { hasText: '1 aviso de que es mentira' }).count(), 3)
    await p.getByRole('button', { name: 'Dar por bueno' }).first().click()
    await p.getByText('Dado por bueno.').waitFor()
    assert.equal(await p.locator('.moderar', { hasText: 'aviso' }).count(), 0)
    await p.getByRole('button', { name: 'Vetar a Otro' }).click()
    await p.getByRole('button', { name: 'Sí, vetar' }).click()
    await p.getByText('Vetado. Que mienta a otro.').waitFor()
    assert.equal(await p.locator('.moderar').count(), 3)
    await p.locator('.moderar', { hasText: 'Gamberro' }).getByRole('button', { name: 'Retirar este chivatazo' }).click()
    await p.getByText('Chivatazo retirado.').waitFor()
    assert.equal((await api.sql('SELECT * FROM aportes WHERE usuario = (SELECT id FROM usuarios WHERE alias = \'Gamberro\')')).length, 0)

    await p.getByRole('button', { name: 'Borrar mi cuenta y todo lo mío' }).dblclick()
    assert(await p.getByRole('dialog', { name: '¿Borrar tu cuenta?' }).isVisible())
    assert((await sesion(p)).yo, 'primero pregunta, aunque se toque dos veces')
    await p.getByRole('button', { name: 'Sí, borrarlo todo' }).click()
    await p.getByText('Cuenta borrada').waitFor()
    await p.getByRole('link', { name: 'Entrar con Google' }).waitFor()
    assert.equal((await api.sql("SELECT * FROM identidades WHERE sujeto = 'jefa'")).length, 0)
  },

  async 'uno solo no le sube el precio a nadie, y a quien lo intenta se le dice'({ abre }) {
    const p = await abre(`#/g/${odiado}`)
    await p.locator('.asa').click()
    await p.locator('.ficha', { hasText: 'Cerveza4 €' }).waitFor() // lo suyo ha llegado, pero solo sale lo que se cree
    assert.match(await p.locator('.cuenta').innerText(), /Copa\s+Unos \d+ €\s+Es una estimación/)
    await p.getByRole('button', { name: /Chívate/ }).first().click()
    await p.getByRole('textbox', { name: 'Copa' }).fill('29,99')
    await p.getByText('Se guarda, pero a los demás no les sale').waitFor()
  },

  async 'la página de privacidad explica cómo borrar la cuenta'({ abre }) {
    const p = await abre('#/yo')
    await p.getByRole('link', { name: 'Privacidad' }).click()
    await p.getByRole('heading', { name: 'Borrar tu cuenta y tus datos' }).waitFor()
    assert(!(await p.locator('main').innerText()).includes('%'), 'queda algo sin rellenar')
    await p.getByRole('link', { name: 'Radar de Copas → Yo' }).click()
    await p.getByRole('heading', { name: 'Entra y no pierdas nada' }).waitFor()
  },
}

// ---------------------------------------------------------------- Ayudas

async function busca(p, texto, nombre) {
  await p.getByRole('searchbox').first().fill(texto)
  await p.locator('.tarjeta').getByRole('button', { name: nombre }).first().click()
  await p.locator('.cabecera h2', { hasText: nombre }).waitFor()
}

const idDe = (p, nombre) => p.evaluate(async (n) => (await (await fetch('datos/28.json')).json()).locales.find((l) => l[1] === n)[0], nombre)

/** A un barrio desde el buscador. */
async function vaA(p, barrio) {
  await p.getByRole('searchbox').first().fill(barrio)
  await p.locator('.sitios button', { hasText: barrio }).first().click()
  await p.locator('.cabecera h2', { hasText: barrio }).waitFor()
}

/** Entra con el Google de mentira, que no pregunta nada. */
async function entra(p) {
  await p.getByRole('button', { name: 'Yo', exact: true }).click()
  await p.getByRole('link', { name: 'Entrar con Google' }).click()
  await p.getByRole('button', { name: 'Cambiar nombre' }).waitFor()
}
const sesion = (p) => p.evaluate(async () => (await fetch('/api/sesion')).json())
const suyos = async (p) => (await sesion(p)).yo.datos.favoritos
const pecados = (p) => p.locator('.carnet dl div', { hasText: 'Pecados' }).locator('dd').innerText()
const corta = (p) => p.context().route('**/api/**', (r) => r.abort())
const vuelve = (p) => p.context().unroute('**/api/**')

async function desliza(p, x, de, a) {
  const cdp = await p.context().newCDPSession(p)
  const toca = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y === undefined ? [] : [{ x, y }] })
  await toca('touchStart', de)
  for (let i = 1; i <= 10; i++) {
    await toca('touchMove', de + ((a - de) * i) / 10)
    await p.waitForTimeout(25)
  }
  await p.waitForTimeout(80)
  await toca('touchEnd')
}

/** Cuántos píxeles de cada color hay en un trozo de pantalla. */
async function cuentaColores(p, colores, clip) {
  const foto = (await p.screenshot({ clip })).toString('base64')
  return p.evaluate(async ([foto, colores]) => {
    const mapa = await createImageBitmap(new Blob([Uint8Array.from(atob(foto), (x) => x.charCodeAt(0))]))
    const c = new OffscreenCanvas(mapa.width, mapa.height).getContext('2d')
    c.drawImage(mapa, 0, 0)
    const d = c.getImageData(0, 0, mapa.width, mapa.height).data
    const n = Object.fromEntries(Object.keys(colores).map((k) => [k, 0]))
    for (let i = 0; i < d.length; i += 4) {
      for (const [k, [r, g, b]] of Object.entries(colores)) if (Math.abs(d[i] - r) + Math.abs(d[i + 1] - g) + Math.abs(d[i + 2] - b) < 40) n[k]++
    }
    return n
  }, [foto, colores])
}

// ---------------------------------------------------------------- A correr

const quiero = process.argv[2]
const cola = Object.entries(pruebas).filter(([n]) => !quiero || n.includes(quiero))
const outDir = join(carpeta, 'web')
await build({ logLevel: 'error', build: { outDir, emptyOutDir: true } })
const estatica = await preview({ appType: 'mpa', logLevel: 'error', build: { outDir }, preview: { port: 5301, host: '127.0.0.1' } })
const sola = estatica.resolvedUrls.local[0]
const api = await arranca({ puerto: 5302, web: outDir })
// Lo que ya había contado la gente
const deMadrid = JSON.parse(readFileSync(join(outDir, 'datos/28.json')))
const gruta = deMadrid.locales.find((l) => l[1] === 'Gruta77')[0]
/** Un pub del que no se sabe nada y al que uno solo le sube la copa por odio. */
const odiado = deMadrid.locales.find((l) => l[2] === 1 && !deMadrid.fichas[l[0]])[0]
for (const [i, [alias, copa]] of [['Uno', 10], ['Otro', 11], ['Gamberro', 900], ['Envidioso']].entries()) {
  await api.sql(`INSERT INTO usuarios (id, alias, creado) VALUES ('aaaaaaaa-0000-4000-8000-00000000000${i}', '${alias}', 0)`)
  if (copa) await api.sql(`INSERT INTO aportes (usuario, local_id, precios, musica, ofrece, horario, cambiado) VALUES ('aaaaaaaa-0000-4000-8000-00000000000${i}', '${gruta}', '{"copa":${copa}}', '["metal y punk"]', '[]', NULL, ${Date.now()})`)
}
await api.sql(`INSERT INTO aportes (usuario, local_id, precios, musica, ofrece, horario, cambiado) VALUES ('aaaaaaaa-0000-4000-8000-000000000003', '${odiado}', '{"copa":29.99,"cerveza":4}', '[]', '[]', NULL, ${Date.now()})`)
const navegador = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
let mal = 0

let gente = 0
async function corre(nombre, prueba) {
  const contextos = []
  const errores = []
  const abre = async (camino = '', { pase = true, pantalla, permisos = ['clipboard-read', 'clipboard-write'], sitio, url = `${api.url}/`, quien, antes, espera = true, ahora = AHORA, fallos, serviceWorkers = 'block' } = {}) => {
    const c = await navegador.newContext({ ...MOVIL, ...(pantalla && { viewport: pantalla }), locale: 'es-ES', timezoneId: 'Europe/Madrid', geolocation: sitio, serviceWorkers,
      // Cada uno desde su casa y, si entra con Google, con su cuenta
      extraHTTPHeaders: { 'x-ip': `10.0.0.${++gente}`, 'x-quien': quien ?? `quien-${gente}` } })
    contextos.push(c)
    await c.grantPermissions(permisos, { origin: new URL(url).origin })
    await c.route((u) => u.hostname !== '127.0.0.1', (r) => r.abort())
    if (pase) await c.addInitScript(() => localStorage.setItem('radar-de-copas:18', 'si'))
    await antes?.(c)
    const p = await c.newPage()
    p.setDefaultTimeout(8000 * LENTO)
    await p.clock.setFixedTime(ahora)
    const apunta = (t) => { if (!/Failed to load resource|openfreemap|ERR_FAILED/.test(t) && !fallos?.test(t)) errores.push(t) }
    p.on('pageerror', (e) => apunta(e.message))
    p.on('console', (m) => { if (m.type() === 'error') apunta(m.text()) })
    await p.goto(url + camino)
    if (espera) await p.locator('.cabecera h2').waitFor()
    return p
  }
  const t = Date.now()
  try {
    await prueba({ abre })
    assert.deepEqual(errores, [], 'errores en la consola')
    console.log(`✓ ${nombre} (${((Date.now() - t) / 1000).toFixed(1)} s)`)
  } catch (e) {
    mal++
    console.log(`✗ ${nombre}\n  ${e.message.split('\n').slice(0, 12).join('\n  ')}\n  ${e.stack.split('\n').find((l) => /web\.mjs/.test(l))?.trim()}`)
    if (process.env.FOTOS) await contextos.at(-1)?.pages()[0]?.screenshot({ path: join(process.env.FOTOS, `${nombre.replace(/\W+/g, '-')}.png`) }).catch(() => {})
  }
  await Promise.all(contextos.map((c) => c.close()))
}

await Promise.all(Array.from({ length: Number(process.env.A_LA_VEZ) || (LENTO > 1 ? 2 : 4) }, async () => {
  for (let x; (x = cola.shift());) await corre(...x)
}))
await navegador.close()
await api.para()
await new Promise((si) => { estatica.httpServer.closeAllConnections?.(); estatica.httpServer.close(si) })
rmSync(carpeta, { recursive: true })
console.log(mal ? `${mal} mal` : 'Todo en orden')
process.exit(mal ? 1 : 0)
