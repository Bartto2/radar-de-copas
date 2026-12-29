// Arranca la API en local, con su base de datos vacía, y lo que hay fuera de ella de mentira: un Google, un Apple y un buzón.
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const RAIZ = new URL('..', import.meta.url).pathname
const WRANGLER = join(RAIZ, 'node_modules/.bin/wrangler')
const base64url = (x) => Buffer.from(x).toString('base64url')

/** Hace de Google y de Apple, y deja entrar sin preguntar a quien diga la cabecera x-quien. `trampa` cambia lo que responde. */
async function fuera() {
  const f = { correos: [], trampa: {}, canjes: 0, caido: false }
  const codigos = new Map()
  const s = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x')
    let cuerpo = ''
    for await (const t of req) cuerpo += t
    const responde = (estado, datos = {}) => { res.writeHead(estado, { 'content-type': 'application/json' }); res.end(JSON.stringify(datos)) }
    if (f.caido) return responde(503)
    if (u.pathname === '/correo') {
      if (req.headers.authorization !== 'Bearer clave-del-correo') return responde(401)
      f.correos.push(JSON.parse(cuerpo))
      return responde(200, { id: 'x' })
    }
    if (u.pathname === '/canjea') {
      f.canjes++
      const q = new URLSearchParams(cuerpo)
      const c = codigos.get(q.get('code'))
      codigos.delete(q.get('code'))
      if (!c || q.get('client_secret') !== 'secreto-de-cliente' || q.get('redirect_uri') !== c.redirect_uri || q.get('client_id') !== c.client_id
        || createHash('sha256').update(q.get('code_verifier') ?? '').digest('base64url') !== c.code_challenge) return responde(400, { error: 'invalid_grant' })
      const dice = { iss: f.url, aud: c.client_id, sub: c.sub, exp: Math.floor(Date.now() / 1000) + 600, nonce: c.nonce, ...f.trampa }
      return responde(200, { id_token: `${base64url('{"alg":"none"}')}.${base64url(JSON.stringify(dice))}.x`, ...f.trampa.respuesta })
    }
    const q = Object.fromEntries(u.searchParams)
    if (!/^http:\/\/127\.0\.0\.1:\d+\/api\/entrar\/(google|apple)\/vuelta$/.test(q.redirect_uri)) return responde(400) // solo vuelve a donde sabe
    const code = base64url(createHash('sha256').update(req.url + codigos.size + Math.random()).digest())
    codigos.set(code, { ...q, sub: req.headers['x-quien'] ?? 'ana' })
    res.writeHead(302, { location: `${q.redirect_uri}?${new URLSearchParams({ code, state: q.state })}` })
    res.end()
  })
  await new Promise((si) => s.listen(0, '127.0.0.1', si))
  f.url = `http://127.0.0.1:${s.address().port}`
  f.para = () => { s.closeAllConnections(); s.close() }
  return f
}

/** `web` es la carpeta con la app ya construida, si hace falta. */
export async function arranca({ puerto, web }) {
  const carpeta = mkdtempSync(join(tmpdir(), 'radar-api-'))
  const env = { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' }
  const comunes = ['-c', join(RAIZ, 'tests/wrangler.jsonc'), '--persist-to', carpeta]
  const m = spawnSync(WRANGLER, ['d1', 'migrations', 'apply', 'BD', '--local', ...comunes], { env, encoding: 'utf8' })
  if (m.status !== 0) throw new Error(`Las migraciones han fallado:\n${m.stdout}${m.stderr}`)

  const falso = await fuera()
  const w = spawn(WRANGLER, ['dev', ...comunes, '--ip', '127.0.0.1', '--port', String(puerto), '--inspector-port', '0', '--var', `FALSO:${falso.url}`, ...(web ? ['--assets', web] : [])], { env, detached: true })
  let dice = ''
  for (const s of [w.stdout, w.stderr]) s.on('data', (t) => { dice += t })
  const url = `http://127.0.0.1:${puerto}`
  for (const hasta = Date.now() + 40_000; ;) {
    if (await fetch(`${url}/api/sesion`).then((r) => r.ok, () => false)) break
    if (Date.now() > hasta || w.exitCode !== null) throw new Error(`La API no arranca:\n${dice}`)
    await new Promise((si) => setTimeout(si, 200))
  }
  const manda = (que, body) => fetch(`${url}/prueba/${que}`, { method: 'POST', body })
  return {
    url, falso,
    sql: async (orden) => (await manda('sql', orden)).json(),
    adelanta: (segundos) => manda('reloj', String(segundos)),
    limpia: () => manda('limpia'),
    /** Lo que ha escrito el servidor. */
    dice: () => dice,
    async para() {
      falso.para()
      try { process.kill(-w.pid) } catch { /* ya no está */ }
      await new Promise((si) => (w.exitCode === null && w.signalCode === null ? w.once('exit', si) : si()))
      rmSync(carpeta, { recursive: true, force: true })
    },
  }
}
