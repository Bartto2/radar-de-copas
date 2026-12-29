// Un Supabase de mentira, en memoria: lo justo de su API para probar cuentas, permisos ya aplicados y cortes de red.
export const NUBE = 'https://nube.ejemplo.test'
const CORS = {
  'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*',
}
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')

export function nubeSimulada({ rol = 'usuario' } = {}) {
  const yo = { id: '00000000-0000-4000-8000-00000000000a', email: 'ana@ejemplo.es', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2027-01-01T00:00:00Z' }
  const nube = {
    yo, proveedor: undefined, caida: false, borrada: undefined, correos: [], resumen: [],
    tablas: { perfiles: [{ id: yo.id, alias: 'Ave nocturna 1234', rol }], favoritos: [{ usuario: yo.id, local_id: '0123456789ab' }], rutas: [], aportes: [] },
    async contesta(ruta) {
      const q = ruta.request()
      const u = new URL(q.url())
      const metodo = q.method()
      const di = (status, cuerpo, headers = {}) => ruta.fulfill({ status, headers: { ...CORS, 'content-type': 'application/json', ...headers }, body: cuerpo === undefined ? '' : JSON.stringify(cuerpo) })
      if (nube.caida) return ruta.abort('internetdisconnected')
      if (metodo === 'OPTIONS') return di(204)
      const cuerpo = () => q.postDataJSON()
      const [, api, , donde, que] = u.pathname.split('/')

      if (api === 'auth') {
        if (donde === 'authorize') {
          nube.proveedor = u.searchParams.get('provider')
          if (!u.searchParams.get('code_challenge')) return di(400, { message: 'falta PKCE' })
          return ruta.fulfill({ status: 302, headers: { location: `${u.searchParams.get('redirect_to')}?code=un-codigo` } })
        }
        if (donde === 'token') {
          if (cuerpo().auth_code !== 'un-codigo' || !cuerpo().code_verifier) return di(400, { message: 'código malo' })
          const exp = Math.floor(Date.now() / 1000) + 10 * 365 * 86400
          return di(200, {
            access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: yo.id, exp, role: 'authenticated', aud: 'authenticated' })}.firma`,
            token_type: 'bearer', expires_in: exp - Math.floor(Date.now() / 1000), expires_at: exp, refresh_token: 'refresco', user: yo,
          })
        }
        if (donde === 'otp') {
          nube.correos.push(cuerpo())
          return di(200, {})
        }
        if (donde === 'user') return di(200, yo)
        return di(204)
      }

      // PostgREST: /rest/v1/<tabla>?columna=eq.valor
      if (donde === 'rpc') {
        if (que === 'borrar_mi_cuenta') nube.borrada = true
        return di(204)
      }
      if (donde === 'resumen_locales') return di(200, nube.resumen)
      const filtros = [...u.searchParams].filter(([, v]) => v.startsWith('eq.')).map(([k, v]) => [k, v.slice(3)])
      const casan = (f) => filtros.every(([k, v]) => String(f[k]) === v)
      const tabla = nube.tablas[donde]
      if (!tabla) return di(404, { message: `no hay ${donde}` })
      if (metodo === 'GET') {
        const filas = tabla.filter(casan)
        return di(200, q.headers().accept?.includes('pgrst.object') ? filas[0] : filas)
      }
      if (metodo === 'POST') {
        const nueva = cuerpo()
        if (nueva.usuario !== yo.id) return di(403, { message: 'no es tuyo' })
        const clave = donde === 'rutas' ? 'id' : 'local_id'
        const i = tabla.findIndex((f) => f.usuario === nueva.usuario && f[clave] === nueva[clave])
        if (i < 0) tabla.unshift(nueva)
        else if (!q.headers().prefer?.includes('ignore-duplicates')) tabla[i] = { ...tabla[i], ...nueva }
        return di(201)
      }
      if (metodo === 'PATCH') {
        for (const f of tabla.filter(casan)) Object.assign(f, cuerpo())
        return di(204)
      }
      nube.tablas[donde] = tabla.filter((f) => !casan(f))
      return di(204)
    },
  }
  return nube
}
