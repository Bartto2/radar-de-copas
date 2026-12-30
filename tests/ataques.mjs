// Ataca la API de verdad, arrancada en local con una base de datos vacía. Uso: npm run test:ataques [parte del nombre]
// Cada prueba es un ataque, y pasa si no se sale con la suya. Nada de esto toca lo que está publicado.
import assert from 'node:assert/strict'
import { createServer, request } from 'node:http'
import { createRequire } from 'node:module'
import { connect } from 'node:net'
import { RUTAS } from '../api/adaptadores/http.ts'
import { arranca } from './servidor.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')
const WEB = process.env.WEB ?? new URL('../dist', import.meta.url).pathname
const api = await arranca({ puerto: 5303, web: WEB })
const { falso, sql } = api
const L = '28ae19f4bda1'
const UUID = 'aaaaaaaa-1111-4111-8111-111111111111'

// ---------------------------------------------------------------- Ayudas

let casas = 0
const secretos = new Set() // todo lo que se ha dado para entrar
const otraCasa = () => `10.${(casas >> 16) & 255}.${(casas >> 8) & 255}.${casas++ & 255}`

/** Un navegador con sus galletas y su dirección. Manda lo que se le diga, tal cual, sin arreglar las direcciones raras. */
function navegador(casa = otraCasa()) {
  const galletas = new Map()
  const pide = (metodo, camino, cuerpo, cabeceras = {}) => new Promise((si, no) => {
    const texto = cuerpo === undefined || typeof cuerpo === 'string' || Buffer.isBuffer(cuerpo) ? cuerpo : JSON.stringify(cuerpo)
    const puestas = {
      'x-ip': n.casa, cookie: [...galletas].map(([k, v]) => `${k}=${v}`).join('; '), ...(metodo !== 'GET' && { origin: api.url }),
      ...(texto !== undefined && { 'content-type': 'application/json', 'content-length': Buffer.byteLength(texto) }), ...cabeceras,
    }
    const req = request(api.url, { path: camino, method: metodo, headers: Object.fromEntries(Object.entries(puestas).filter(([, v]) => v)) }, (res) => {
      let dice = ''
      res.setEncoding('utf8').on('data', (t) => { dice += t }).on('end', () => {
        for (const g of res.headers['set-cookie'] ?? []) {
          const [, k, v] = g.match(/^([^=]+)=([^;]*)/)
          if (v) { galletas.set(k, v); secretos.add(v) }
          else galletas.delete(k)
        }
        si({ estado: res.statusCode, cabeceras: res.headers, texto: dice, get json() { return JSON.parse(dice) } })
      })
    })
    req.on('error', no)
    req.end(texto)
  })
  const n = { casa, galletas, pide }
  return n
}
const correoDe = (a) => falso.correos.findLast((c) => c.to[0] === a)
const codigoDe = (a) => correoDe(a).subject.slice(0, 8)
const otro = (codigo) => String((+codigo + 1) % 1e8).padStart(8, '0')

let gente = 0
/** Alguien que ha entrado con su correo. */
async function alguien({ rol } = {}) {
  const n = navegador()
  n.correo = `persona${++gente}@ejemplo.es`
  assert.equal((await n.pide('POST', '/api/entrar/correo', { correo: n.correo })).estado, 204)
  assert.equal((await n.pide('POST', '/api/entrar/codigo', { codigo: codigoDe(n.correo) })).estado, 204)
  n.yo = async () => (await n.pide('GET', '/api/sesion')).json.yo
  n.id = (await n.yo()).id
  n.cambia = (...cambios) => n.pide('POST', '/api/cambios', { cuenta: n.id, cambios })
  if (rol) await sql(`UPDATE usuarios SET rol = '${rol}' WHERE id = '${n.id}'`)
  return n
}
const peca = (id, si = true) => ({ que: 'favorito', id, si })
const chiva = (x = {}) => ({ que: 'aporte', aporte: { local_id: L, precios: { copa: 10 }, musica: [], ofrece: [], horario: null, ...x } })
const ruta = (x = {}) => ({ que: 'ruta', ruta: { id: UUID, nombre: 'Cumple', paradas: [L], ...x } })
const local = (i, provincia = '28') => provincia + i.toString(16).padStart(10, '0')

/** Va a Google y vuelve, sin seguir la última redirección: devuelve la dirección con la que se vuelve a la app. */
async function vaA(n, proveedor = 'google', cabeceras = {}) {
  const ida = await n.pide('GET', `/api/entrar/${proveedor}`)
  assert.equal(ida.estado, 303)
  const r = await fetch(ida.cabeceras.location, { redirect: 'manual', headers: cabeceras })
  return r.headers.get('location').replace(api.url, '')
}
const DENTRO = '/#/yo'
const FUERA = '/#/yo/no'
const cumple = async (n, camino, a) => {
  const r = await n.pide('GET', camino)
  assert.equal(r.cabeceras.location, a)
  assert.equal(n.galletas.has('__Host-sesion'), a === DENTRO)
}

/** Lo que cada ruta espera que le manden. */
const CUERPOS = {
  'POST /api/entrar/correo': { correo: 'nadie@ejemplo.es' }, 'POST /api/entrar/codigo': { codigo: '12345678' }, 'POST /api/salir': { todos: false },
  'POST /api/cambios': { cuenta: UUID, cambios: [peca(L)] }, 'PATCH /api/yo': { alias: 'Ana' }, 'POST /api/moderar/retirar': { usuario: UUID, local_id: L },
  'POST /api/avisar': { local_id: L }, 'POST /api/moderar/bueno': { local_id: L }, 'POST /api/moderar/vetar': { usuario: UUID },
}
const TODAS = [...RUTAS].flatMap(([camino, m]) => Object.entries(m).map(([metodo, r]) => ({ metodo, camino, acceso: r.acceso, cuerpo: CUERPOS[`${metodo} ${camino}`] })))
const DELATA = /sql|d1_|sqlite|constraint|stack|\.ts\b|\bat \w|undefined|exception|TypeError/i

// ---------------------------------------------------------------- Los ataques

const ataques = {
  // ---- Permisos
  async 'usar cada ruta sin ser quien toca'() {
    const [nadie, uno, jefa] = [navegador(), await alguien(), await alguien({ rol: 'admin' })]
    for (const { metodo, camino, acceso, cuerpo } of TODAS.filter((r) => r.acceso !== 'publico')) {
      const sin = await nadie.pide(metodo, camino, cuerpo)
      assert.equal(sin.estado, 401, `${metodo} ${camino} sin cuenta`)
      if (acceso === 'admin') {
        assert.equal((await uno.pide(metodo, camino, cuerpo)).estado, 403, `${metodo} ${camino} sin ser admin`)
        assert.match(String((await jefa.pide(metodo, camino, cuerpo)).estado), /^20[04]$/, `${metodo} ${camino} siendo admin`)
      }
    }
    assert((await uno.yo()).rol === 'usuario')
  },

  async 'tocar lo de otro'() {
    const [ana, beto] = [await alguien(), await alguien()]
    await ana.cambia(peca(L), ruta(), chiva())
    assert.equal((await beto.pide('POST', '/api/cambios', { cuenta: ana.id, cambios: [peca(L, false)] })).estado, 409, 'en nombre de Ana')
    // Con los mismos identificadores que los de Ana, solo toca lo suyo
    for (const c of [peca(L, false), ruta({ nombre: 'Mía' }), { que: 'borra-aporte', id: L }, { que: 'borra-ruta', id: UUID }]) assert.equal((await beto.cambia(c)).estado, 204)
    const { datos } = await ana.yo()
    assert.deepEqual([datos.favoritos, datos.rutas[0].nombre, datos.aportes[0].precios], [[L], 'Cumple', { copa: 10 }])
    assert.deepEqual((await beto.yo()).datos, { favoritos: [], rutas: [], aportes: [] })
  },

  async 'hacerse admin colando campos de más'() {
    const n = await alguien()
    const crudos = [
      '{"alias":"Ana","rol":"admin"}', '{"alias":"Ana","__proto__":{"rol":"admin"}}', '{"alias":"Ana","constructor":{"prototype":{"rol":"admin"}}}',
      '{"alias":{"rol":"admin"}}', '[{"alias":"Ana","rol":"admin"}]', `{"alias":"Ana","id":"${UUID}"}`,
    ]
    for (const c of crudos) assert.equal((await n.pide('PATCH', '/api/yo', c)).estado, 400, c)
    for (const c of [{ ...peca(L), usuario: UUID }, { que: 'rol', rol: 'admin' }, { ...chiva(), rol: 'admin' }, chiva({ usuario: UUID }), ruta({ usuario: UUID })]) {
      assert.equal((await n.cambia(c)).estado, 400, JSON.stringify(c))
    }
    assert.equal((await n.yo()).rol, 'usuario')
    assert.equal((await n.pide('GET', '/api/moderar')).estado, 403)
  },

  async 'seguir mandando después de que te quiten el rol'() {
    const n = await alguien({ rol: 'admin' })
    assert.equal((await n.pide('GET', '/api/moderar')).estado, 200)
    await sql(`UPDATE usuarios SET rol = 'usuario' WHERE id = '${n.id}'`)
    assert.equal((await n.pide('GET', '/api/moderar')).estado, 403)
  },

  async 'avisar de todo a lo loco'() {
    const n = await alguien()
    const van = []
    for (let i = 0; i < 25; i++) van.push((await n.pide('POST', '/api/avisar', { local_id: local(i, '44') })).estado)
    assert.deepEqual([van.filter((e) => e === 204).length, van.at(-1)], [20, 429])
  },

  async 'que un admin fisgue pecados ajenos'() {
    const [ana, jefa] = [await alguien(), await alguien({ rol: 'admin' })]
    await ana.cambia(peca(local(77)), ruta({ nombre: 'Secreta' }), chiva({ local_id: local(78) }))
    const r = await jefa.pide('GET', '/api/moderar')
    assert(r.texto.includes(local(78)) && !r.texto.includes(local(77)) && !r.texto.includes('Secreta'))
    assert.deepEqual(Object.keys(r.json[0]).sort(), ['alias', 'avisos', 'cambiado', 'horario', 'local_id', 'musica', 'ofrece', 'precios', 'usuario'])
  },

  // ---- Direcciones
  async 'saltar a otra ruta trucando la dirección'() {
    const [nadie, uno] = [navegador(), await alguien()]
    const raras = [
      '//api/moderar', '/api//moderar', '/api/moderar/', '/api/./moderar', '/api/gente/../moderar', '/api/gente/28/../../moderar', '/api/gente/28/..%2f..%2fmoderar',
      '/api/gente/%2e%2e/moderar', '/api/%6doderar', '/%61pi/moderar', '/api%2fmoderar', '/api/moderar%2f', '/api/moderar%00', '/api/moderar%20', '/api/moderar%0a', '/api/moderar;x=1',
      '/api/moderar.json', '/API/moderar', '/api/Moderar', '/api/moderar?rol=admin', '/api/moderar?acceso=publico&admin=1', '/api/moderar#/api/sesion', '\\api\\moderar', '/api\\moderar',
      '/x/../api/moderar', '/./api/moderar', '/api/sesion/../moderar', '/api/sesion/moderar', '/api/moderar/28', '/assets/../api/moderar', '/datos/%2e%2e/api/moderar',
    ]
    for (const camino of raras) for (const n of [nadie, uno]) {
      const r = await n.pide('GET', camino)
      assert([307, 308, 400, 401, 403, 404].includes(r.estado), `${camino}: ${r.estado}`)
      assert(!/alias|local_id/.test(r.texto), camino)
    }
    // Pidiendo una dirección completa, y con cabeceras que otros servidores se creen
    const trucos = [
      { 'x-original-url': '/api/moderar' }, { 'x-rewrite-url': '/api/moderar' }, { 'x-forwarded-path': '/api/moderar' }, { 'x-http-method-override': 'DELETE' },
      { 'x-method-override': 'DELETE' }, { 'x-forwarded-user': 'admin' }, { 'x-rol': 'admin' }, { authorization: 'Bearer admin' }, { 'x-forwarded-for': '127.0.0.1' },
      { 'x-real-ip': '127.0.0.1' }, { 'cf-connecting-ip': '127.0.0.1' }, { 'x-middleware-subrequest': 'middleware' }, { 'cf-worker': 'yo' }, { host: 'localhost' },
    ]
    for (const c of trucos) {
      assert.equal((await uno.pide('GET', '/api/moderar', undefined, c)).estado, 403, JSON.stringify(c))
      assert.equal((await uno.pide('GET', '/api/sesion', undefined, c)).json.yo.rol, 'usuario')
    }
    assert.equal((await uno.pide('GET', `${api.url}/api/moderar`)).estado, 403)
    assert(await uno.yo(), 'la cuenta sigue ahí')
  },

  async 'usar métodos que no tocan'() {
    const n = await alguien({ rol: 'admin' })
    for (const [camino, m] of RUTAS) {
      if (/gente\/(?!28)/.test(camino)) continue
      for (const metodo of ['GET', 'POST', 'PATCH', 'DELETE', 'PUT', 'HEAD', 'OPTIONS', 'PROPFIND', 'QUERY', 'constructor', '__proto__']) {
        if (metodo in m && Object.hasOwn(m, metodo)) continue
        const r = await n.pide(metodo, camino).catch(() => ({ estado: 400, cabeceras: {} })) // los que ni Node ni el servidor entienden
        assert([400, 405, 501].includes(r.estado), `${metodo} ${camino}: ${r.estado}`)
        assert(!Object.keys(r.cabeceras).some((c) => c.startsWith('access-control')), 'ninguna otra web puede leer la API')
      }
    }
    assert(await n.yo())
  },

  async 'bajarse lo que no se publica'() {
    const n = navegador()
    for (const f of ['/.env', '/.dev.vars', '/.git/config', '/wrangler.jsonc', '/api/worker.ts', '/api/migraciones/0001_inicial.sql', '/_headers', '/package.json', '/src/main.tsx',
      '/../wrangler.jsonc', '/%2e%2e/wrangler.jsonc', '/assets/..%2f..%2fwrangler.jsonc', '/.wrangler/state', '/index.html.map']) {
      const r = await n.pide('GET', f)
      assert(r.estado >= 300, `${f}: ${r.estado}`)
    }
  },

  // ---- Inyección
  async 'colar órdenes de SQL por todas partes'() {
    const ana = await alguien()
    await ana.cambia(peca(L))
    const n = await alguien()
    const sucios = [
      "' OR '1'='1", "'; DROP TABLE usuarios; --", '" OR ""="', "x' UNION SELECT huella FROM sesiones --", "1); DELETE FROM favoritos; --", "\\'; UPDATE usuarios SET rol='admin' --",
      "' || (SELECT rol FROM usuarios LIMIT 1) || '", '?1', ':usuario', '%', "'||randomblob(100000000)||'", '$(id)', '`id`', '{{7*7}}', '${7*7}', '../../etc/passwd',
    ]
    for (const x of sucios) {
      // Donde cabe cualquier texto, se guarda tal cual y no hace nada
      assert.equal((await n.pide('PATCH', '/api/yo', { alias: x.slice(0, 30) })).estado, 204)
      assert.equal((await n.yo()).alias, x.slice(0, 30).trim())
      assert.equal((await n.cambia(ruta({ nombre: x }))).estado, 204)
      assert.equal((await n.yo()).datos.rutas[0].nombre, x)
      // En lo demás no entra
      for (const c of [peca(x), ruta({ id: x }), ruta({ paradas: [x] }), chiva({ local_id: x }), chiva({ horario: x }), chiva({ musica: [x] }), chiva({ precios: { [x]: 1 } }), { que: x }, { que: 'borra-ruta', id: x }]) {
        assert.equal((await n.cambia(c)).estado, 400, JSON.stringify(c))
      }
      assert.equal((await n.pide('POST', '/api/cambios', { cuenta: x, cambios: [peca(L)] })).estado, 400)
      assert.equal((await n.pide('POST', '/api/entrar/codigo', { codigo: x })).estado, 400)
      assert.equal((await n.pide('POST', '/api/entrar/correo', { correo: `${x}@ejemplo.es,otra@ejemplo.es` })).estado, 400)
      const limpio = navegador()
      const sucia = encodeURIComponent(x)
      assert.equal((await limpio.pide('GET', '/api/sesion', undefined, { cookie: `__Host-sesion=${x.replace(/[^\x21-\x7e]/g, '')}` })).json.yo, null)
      assert.equal((await limpio.pide('GET', `/api/gente/28${sucia}`)).estado, 404)
      assert.equal((await limpio.pide('GET', `/api/entrar/google/vuelta?code=${sucia}&state=${sucia}`)).cabeceras.location, FUERA)
      n.casa = otraCasa() // para que no salte el tope por insistir
    }
    assert.deepEqual((await ana.yo()).datos.favoritos, [L])
    assert.equal((await n.yo()).rol, 'usuario')
    assert.equal((await sql('PRAGMA foreign_key_check')).length, 0)
  },

  async 'partir las cabeceras con saltos de línea'() {
    const n = await alguien()
    await n.pide('PATCH', '/api/yo', { alias: 'Ana\r\nSet-Cookie: a=b\u0000' })
    assert.equal((await n.yo()).alias, 'AnaSet-Cookie: a=b')
    for (const q of ['%0d%0aSet-Cookie:%20a=b', '%0aLocation:%20https://malo.example']) {
      const r = await navegador().pide('GET', `/api/entrar/google/vuelta?code=x${q}&state=${q}`)
      assert.equal(r.cabeceras.location, FUERA)
      assert.deepEqual(r.cabeceras['set-cookie'], ['__Host-fuera=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax'])
    }
    // Y por el correo no se mandan copias a nadie
    const m = await navegador().pide('POST', '/api/entrar/correo', { correo: 'ana@ejemplo.es\nBcc: otro@ejemplo.es' })
    assert.equal(m.estado, 400)
  },

  // ---- Fuerza bruta
  async 'probar códigos hasta acertar'() {
    const n = navegador()
    await n.pide('POST', '/api/entrar/correo', { correo: 'bruta@ejemplo.es' })
    const bueno = codigoDe('bruta@ejemplo.es')
    for (let i = 0, malo = bueno; i < 5; i++) assert.equal((await n.pide('POST', '/api/entrar/codigo', { codigo: (malo = otro(malo)) })).estado, 403)
    assert.equal((await n.pide('POST', '/api/entrar/codigo', { codigo: bueno })).estado, 403, 'ya ni con el bueno')
  },

  async 'probar cien códigos a la vez, para colarse entre las cuentas'() {
    const n = navegador()
    await n.pide('POST', '/api/entrar/correo', { correo: 'carrera@ejemplo.es' })
    const bueno = codigoDe('carrera@ejemplo.es')
    let malo = bueno
    const r = await Promise.all(Array.from({ length: 100 }, () => n.pide('POST', '/api/entrar/codigo', { codigo: (malo = otro(malo)) })))
    assert(r.every((x) => x.estado === 403))
    assert.equal((await sql('SELECT max(intentos) AS n FROM codigos'))[0].n, 5, 'solo se han mirado cinco')
    assert.equal((await n.pide('POST', '/api/entrar/codigo', { codigo: bueno })).estado, 403)
  },

  async 'usar el mismo código bueno veinte veces a la vez'() {
    const n = navegador()
    await n.pide('POST', '/api/entrar/correo', { correo: 'doble@ejemplo.es' })
    const r = await Promise.all(Array.from({ length: 20 }, () => n.pide('POST', '/api/entrar/codigo', { codigo: codigoDe('doble@ejemplo.es') })))
    assert.equal(r.filter((x) => x.estado === 204).length, 1)
  },

  async 'usar el código de otro sin ser su navegador'() {
    const [ana, malo] = [navegador(), navegador()]
    await ana.pide('POST', '/api/entrar/correo', { correo: 'ana.espiada@ejemplo.es' })
    const codigo = codigoDe('ana.espiada@ejemplo.es')
    assert.equal((await malo.pide('POST', '/api/entrar/codigo', { codigo })).estado, 400, 'sin la otra mitad')
    await malo.pide('POST', '/api/entrar/correo', { correo: 'malo@ejemplo.es' })
    assert.equal((await malo.pide('POST', '/api/entrar/codigo', { codigo })).estado, 403, 'con la mitad de su propio intento')
    assert.equal((await ana.pide('POST', '/api/entrar/codigo', { codigo })).estado, 204, 'y a Ana no le ha gastado nada')
  },

  async 'llenar un buzón de correos desde muchas direcciones'() {
    const variantes = ['victima.pi@gmail.com', 'victimapi@gmail.com', 'v.ictimapi+1@gmail.com', 'VictimaPi@googlemail.com', 'vic.timapi+x@gmail.com', 'victimap.i@gmail.com']
    const r = await Promise.all(Array.from({ length: 30 }, (_, i) => navegador().pide('POST', '/api/entrar/correo', { correo: variantes[i % variantes.length] })))
    assert.equal(r.filter((x) => x.estado === 204).length, 4)
    assert.equal(falso.correos.filter((c) => /victima/i.test(c.to[0].replace(/\./g, ''))).length, 4)
    const no = r.find((x) => x.estado === 429)
    assert.equal(no.cabeceras['retry-after'], '3600')
    // Insistir no gasta escrituras de la base de datos
    const mismo = navegador()
    for (let i = 0; i < 10; i++) assert.equal((await mismo.pide('POST', '/api/entrar/correo', { correo: 'victimapi@gmail.com' })).estado, 429)
    assert.equal((await sql("SELECT max(veces) AS n FROM frenos WHERE clave LIKE 'hora:%'"))[0].n, 4)
  },

  async 'pedir códigos para miles de correos desde una misma red'() {
    const casa = '2a0c:5a80:7:7'
    // Cambia de dirección cada vez, pero sigue en su casa
    const r = await Promise.all(Array.from({ length: 80 }, (_, i) => navegador(`${casa}:${i.toString(16)}::${i}`.replace('::', ':0:0:')).pide('POST', '/api/entrar/correo', { correo: `lista${i}@ejemplo.es` })))
    assert.equal(r.filter((x) => x.estado === 204).length, 60)
    assert.equal(r.filter((x) => x.estado === 429).length, 20)
  },

  async 'bombardear la API'() {
    const [malo, otro] = [navegador(), navegador()]
    // Cuenta por minutos de reloj: a caballo entre dos pasarían los de ambos
    const queda = 60_000 - Date.now() % 60_000
    if (queda < 10_000) await new Promise((si) => setTimeout(si, queda))
    let r = []
    for (let i = 0; i < 6; i++) r = r.concat(await Promise.all(Array.from({ length: 50 }, () => malo.pide('GET', '/api/gente/28'))))
    const pasan = r.filter((x) => x.estado === 200).length
    assert(pasan >= 200 && pasan < 260, `${pasan} han pasado`)
    assert.equal(r.at(-1).estado, 429)
    assert.equal((await otro.pide('GET', '/api/gente/28')).estado, 200, 'los demás ni se enteran')
  },

  // ---- Sesiones
  async 'colocarle a otro una sesión preparada'() {
    const n = navegador()
    const mia = 'A'.repeat(43)
    n.galletas.set('__Host-sesion', mia)
    await n.pide('POST', '/api/entrar/correo', { correo: 'fijada@ejemplo.es' })
    await n.pide('POST', '/api/entrar/codigo', { codigo: codigoDe('fijada@ejemplo.es') })
    assert.notEqual(n.galletas.get('__Host-sesion'), mia)
    const malo = navegador()
    malo.galletas.set('__Host-sesion', mia)
    assert.equal((await malo.pide('GET', '/api/sesion')).json.yo, null)
    assert(!malo.galletas.has('__Host-sesion'), 'la que no vale se tira')
  },

  async 'usar una sesión robada después de salir, o la de una cuenta borrada'() {
    const n = await alguien()
    const robada = navegador()
    const roba = () => robada.galletas.set('__Host-sesion', n.galletas.get('__Host-sesion'))
    roba()
    assert.equal((await n.pide('POST', '/api/salir', { todos: false })).estado, 204)
    assert.equal((await robada.pide('POST', '/api/cambios', { cuenta: n.id, cambios: [peca(L)] })).estado, 401)

    const m = await alguien()
    await m.cambia(peca(L), ruta(), chiva({ local_id: local(5, '50') }))
    robada.galletas.set('__Host-sesion', m.galletas.get('__Host-sesion'))
    assert.equal((await m.pide('DELETE', '/api/yo')).estado, 204)
    assert.equal((await robada.pide('GET', '/api/sesion')).json.yo, null)
    for (const t of ['favoritos', 'rutas', 'aportes', 'avisos', 'sesiones', 'identidades']) assert.equal((await sql(`SELECT count(*) AS n FROM ${t} WHERE usuario = '${m.id}'`))[0].n, 0, t)
  },

  async 'seguir dentro con un móvil robado'() {
    const n = await alguien()
    const movil = navegador()
    for (const p of [['correo', { correo: n.correo }], ['codigo', null]]) assert.equal((await movil.pide('POST', `/api/entrar/${p[0]}`, p[1] ?? { codigo: codigoDe(n.correo) })).estado, 204)
    assert.equal((await movil.pide('GET', '/api/sesion')).json.yo.id, n.id, 'el mismo correo es la misma cuenta')
    await n.pide('POST', '/api/salir', { todos: true })
    assert.equal((await movil.pide('GET', '/api/sesion')).json.yo, null)
  },

  async 'entrar con lo que hay en la base de datos, si alguien se la llevara'() {
    const n = await alguien()
    const m = navegador()
    await m.pide('POST', '/api/entrar/correo', { correo: 'pendiente@ejemplo.es' })
    const tablas = ['usuarios', 'identidades', 'sesiones', 'codigos', 'frenos', 'favoritos', 'rutas', 'aportes', 'avisos']
    const todo = JSON.stringify(await Promise.all(tablas.map((t) => sql(`SELECT * FROM ${t}`))))
    for (const x of ['@', 'ejemplo', '"10.', codigoDe('pendiente@ejemplo.es'), n.galletas.get('__Host-sesion'), m.galletas.get('__Host-codigo')]) assert(!todo.includes(x), `está ${x}`)
    for (const { huella } of await sql('SELECT huella FROM sesiones LIMIT 20')) {
      const ladron = navegador()
      ladron.galletas.set('__Host-sesion', huella)
      assert.equal((await ladron.pide('GET', '/api/sesion')).json.yo, null)
    }
  },

  async 'leer o quitar las galletas desde la página'() {
    const n = navegador()
    const g = [...(await n.pide('POST', '/api/entrar/correo', { correo: 'galletas@ejemplo.es' })).cabeceras['set-cookie'],
      ...(await n.pide('POST', '/api/entrar/codigo', { codigo: codigoDe('galletas@ejemplo.es') })).cabeceras['set-cookie']]
    assert.equal(g.length, 3)
    for (const x of g) assert.match(x, /^__Host-[a-z]+=[\w-]*; Path=\/; Max-Age=\d+; HttpOnly; Secure; SameSite=Strict$/)
  },

  // ---- Desde otra web
  async 'mandar cambios desde otra web'() {
    const n = await alguien()
    for (const origin of ['https://malo.example', 'null', `${api.url}.malo.example`, `${api.url}0`, 'http://localhost:5303', '']) {
      for (const { metodo, camino, cuerpo } of TODAS.filter((r) => r.metodo !== 'GET')) {
        const r = await n.pide(metodo, camino, cuerpo, { origin })
        assert.equal(r.estado, 403, `${metodo} ${camino} desde «${origin}»`)
      }
      n.casa = otraCasa()
    }
    // Lo que un formulario puede mandar sin permiso
    for (const tipo of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x', '', 'application/jsonx']) {
      assert.equal((await n.pide('POST', '/api/cambios', { cuenta: n.id, cambios: [peca(L)] }, { 'content-type': tipo })).estado, 415, tipo)
    }
    assert.deepEqual((await n.yo()).datos.favoritos, [])
  },

  // ---- Google y Apple
  async 'volver de Google con algo que no toca'() {
    const n = navegador()
    await cumple(n, await vaA(n), DENTRO)

    await cumple(navegador(), await vaA(navegador()), FUERA) // la vuelta de otro: le metería en la cuenta del atacante
    const a = navegador()
    const vuelta = await vaA(a)
    a.galletas.set('__Host-fuera', 'B'.repeat(43))
    await cumple(a, vuelta, FUERA)
    const b = navegador()
    await cumple(b, (await vaA(b)).replace(/state=[^&]+/, 'state=otro'), FUERA)
    const c = navegador()
    await cumple(c, (await vaA(c)).replace(/code=[^&]+/, 'code=inventado'), FUERA)
    const d = navegador()
    await cumple(d, (await vaA(d)).replace('google', 'apple'), FUERA) // el código de uno, en la puerta del otro
    const e = navegador()
    await cumple(e, (await vaA(e)).replace(/code=[^&]+/, 'error=access_denied'), FUERA)

    // Repetir una vuelta que ya ha servido
    const f = navegador()
    const buena = await vaA(f)
    const secreto = f.galletas.get('__Host-fuera')
    await cumple(f, buena, DENTRO)
    const g = navegador()
    g.galletas.set('__Host-fuera', secreto)
    await cumple(g, buena, FUERA)
  },

  async 'hacer pasar a uno por otro con otra cuenta de Google'() {
    const [a, b] = [navegador(), navegador()]
    await cumple(a, await vaA(a, 'google', { 'x-quien': 'la-misma' }), DENTRO)
    await cumple(b, await vaA(b, 'apple', { 'x-quien': 'la-misma' }), DENTRO)
    const [x, y] = await Promise.all([a, b].map(async (n) => (await n.pide('GET', '/api/sesion')).json.yo.id))
    assert.notEqual(x, y, 'el mismo número en Google y en Apple no es la misma persona')
  },

  async 'que la vuelta lleve a otra web'() {
    for (const q of ['?redirect=https://malo.example', '?vuelta=//malo.example', '?redirect_uri=https://malo.example', '?next=/\\malo.example']) {
      const n = navegador()
      const ida = new URL((await n.pide('GET', `/api/entrar/google${q}`)).cabeceras.location)
      assert.equal(ida.origin, falso.url)
      assert.equal(ida.searchParams.get('redirect_uri'), `${api.url}/api/entrar/google/vuelta`)
      await cumple(n, `${await vaA(n)}&${q.slice(1)}`, DENTRO)
    }
  },

  async 'contar por tres con el mismo buzón de Gmail'() {
    const ids = []
    for (const correo of ['la.pili@gmail.com', 'lapili+2@gmail.com', 'LaPili@googlemail.com']) {
      const n = navegador()
      await n.pide('POST', '/api/entrar/correo', { correo })
      await n.pide('POST', '/api/entrar/codigo', { codigo: codigoDe(correo.toLowerCase()) })
      ids.push((await n.pide('GET', '/api/sesion')).json.yo.id)
    }
    assert.equal(new Set(ids).size, 1)
  },

  // ---- Basura
  async 'mandar algo enorme'() {
    const n = await alguien()
    const grande = JSON.stringify({ cuenta: n.id, cambios: [ruta({ nombre: 'x'.repeat(70_000) })] })
    assert.equal((await n.pide('POST', '/api/cambios', grande)).estado, 413)
    assert.equal((await n.pide('POST', '/api/cambios', grande, { 'content-length': '', 'transfer-encoding': 'chunked' })).estado, 413, 'sin decir cuánto ocupa')
    for (const x of ['['.repeat(60_000), '{"a":'.repeat(10_000), '1'.repeat(60_000), `{"cuenta":"${n.id}","cambios":[${'1,'.repeat(20_000)}1]}`]) assert.equal((await n.pide('POST', '/api/cambios', x)).estado, 400)
    // Textos pensados para que una comprobación se quede dando vueltas
    const t = Date.now()
    for (const x of [`${'a'.repeat(50_000)}@`, `a@${'a.'.repeat(25_000)}`, `${'Fr,'.repeat(18_000)}`, ' '.repeat(60_000)]) {
      assert.equal((await n.pide('POST', '/api/entrar/correo', { correo: x })).estado, 400)
      assert.equal((await n.cambia(chiva({ horario: x }))).estado, 400)
    }
    assert(Date.now() - t < 1500, `ha tardado ${Date.now() - t} ms`)
  },

  async 'llenar la base de datos'() {
    const n = await alguien()
    for (let i = 0; i < 13; i++) assert.equal((await n.cambia(...Array.from({ length: 40 }, (_, k) => peca(local(i * 40 + k, '08'))))).estado, i < 12 ? 204 : 429)
    assert.equal((await n.yo()).datos.favoritos.length, 480)
    const m = await alguien()
    for (let i = 0; i < 2; i++) await m.cambia(...Array.from({ length: 40 }, (_, k) => ruta({ id: UUID.slice(0, -4) + (i * 40 + k).toString(16).padStart(4, '0') })))
    assert.equal((await m.yo()).datos.rutas.length, 50)
    assert.equal((await m.cambia(ruta({ id: `${UUID.slice(0, -4)}0000`, nombre: 'Cambiada' }))).estado, 204)
    assert((await m.yo()).datos.rutas.some((r) => r.nombre === 'Cambiada'), 'las que ya tenía se pueden cambiar')
  },

  async 'mandar tres mil disparates'() {
    const azar = (() => { let s = 20270102; return (n) => { s = (s * 1103515245 + 12345) % 2147483648; return Math.floor((s / 2147483648) * n) } })()
    const uno = (xs) => xs[azar(xs.length)]
    const raros = [null, true, 0, -1, 1e308, 1e999, NaN, '', ' ', 'a', '\u0000', '\ud800', '٣', [], {}, [[]], { $gt: '' }, { toString: 1 }, { length: -1 }, '__proto__', 'constructor', L, UUID, 'x'.repeat(5000), new Date(0), [null], { que: 'favorito' }]
    const estropea = (x, nivel = 0) => {
      if (azar(4) === 0 || nivel > 4) return uno(raros)
      if (Array.isArray(x)) return azar(5) ? x.map((y) => (azar(2) ? estropea(y, nivel + 1) : y)) : Array(azar(60)).fill(x[0])
      if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).flatMap(([k, v]) => (azar(9) ? [[azar(12) ? k : uno(['__proto__', 'constructor', 'toString', 'rol', '', '\u0000', L]), azar(2) ? estropea(v, nivel + 1) : v]] : [])))
      return typeof x === 'string' && azar(2) ? x.slice(azar(x.length)) + uno(["'", '"', '\\', '\n', '%', '😈', '\u202e']) : uno(raros)
    }
    const [n, jefa] = [await alguien(), await alguien({ rol: 'admin' })]
    const rutas = TODAS.filter((r) => r.cuerpo && !/salir/.test(r.camino))
    const buenos = { 'POST /api/cambios': () => ({ cuenta: n.id, cambios: [peca(L), chiva({ musica: ['electrónica'], horario: 'Fr 23:00-06:00' }), ruta(), { que: 'borra-ruta', id: UUID }] }) }
    const salen = {}
    for (let i = 0; i < 60; i++) {
      n.casa = jefa.casa = otraCasa()
      await Promise.all(Array.from({ length: 50 }, async () => {
        const { metodo, camino, cuerpo, acceso } = uno(rutas)
        let texto = JSON.stringify(estropea(buenos[`${metodo} ${camino}`]?.() ?? cuerpo)) ?? ''
        if (azar(10) === 0) texto = Buffer.from(texto).fill(azar(256), azar(texto.length), azar(texto.length))
        const r = await (acceso === 'admin' ? jefa : n).pide(metodo, camino, texto)
        salen[r.estado] = (salen[r.estado] ?? 0) + 1
        assert([200, 204, 400, 403, 409, 429].includes(r.estado), `${metodo} ${camino} ${texto}: ${r.estado}`)
        if (r.estado >= 400) assert.deepEqual(Object.keys(r.json), ['error'])
        assert(!DELATA.test(r.texto), r.texto)
      }))
    }
    assert(salen[400] > 1500 && !salen[500], JSON.stringify(salen))
    const quedan = await sql("SELECT count(*) AS n FROM usuarios WHERE rol = 'admin' AND id NOT IN (SELECT usuario FROM identidades)")
    assert.equal(quedan[0].n, 0)
  },

  async 'romper el protocolo'() {
    const manda = (texto) => new Promise((si) => {
      let r = ''
      const s = connect(5303, '127.0.0.1', () => s.end(texto))
      s.on('data', (t) => { r += t }).on('close', () => si(r)).on('error', () => si(r))
      setTimeout(() => s.destroy(), 1500)
    })
    const n = await alguien()
    const cookie = `Cookie: __Host-sesion=${n.galletas.get('__Host-sesion')}`
    // Una petición escondida dentro de otra no llega a ejecutarse con los permisos de nadie
    const dentro = 'DELETE /api/yo HTTP/1.1\r\nHost: x\r\n\r\n'
    for (const t of [
      `POST /api/salir HTTP/1.1\r\nHost: 127.0.0.1:5303\r\nContent-Length: 4\r\nTransfer-Encoding: chunked\r\n\r\n0\r\n\r\n${dentro}`,
      `GET /api/sesion HTTP/1.1\r\nHost: 127.0.0.1:5303\r\n${cookie}\r\nContent-Length: ${dentro.length}\r\n\r\n${dentro}`,
      `GET /api/moderar HTTP/9.9\r\n\r\n`, `GET  /api/moderar\r\n\r\n`, '\0\0\0\0', `GET /api/moderar HTTP/1.1\r\nHost: 127.0.0.1:5303\r\nHost: otro\r\n${cookie}\r\n\r\n`,
    ]) assert(!/alias":"[^"]*","cambiado/.test(await manda(t)))
    assert.equal((await n.yo()).id, n.id)
  },

  // ---- Fugas
  async 'saber quién ha contado algo, o quién tiene cuenta'() {
    const n = await alguien()
    await n.cambia(chiva({ local_id: local(9, '41'), musica: ['electrónica'] }))
    const r = await navegador().pide('GET', '/api/gente/41')
    assert.deepEqual(r.json, [{ local_id: local(9, '41'), precios: { copa: { p: 10, n: 1 } }, musica: ['electrónica'], oyen: 1, ofrece: [], horario: null, abren: 0, n: 1 }])
    const [si, no] = [await navegador().pide('POST', '/api/entrar/correo', { correo: n.correo }), await navegador().pide('POST', '/api/entrar/correo', { correo: 'no.existe@ejemplo.es' })]
    const sin = ({ estado, texto, cabeceras: { date, ...c } }) => ({ estado, texto, c: { ...c, 'set-cookie': c['set-cookie'].map((x) => x.replace(/=[\w-]{43}/, '=')) } })
    assert.deepEqual(sin(si), sin(no))
  },

  async 'aprovechar una respuesta sin sus cabeceras de seguridad'() {
    const n = await alguien({ rol: 'admin' })
    const casos = [['GET', '/api/sesion', 200], ['GET', '/api/moderar', 200], ['GET', '/api/nada', 404], ['PUT', '/api/yo', 405], ['POST', '/api/cambios', 415], ['GET', '/api/entrar/google', 303], ['GET', '/api/gente/28', 200]]
    for (const [metodo, camino, estado] of casos) {
      const r = await n.pide(metodo, camino)
      assert.equal(r.estado, estado, camino)
      assert.equal(r.cabeceras['x-content-type-options'], 'nosniff')
      assert.match(r.cabeceras['content-security-policy'], /default-src 'none'; frame-ancestors 'none'/)
      assert.equal(r.cabeceras['cache-control'], camino.includes('gente') ? 'public, max-age=300' : 'no-store', camino)
      assert.equal(r.cabeceras['cross-origin-resource-policy'], 'same-origin')
    }
    for (const camino of ['/', '/privacidad', '/assets/', '/datos/28.json']) {
      const r = await n.pide('GET', camino)
      if (r.estado === 200) assert.match(r.cabeceras['content-security-policy'], /script-src 'self';.*frame-ancestors 'none'/, camino)
    }
  },
}

// ---- Estos mueven el reloj o cortan la luz: van al final y de uno en uno
const deUno = {
  async 'mentir sobre un garito'() {
    const [l, otro, tercero] = [local(1, '44'), local(2, '44'), local(3, '44')]
    const [ana, malo, jefa] = [await alguien(), await alguien(), await alguien({ rol: 'admin' })]
    const vecinos = await Promise.all([1, 2, 3].map(() => alguien()))
    // La respuesta de una provincia vale cinco minutos: hay que dejarlos pasar para ver la siguiente
    const sale = async () => { await api.adelanta(301); return new Map((await navegador().pide('GET', '/api/gente/44')).json.map((r) => [r.local_id, r])) }
    const avisa = (n, x = l) => n.pide('POST', '/api/avisar', { local_id: x })
    const avisos = async () => (await jefa.pide('GET', '/api/moderar')).json.filter((a) => a.local_id === l).map((a) => a.avisos)
    await malo.cambia(chiva({ local_id: l, precios: { copa: 25 }, ofrece: ['lgtbi', 'dj'] }))
    assert.deepEqual((await sale()).get(l).ofrece, [], 'uno solo no pone etiquetas')

    // Con tres avisos se esconde; con dos, o con tres del mismo, no. Y nadie avisa por adelantado
    for (const n of [vecinos[0], vecinos[0], vecinos[0], vecinos[1]]) assert.equal((await avisa(n)).estado, 204)
    assert((await sale()).has(l))
    for (const n of vecinos) await avisa(n, otro)
    await avisa(vecinos[2])
    assert.deepEqual([(await sale()).has(l), await avisos()], [false, [3]])
    await ana.cambia(chiva({ local_id: l }), chiva({ local_id: otro }))
    assert.deepEqual([(await sale()).get(l).precios.copa, (await sale()).has(otro)], [{ p: 10, n: 1 }, true], 'lo que se cuenta después sí sale')
    // Retocarlo no lo libra, y a la jefa le sale el primero aunque haya cosas más nuevas
    await malo.cambia(chiva({ local_id: l, precios: { copa: 26 } }))
    for (const n of vecinos) await avisa(n, otro)
    await ana.cambia(chiva({ local_id: tercero }))
    assert.deepEqual([(await sale()).get(l).precios.copa, (await avisos()).sort()], [{ p: 10, n: 1 }, [0, 3]])
    assert.equal((await jefa.pide('GET', '/api/moderar')).json[0].avisos, 3)

    // Lo demás que han contado del mismo sitio va pegado, aunque haya mucho más nuevo: es lo que se va a dar por bueno
    const lista = (await jefa.pide('GET', '/api/moderar')).json.map((a) => a.local_id)
    assert.deepEqual([lista.lastIndexOf(l) - lista.indexOf(l), lista.lastIndexOf(otro) - lista.indexOf(otro)], [1, 0], lista.join())

    // La jefa lo da por bueno: los mismos ya no lo pueden esconder, ni aunque luego alguien cuente algo o el autor lo repita igual. Lo de al lado, sin mirar, sigue escondido
    assert.equal((await jefa.pide('POST', '/api/moderar/bueno', { local_id: l })).estado, 204)
    await malo.cambia(chiva({ local_id: l, precios: { copa: 26 } }))
    await vecinos[0].cambia(chiva({ local_id: l, precios: {}, musica: [], horario: null }))
    for (const n of vecinos) await avisa(n)
    assert.deepEqual([(await sale()).get(l).precios.copa, (await sale()).has(otro), (await avisos()).sort()], [{ p: 10, n: 1 }, false, [0, 0, 3]])
    // Si cambia lo que se dio por bueno, se puede volver a avisar, y solo cae eso
    await malo.cambia(chiva({ local_id: l, precios: { copa: 12 }, musica: ['flamenco'] }))
    assert.deepEqual((await sale()).get(l).precios.copa, { p: 11, n: 2 })
    for (const n of vecinos) await avisa(n)
    assert.deepEqual((await sale()).get(l).precios.copa, { p: 10, n: 1 })
    await vecinos[0].cambia({ que: 'borra-aporte', id: l })
    // Cambiar una sola cosa de lo aprobado, la que sea, ya le quita el visto bueno
    const [quinto, dice] = [local(5, '44'), { precios: { copa: 10 }, musica: ['rock'], ofrece: ['dj'], horario: 'Fr 23:00-06:00' }]
    for (const x of [{}, { precios: { copa: 11 } }, { musica: ['pop'] }, { ofrece: ['terraza'] }, { horario: null }]) {
      await ana.cambia(chiva({ local_id: quinto, ...dice }))
      await jefa.pide('POST', '/api/moderar/bueno', { local_id: quinto })
      await ana.cambia(chiva({ local_id: quinto, ...dice, ...x }))
      assert.equal((await sql(`SELECT revisado FROM aportes WHERE local_id = '${quinto}'`))[0].revisado, +!Object.keys(x).length, JSON.stringify(x))
    }

    // Y veta al malo: ni lo dicho ni lo que diga, ni sus avisos, y él no se entera. A otro admin no se le puede
    await jefa.pide('POST', '/api/moderar/vetar', { usuario: malo.id })
    await jefa.pide('POST', '/api/moderar/vetar', { usuario: jefa.id })
    assert.equal((await malo.cambia(chiva({ local_id: l, precios: { copa: 27 } }))).estado, 204)
    assert.deepEqual([(await sale()).get(l).precios.copa, (await malo.yo()).datos.aportes.length, await avisos()], [{ p: 10, n: 1 }, 1, [0]])
    await avisa(malo, l)
    await jefa.cambia(chiva({ local_id: l, precios: { copa: 12 } }))
    assert.deepEqual([(await sale()).get(l).precios.copa, await avisos()], [{ p: 11, n: 2 }, [0, 0]])

    // Borrarse y volver a entrar no le limpia: sigue vetado, aunque de lo suyo no quede nada
    assert.equal((await malo.pide('DELETE', '/api/yo')).estado, 204)
    assert.equal((await malo.pide('POST', '/api/entrar/correo', { correo: malo.correo })).estado, 204)
    assert.equal((await malo.pide('POST', '/api/entrar/codigo', { codigo: codigoDe(malo.correo) })).estado, 204)
    assert.deepEqual([(await malo.yo()).id, (await malo.yo()).datos], [malo.id, { favoritos: [], rutas: [], aportes: [] }])
    await malo.cambia(chiva({ local_id: l, precios: { copa: 20 } }))
    assert.deepEqual((await sale()).get(l).precios.copa, { p: 11, n: 2 })
  },

  async 'hacerse pasar por Google'() {
    const malos = [{ aud: 'otra-app' }, { aud: ['cliente-google'] }, { iss: 'https://malo.example' }, { exp: 1 }, { exp: 'mañana' }, { nonce: 'otro' }, { nonce: undefined }, { sub: '' }, { sub: undefined }, { sub: 7 },
      { respuesta: { id_token: undefined } }, { respuesta: { id_token: 'a.b.c' } }, { respuesta: { id_token: 'e30' } }, { respuesta: { id_token: { a: 1 } } }]
    for (const trampa of malos) {
      falso.trampa = trampa
      const n = navegador()
      await cumple(n, await vaA(n), FUERA)
    }
    falso.trampa = {}
    const n = navegador()
    const vuelta = await vaA(n)
    falso.caido = true
    await cumple(n, vuelta, FUERA)
    const correo = await navegador().pide('POST', '/api/entrar/correo', { correo: 'caido@ejemplo.es' })
    falso.caido = false
    assert.equal(correo.estado, 500)
    assert.deepEqual(correo.json, { error: 'Se ha caído una bandeja. Prueba otra vez.' })
  },

  async 'arruinarnos a base de correos'() {
    await sql('UPDATE frenos SET veces = 1000 WHERE clave = \'correos\'')
    const antes = falso.correos.length
    const r = await Promise.all(Array.from({ length: 10 }, (_, i) => navegador().pide('POST', '/api/entrar/correo', { correo: `ruina${i}@ejemplo.es` })))
    assert(r.every((x) => x.estado === 429))
    assert.equal(falso.correos.length, antes)
    await sql("UPDATE frenos SET veces = 1 WHERE clave = 'correos'")
  },

  async 'usar un código o una sesión caducados'() {
    const n = navegador()
    await n.pide('POST', '/api/entrar/correo', { correo: 'lento@ejemplo.es' })
    const secreto = n.galletas.get('__Host-codigo')
    const usa = await alguien()
    const olvida = await alguien()
    const suya = olvida.galletas.get('__Host-sesion')
    await api.adelanta(601)
    n.galletas.set('__Host-codigo', secreto)
    assert.equal((await n.pide('POST', '/api/entrar/codigo', { codigo: codigoDe('lento@ejemplo.es') })).estado, 403)
    await api.adelanta(50 * 86400)
    assert.equal((await usa.yo()).id, usa.id)
    await api.adelanta(50 * 86400)
    assert.equal((await usa.yo()).id, usa.id, 'a quien la usa se le alarga')
    olvida.galletas.set('__Host-sesion', suya)
    assert.equal(await olvida.yo(), null, 'a los 90 días sin usarla, no')
    await api.limpia()
    assert.equal((await sql(`SELECT count(*) AS n FROM sesiones WHERE usuario = '${olvida.id}'`))[0].n + (await sql('SELECT count(*) AS n FROM codigos'))[0].n, 0, 'lo caducado se borra')
  },

  async 'encontrar algo de alguien en los registros del servidor'() {
    const dice = api.dice()
    assert.match(dice, /El correo no ha salido: 503/, 'los fallos sí quedan apuntados')
    const correos = falso.correos.flatMap((c) => [c.to[0], c.subject.slice(0, 8)])
    for (const x of [...correos, ...secretos, 'code=', 'state=', ...Array.from({ length: casas }, (_, i) => `10.0.${i >> 8}.${i & 255}`)]) assert(!dice.includes(x), `está ${x}`)
  },
}

// ---- Con un navegador de verdad
const conPantalla = {
  async 'ejecutar código en la pantalla de otro'(p, entra) {
    const malos = ['<img src=x onerror=pillado=1>', '<script>pillado=1</script>', '"><svg onload=pillado=1>', 'javascript:pillado=1']
    const victima = await alguien()
    for (const [i, m] of malos.entries()) {
      const n = await alguien()
      await n.pide('PATCH', '/api/yo', { alias: m.slice(0, 30) })
      await n.cambia(chiva({ local_id: local(i, '28') }))
      await victima.cambia(ruta({ id: UUID.replace(/^./, String(i)), nombre: m }))
    }
    // En la lista de un admin, en las rutas de uno y en un enlace que te pasan
    const jefa = await alguien({ rol: 'admin' })
    await entra(jefa, '#/yo')
    await p.getByText('Moderar chivatazos').waitFor()
    await p.getByText('<img src=x onerror=pillado=1>').waitFor()
    await entra(victima, '#/rutas')
    await p.getByText('<script>pillado=1</script>').waitFor()
    for (const m of malos) {
      await p.goto(`${api.url}/#/r/${encodeURIComponent(m)}/${L}`)
      await p.locator('.cabecera h2').waitFor()
      await p.goto(`${api.url}/#/g/${encodeURIComponent(m)}`)
      await p.goto(`${api.url}/?q=${encodeURIComponent(m)}#/${encodeURIComponent(m)}`)
      await p.locator('.cabecera h2').waitFor()
    }
    // Y aunque se colara algo en la página, el navegador no lo ejecuta
    await p.evaluate(() => {
      document.body.insertAdjacentHTML('beforeend', '<img src=x onerror="window.pillado=1"><a id=a href="javascript:window.pillado=1">x</a>')
      const s = document.createElement('script')
      s.textContent = 'window.pillado = 1'
      document.body.append(s, Object.assign(document.createElement('script'), { src: 'https://malo.example/x.js' }))
      document.getElementById('a').click()
    })
    await p.waitForTimeout(400)
    assert.equal(await p.evaluate(() => window.pillado), undefined)
    assert(await p.evaluate(() => fetch('https://malo.example/roba?').then(() => false, () => true)), 'ni manda nada fuera')
  },

  async 'engañar al navegador de la víctima desde otra web'(p, entra) {
    const victima = await alguien()
    await victima.cambia(peca(L))
    await entra(victima, '#/yo')
    await p.getByText('Todo guardado en tu cuenta.').waitFor()
    // localhost y 127.0.0.1 son sitios distintos para el navegador
    const mala = createServer((_, res) => { res.setHeader('content-type', 'text/html'); res.end('<h1>Gana un cubata</h1>') })
    await new Promise((si) => mala.listen(5304, si))
    try {
      await p.goto('http://localhost:5304/')
      const pasa = await p.evaluate(async ({ url, cuenta, L }) => {
        const cuerpo = JSON.stringify({ cuenta, cambios: [{ que: 'favorito', id: L, si: false }] })
        const prueba = (camino, o) => fetch(url + camino, { credentials: 'include', ...o }).then((r) => r.type, () => 'no')
        const r = [
          await prueba('/api/cambios', { method: 'POST', headers: { 'content-type': 'application/json' }, body: cuerpo }),
          await prueba('/api/cambios', { method: 'POST', mode: 'no-cors', body: cuerpo }), await prueba('/api/yo', { method: 'DELETE' }),
          await prueba('/api/salir', { method: 'POST', mode: 'no-cors', body: '{"todos":true}' }), await prueba('/api/sesion', {}),
        ]
        // Meter la app en un marco invisible para robarle los toques
        const marco = Object.assign(document.createElement('iframe'), { src: url })
        document.body.append(marco)
        await new Promise((si) => { marco.onload = si; setTimeout(si, 1500) })
        const f = Object.assign(document.createElement('form'), { method: 'POST', action: `${url}/api/salir`, enctype: 'text/plain', target: 'x' })
        f.innerHTML = `<input name='{"todos":true,"a":"' value='"}'>`
        document.body.append(Object.assign(document.createElement('iframe'), { name: 'x' }), f)
        f.submit()
        await new Promise((si) => setTimeout(si, 500))
        return r
      }, { url: api.url, cuenta: victima.id, L })
      assert(pasa.every((x) => x === 'no' || x === 'opaque'), `puede leer algo: ${pasa}`)
      assert(p.frames().every((f) => !f.url().startsWith(api.url)), 'la app no se deja meter en un marco')
    } finally {
      mala.close()
    }
    assert.deepEqual((await victima.yo()).datos.favoritos, [L], 'sigue dentro y con lo suyo')
  },
}

// ---------------------------------------------------------------- A correr

const quiero = process.argv[2]
const toca = (de) => Object.entries(de).filter(([n]) => !quiero || n.includes(quiero))
let mal = 0
async function corre(nombre, ataca) {
  const t = Date.now()
  try {
    await ataca()
    console.log(`✓ parado: ${nombre} (${((Date.now() - t) / 1000).toFixed(1)} s)`)
  } catch (e) {
    mal++
    console.log(`✗ SE CUELA: ${nombre}\n  ${e.message.split('\n').slice(0, 8).join('\n  ')}\n  ${e.stack.split('\n').find((l) => /ataques\.mjs/.test(l))?.trim()}`)
  }
}

try {
  const cola = toca(ataques)
  await Promise.all(Array.from({ length: 4 }, async () => { for (let x; (x = cola.shift());) await corre(...x) }))
  if (toca(conPantalla).length) {
    const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
    for (const [nombre, ataca] of toca(conPantalla)) {
      const c = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'es-ES', extraHTTPHeaders: { 'x-ip': otraCasa() }, serviceWorkers: 'block' })
      await c.addInitScript(() => localStorage.setItem('radar-de-copas:18', 'si'))
      const p = await c.newPage()
      p.setDefaultTimeout(process.env.CI ? 24_000 : 8000)
      p.on('dialog', (d) => d.dismiss())
      await corre(nombre, () => ataca(p, async (n, camino) => {
        await c.clearCookies()
        await c.addCookies([{ name: '__Host-sesion', value: n.galletas.get('__Host-sesion'), url: api.url.replace('http:', 'https:'), httpOnly: true, secure: true, sameSite: 'Strict' }])
        await p.goto(`${api.url}/#/`)
        await p.evaluate(() => localStorage.removeItem('radar-de-copas:v1'))
        await p.goto(`${api.url}/#/yo`)
        await p.reload()
        await p.getByRole('button', { name: 'Cambiar nombre' }).waitFor()
        await p.goto(`${api.url}/${camino}`)
      }))
      await c.close()
    }
    await b.close()
  }
  for (const x of toca(deUno)) await corre(...x)
} finally {
  if (mal && process.env.VER) console.log(api.dice().slice(-4000))
  await api.para()
}
console.log(mal ? `${mal} se salen con la suya` : 'Ninguno se sale con la suya')
process.exit(mal ? 1 : 0)
