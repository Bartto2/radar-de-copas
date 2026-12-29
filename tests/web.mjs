// Prueba la app en un navegador de verdad, con tamaño de móvil y el dedo. Uso: npm run test:web [parte del nombre]
// Hace dos versiones en una carpeta temporal: una sin cuentas y otra contra un Supabase simulado.
import { mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { build, preview } from 'vite'
import { NUBE, nubeSimulada } from './nube.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')
const carpeta = mkdtempSync(join(tmpdir(), 'radar-'))
const AHORA = new Date('2027-01-02T00:30:00Z') // sábado, 01:30 en Madrid: media ciudad abierta
const MOVIL = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }

async function sirve(nombre, puerto, entorno) {
  for (const k of ['VITE_SUPABASE_URL', 'VITE_SUPABASE_KEY', 'VITE_ACCESOS', 'VITE_TESELAS']) process.env[k] = entorno[k] ?? ''
  const outDir = join(carpeta, nombre)
  await build({ logLevel: 'error', build: { outDir, emptyOutDir: true } })
  const s = await preview({ logLevel: 'error', build: { outDir }, preview: { port: puerto, strictPort: false, host: '127.0.0.1' } })
  return { s, url: s.resolvedUrls.local[0] }
}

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
    await p.waitForTimeout(2500)
    const colores = await cuentaColores(p, { tique: [247, 240, 82], magenta: [255, 46, 136], cian: [25, 227, 255] }, { x: 0, y: 130, width: 390, height: 500 })
    assert(colores.tique > 1500, `faltan tiques de entrada en el mapa (${colores.tique} píxeles)`)
    await busca(p, 'la via lactea', /La Vía Láctea/)
    await p.waitForTimeout(1500)
    await p.getByRole('button', { name: 'Cerrar la ficha' }).click()
    await p.getByText('garitos con ese nombre').waitFor() // vuelve a la búsqueda
    await p.getByRole('button', { name: 'Borrar la búsqueda' }).click()
    await p.waitForTimeout(800)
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
      const { fichas } = await (await fetch('datos/fichas.json')).json()
      return (await (await fetch('datos/madrid.json')).json()).find((l) => l[2] === 0 && !l[8] && !fichas[l[0]])[0]
    })
    await p.evaluate((id) => { location.hash = `/g/${id}` }, mudo)
    await p.getByText('En Google: no conocemos su taquilla').waitFor()
    assert.match(await p.locator('.cuenta').innerText(), /¿\? €/)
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
  },

  async 'los filtros quitan lo que no toca'({ abre }) {
    const p = await abre()
    const hay = async () => Number((await p.getByRole('button', { name: /^Ver .* garitos/ }).innerText()).replace(/\D/g, ''))
    await p.getByRole('button', { name: 'Filtros' }).click()
    const v = p.getByRole('dialog')
    const todos = await hay()
    await v.getByRole('button', { name: 'Discotecas' }).click()
    await p.waitForTimeout(400)
    const discotecas = await hay()
    await v.getByRole('button', { name: 'Techno', exact: true }).click()
    await p.waitForTimeout(400)
    const techno = await hay()
    assert(todos > discotecas && discotecas > techno && techno > 0, `${todos} > ${discotecas} > ${techno} > 0`)
    await v.getByRole('slider').first().fill('12')
    await v.getByText('12 €').waitFor()
    await v.getByRole('button', { name: /^Ver/ }).click()
    await p.getByRole('button', { name: 'Filtros: 3 puestos' }).click()
    await p.getByRole('dialog').getByRole('button', { name: 'Quitar todo' }).click()
    await p.waitForTimeout(400)
    assert.equal(await hay(), todos)
    await p.getByRole('dialog').getByRole('button', { name: 'Cerrar' }).click()
    // Abierto ahora: un sábado de madrugada hay unos cuantos y todos lo están
    await p.getByRole('button', { name: 'Abierto ahora' }).click()
    await p.locator('.asa').click()
    await p.locator('.tarjeta').first().waitFor()
    const tarjetas = await p.locator('.tarjeta').count()
    assert(tarjetas > 4)
    assert.equal(await p.locator('.tarjeta .abierto').count(), tarjetas)
  },

  async 'sin horario confirmado, la ficha dice hasta cuándo como mucho'({ abre }) {
    const p = await abre()
    await busca(p, 'trashcan', /Trashcan/)
    await p.getByText('Horario sin confirmar').first().waitFor()
    await p.locator('.estado', { hasText: 'Hoy, hasta las 06:00 como mucho' }).waitFor() // noche del viernes
    await p.locator('.asa').click()
    const nota = p.locator('.ficha .nota', { hasText: 'consta como café espectáculo' })
    assert.match(await nota.innerText(), /cierra como tarde a las 05:30\. Media hora más los viernes/)
    assert.match(await nota.getByRole('link', { name: 'censo de Madrid' }).getAttribute('href'), /^https:\/\/datos\.madrid\.es\//)
    await p.getByRole('button', { name: 'Cerrar la ficha' }).click()
    await p.getByRole('button', { name: 'Borrar la búsqueda' }).click()
    // Los que aguantan: discotecas del censo aunque no se sepa su horario, pero ningún bar de copas
    await p.getByRole('button', { name: 'Hasta las 5' }).click()
    await p.locator('.tarjeta').first().waitFor()
    assert.equal(await p.locator('.tarjeta', { hasText: /hasta las 0[23]:/ }).count(), 0)
  },

  async 'los barrios llevan a sus locales y se ordenan por precio'({ abre }) {
    const p = await abre('#/barrios')
    await p.getByRole('searchbox', { name: 'Buscar barrio' }).fill('justicia') // por su nombre oficial
    await p.getByRole('button', { name: /^Chueca/ }).click()
    await p.locator('.cabecera h2', { hasText: 'Chueca' }).waitFor()
    await p.getByRole('button', { name: 'Más baratos' }).click()
    assert.doesNotMatch(await p.locator('.tarjeta').first().innerText(), /¿\?/)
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
      const viejo = '0123456789ab', cambios = { fecha: '2027-01-01', nuevos: { ae19f4bda137: '2027-01-01' }, cerrados: { [viejo]: ['Bar Difunto', 'Malasaña, Madrid', '2026-12-31'] } }
      await c.route('**/datos/cambios.json', (r) => r.fulfill({ json: cambios }))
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
    await otro.getByRole('button', { name: 'Borrar' }).click()
    await otro.getByRole('button', { name: '¿Seguro?' }).click()
    await otro.getByText('Las de la casa').waitFor()
    assert.equal(await otro.getByText('La copiada').count(), 0)
  },

  async 'un chivatazo enciende el neón'({ abre }) {
    const p = await abre()
    await busca(p, 'malaba club', /Malaba Club/)
    await p.locator('.asa').click()
    await p.getByRole('button', { name: 'Chivarse del precio' }).click()
    const v = p.getByRole('dialog')
    await v.getByRole('button', { name: 'Soltarlo todo' }).click()
    await v.getByText('Suelta algo').waitFor()
    await v.getByRole('textbox', { name: 'Copa' }).fill('gratis')
    await v.getByRole('button', { name: 'Soltarlo todo' }).click()
    await v.getByText(/no hay quien se lo beba/).waitFor()
    await v.getByRole('textbox', { name: 'Copa' }).fill('9,5')
    await v.getByRole('button', { name: 'Vie' }).click()
    await v.getByLabel('De').fill('23:00')
    await v.getByRole('button', { name: 'Soltarlo todo' }).click()
    await v.getByText('Al horario le falta algo').waitFor()
    await v.getByLabel('a', { exact: true }).fill('06:00')
    await v.getByRole('button', { name: 'Techno', exact: true }).click()
    await v.getByRole('button', { name: 'Soltarlo todo' }).click()
    await p.getByText('Chivatazo recibido').waitFor()
    assert.match(await p.locator('.cuenta').innerText(), /9,5 €\s+lo dices tú/)
    assert.match(await p.locator('.estado').innerText(), /^Abierto · cierra a las 06:00/) // la noche del viernes
    await p.getByRole('button', { name: 'Yo', exact: true }).click()
    await p.getByText('Primera caña').waitFor()
    await p.locator('.elige-ruta button', { hasText: 'Copa 9,5 €' }).click()
    await p.locator('.asa').click()
    await p.getByRole('button', { name: 'Cambiar mi chivatazo' }).click()
    assert.equal(await p.getByRole('textbox', { name: 'Copa' }).inputValue(), '9,5')
    await p.getByRole('button', { name: 'Retirarlo' }).click()
    assert.match(await p.locator('.cuenta').innerText(), /Copa\s+¿\? €/)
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

  async 'la hoja sigue al dedo'({ abre }) {
    const p = await abre()
    const altura = () => p.locator('.hoja').getAttribute('data-altura')
    const hoja = async (de, a) => { await desliza(p, 195, de, a); await p.waitForTimeout(450) }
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

  async 'la ruleta acaba en un local de los que se ven'({ abre }) {
    const p = await abre()
    await p.getByRole('button', { name: '¿Dónde la lío?' }).click()
    await p.getByText('El radar está eligiendo').waitFor()
    await p.locator('.ficha').waitFor({ timeout: 9000 })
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
  },

  async 'sin cobertura avisa y deja insistir'({ abre }) {
    const p = await abre('', { espera: false, antes: (c) => c.route('**/datos/madrid.json', (r) => r.abort()) })
    await p.getByText('El portero no nos deja pasar').waitFor()
    await p.context().unroute('**/datos/madrid.json')
    await p.getByRole('button', { name: 'Insistir' }).click()
    await p.getByText(/a la vista$/).waitFor()
  },

  ...Object.fromEntries([['móvil pequeño', 320, 568], ['móvil tumbado', 740, 360], ['tableta', 820, 1180], ['ordenador', 1280, 800]].map(([donde, width, height]) => [
    `nada se sale en un ${donde}`,
    async ({ abre }) => {
      const p = await abre('', { pantalla: { width, height } })
      const penta = await idDe(p, 'El Penta')
      const casa = await p.evaluate(async () => (await (await fetch('datos/rutas.json')).json())[0])
      for (const camino of ['/', '/barrios', '/rutas', `/r/${encodeURIComponent(casa.nombre)}/${casa.paradas.join('.')}`, '/pecados', '/yo', `/g/${penta}`]) {
        await p.evaluate((c) => { location.hash = c }, camino)
        await p.waitForTimeout(350)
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

  async 'cuentas: entra con Google y sube lo que tenía'({ abre }) {
    const nube = nubeSimulada()
    const p = await abre('', { nube })
    const penta = await idDe(p, 'El Penta')
    await busca(p, 'penta', /El Penta/)
    await p.getByRole('button', { name: 'Guardar en tus pecados' }).click()
    await p.getByRole('button', { name: 'Yo', exact: true }).click()
    await p.getByRole('button', { name: 'Entrar con Google' }).click()
    await p.waitForFunction(() => !location.search.includes('code') && document.querySelector('.cabecera h2'))
    await p.getByRole('button', { name: 'Yo', exact: true }).click()
    await p.getByText('Todo guardado en tu cuenta.').waitFor()
    assert.equal(nube.proveedor, 'google')
    await p.getByText('ana@ejemplo.es').waitFor()
    assert.deepEqual(nube.tablas.favoritos.map((f) => f.local_id).sort(), ['0123456789ab', penta].sort())
    assert.equal(await p.locator('.carnet dl div', { hasText: 'Pecados' }).locator('dd').innerText(), '2', 'junta lo del móvil y lo de la cuenta')
    assert.equal(await p.getByText('Moderar chivatazos').count(), 0)

    // Sin cobertura se guarda en el móvil y sube al volver
    nube.caida = true
    await p.getByRole('button', { name: 'Rutas', exact: true }).click()
    await p.getByRole('button', { name: 'Montar una ruta' }).click()
    await p.getByRole('textbox', { name: /gesta/ }).fill('Sin cobertura')
    await p.getByRole('button', { name: 'Crear la ruta' }).click()
    await p.getByRole('button', { name: 'Yo', exact: true }).click()
    await p.getByText('1 cambio espera cobertura para subir.').waitFor()
    assert.equal(nube.tablas.rutas.length, 0)
    nube.caida = false
    await p.evaluate(() => dispatchEvent(new Event('online')))
    await p.getByText('Todo guardado en tu cuenta.').waitFor()
    assert.equal(nube.tablas.rutas[0].nombre, 'Sin cobertura')

    await p.getByRole('button', { name: 'Cambiar nombre' }).click()
    await p.getByRole('textbox', { name: 'Nombre de guerra' }).fill('La Ana')
    await p.getByRole('button', { name: 'Guardar', exact: true }).click()
    await p.getByRole('heading', { name: 'La Ana' }).waitFor()

    // Al salir no queda nada suyo en el móvil
    await p.getByRole('button', { name: 'Salir' }).click()
    await p.getByRole('button', { name: 'Entrar con Google' }).waitFor()
    assert.equal(await p.locator('.carnet dl div', { hasText: 'Pecados' }).locator('dd').innerText(), '0')
    assert(!(await p.evaluate(() => localStorage.getItem('radar-de-copas:v1'))).includes(penta))
  },

  async 'cuentas: la sesión y los datos siguen al volver a abrir'({ abre }) {
    const nube = nubeSimulada()
    const p = await abre('#/yo', { nube })
    await p.getByRole('button', { name: 'Entrar con Google' }).click()
    await p.waitForFunction(() => !location.search.includes('code') && document.querySelector('.cabecera h2'))
    await p.getByRole('button', { name: 'Pecados' }).click()
    await p.getByText('1 y subiendo').waitFor()
    nube.tablas.favoritos.push({ usuario: nube.yo.id, local_id: await idDe(p, 'El Penta') }) // desde otro móvil
    await p.reload()
    await p.getByText('2 y subiendo').waitFor()
    await p.locator('.tarjeta', { hasText: 'El Penta' }).waitFor()
  },

  async 'cuentas: con el correo manda un enlace'({ abre }) {
    const nube = nubeSimulada()
    const p = await abre('#/yo', { nube })
    await p.getByRole('button', { name: 'Entrar con mi correo' }).click()
    await p.getByRole('textbox', { name: 'Tu correo' }).fill('ana@ejemplo.es')
    nube.caida = true
    await p.getByRole('button', { name: 'Mándame el enlace' }).click()
    await p.getByRole('alert').getByText('El portero no contesta').waitFor()
    nube.caida = false
    await p.getByRole('button', { name: 'Mándame el enlace' }).click()
    await p.getByText('Te hemos mandado un enlace a ana@ejemplo.es').waitFor()
    assert.equal(nube.correos[0].email, 'ana@ejemplo.es')
  },

  async 'cuentas: lo que dice la gente sale en la ficha y un admin lo modera'({ abre }) {
    const nube = nubeSimulada({ rol: 'admin' })
    const p = await abre('', { nube })
    const id = await idDe(p, 'Malaba Club')
    nube.resumen = [{ local_id: id, precios: { copa: { p: 11, n: 4 } }, musica: ['techno'], ofrece: [], horario: null, n: 4 }]
    nube.tablas.aportes.push({ usuario: 'otra', local_id: id, precios: { copa: 900 }, musica: [], ofrece: [], horario: null, cambiado: '2027-01-01T20:00:00Z', perfiles: { alias: 'Gamberro' } })
    await p.reload()
    await busca(p, 'malaba club', /Malaba Club/)
    await p.locator('.cuenta', { hasText: '11 €' }).getByText('lo dicen 4 personas').waitFor()
    await p.getByRole('button', { name: 'Yo', exact: true }).click()
    await p.getByRole('button', { name: 'Entrar con Google' }).click()
    await p.waitForFunction(() => !location.search.includes('code') && document.querySelector('.cabecera h2'))
    await p.getByRole('button', { name: 'Yo', exact: true }).click()
    await p.getByText('Moderar chivatazos').waitFor()
    await p.getByText('Copa 900 € — Gamberro').waitFor()
    await p.getByRole('button', { name: 'Retirar este chivatazo' }).click()
    await p.getByText('Chivatazo retirado.').waitFor()
    assert.equal(nube.tablas.aportes.length, 0)
    await p.getByRole('button', { name: 'Borrar mi cuenta y todo lo mío' }).click()
    assert.equal(nube.borrada, undefined, 'primero pregunta')
    await p.getByRole('button', { name: /¿Seguro\?/ }).click()
    await p.getByText('Cuenta borrada').waitFor()
    assert(nube.borrada)
    await p.getByRole('button', { name: 'Entrar con Google' }).waitFor()
  },
}

// ---------------------------------------------------------------- Ayudas

async function busca(p, texto, nombre) {
  await p.getByRole('searchbox').first().fill(texto)
  await p.locator('.tarjeta').getByRole('button', { name: nombre }).first().click()
  await p.locator('.cabecera h2', { hasText: nombre }).waitFor()
}

const idDe = (p, nombre) => p.evaluate(async (n) => (await (await fetch('datos/madrid.json')).json()).find((l) => l[1] === n)[0], nombre)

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
    const mapa = await createImageBitmap(await (await fetch(`data:image/png;base64,${foto}`)).blob())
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
const local = await sirve('local', 5301, {})
const conNube = await sirve('nube', 5302, { VITE_SUPABASE_URL: NUBE, VITE_SUPABASE_KEY: 'clave-publica', VITE_ACCESOS: 'google,apple,email' })
const navegador = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
let mal = 0

async function corre(nombre, prueba) {
  const contextos = []
  const errores = []
  const abre = async (camino = '', { pase = true, pantalla, permisos = ['clipboard-read', 'clipboard-write'], sitio, nube, antes, espera = true } = {}) => {
    const { url } = nube ? conNube : local
    const c = await navegador.newContext({ ...MOVIL, ...(pantalla && { viewport: pantalla }), locale: 'es-ES', timezoneId: 'Europe/Madrid', geolocation: sitio })
    contextos.push(c)
    await c.grantPermissions(permisos, { origin: new URL(url).origin })
    await c.route((u) => u.hostname !== '127.0.0.1', (r) => (nube && r.request().url().startsWith(NUBE) ? nube.contesta(r) : r.abort()))
    if (pase) await c.addInitScript(() => localStorage.setItem('radar-de-copas:18', 'si'))
    await antes?.(c)
    const p = await c.newPage()
    p.setDefaultTimeout(8000)
    await p.clock.setFixedTime(AHORA)
    p.on('pageerror', (e) => errores.push(e.message))
    p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|openfreemap|ERR_FAILED/.test(m.text())) errores.push(m.text()) })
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

await Promise.all(Array.from({ length: Number(process.env.A_LA_VEZ) || 4 }, async () => {
  for (let x; (x = cola.shift());) await corre(...x)
}))
await navegador.close()
await Promise.all([local, conNube].map(({ s }) => new Promise((si) => { s.httpServer.closeAllConnections?.(); s.httpServer.close(si) })))
rmSync(carpeta, { recursive: true })
console.log(mal ? `${mal} mal` : 'Todo en orden')
process.exit(mal ? 1 : 0)
