import { NoPasa } from '../dominio/errores.ts'
import { base64url, huella } from '../casos/azar.ts'
import type { Identidad } from '../puertos.ts'

export interface Oidc {
  nombre: string
  autoriza: string
  canjea: string
  emisores: string[]
  cliente: string
  secreto: () => Promise<string>
  /** Para que deje elegir cuenta aunque ya haya una abierta. */
  prompt?: string
}

const bytes = (t: string) => new TextEncoder().encode(t)
const lee = (b64: string) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b64.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))))

/**
 * Entrar con otra cuenta, por OpenID Connect con PKCE. Del único secreto que guarda el navegador salen el `state` (que la
 * respuesta sea de quien empezó), el `nonce` (que no sea una repetida) y el verificador (que nadie más canjee el código).
 * No se pide ni el nombre ni el correo.
 */
export function identidadOidc(c: Oidc): Identidad {
  const de = (que: string, secreto: string) => huella(`${c.nombre}:${que}:${secreto}`)
  return {
    async ida(secreto, vuelta) {
      const q = new URLSearchParams({
        response_type: 'code', client_id: c.cliente, redirect_uri: vuelta, scope: 'openid', state: await de('state', secreto), nonce: await de('nonce', secreto),
        code_challenge: await huella(secreto), code_challenge_method: 'S256', ...(c.prompt && { prompt: c.prompt }),
      })
      return `${c.autoriza}?${q}`
    },
    async vuelta(q, secreto, vuelta) {
      const codigo = q.get('code')
      if (!codigo || q.get('state') !== await de('state', secreto)) throw new NoPasa()
      const r = await fetch(c.canjea, {
        method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(8000),
        body: new URLSearchParams({
          grant_type: 'authorization_code', code: codigo, redirect_uri: vuelta, client_id: c.cliente, client_secret: await c.secreto(), code_verifier: secreto,
        }),
      })
      if (!r.ok) throw new NoPasa()
      const { id_token } = await r.json() as { id_token?: unknown }
      // Llega por TLS directo del proveedor, así que no hace falta mirar la firma (OpenID Connect Core, 3.1.3.7, punto 6)
      const d = lee(String(id_token).split('.')[1] ?? '')
      if (!c.emisores.includes(d.iss) || d.aud !== c.cliente || !(d.exp * 1000 > Date.now()) || d.nonce !== await de('nonce', secreto)
        || typeof d.sub !== 'string' || !d.sub) throw new NoPasa()
      return d.sub
    },
  }
}

export const google = (cliente: string, secreto: string): Oidc => ({
  nombre: 'google', cliente, secreto: async () => secreto, prompt: 'select_account',
  autoriza: 'https://accounts.google.com/o/oauth2/v2/auth', canjea: 'https://oauth2.googleapis.com/token',
  emisores: ['https://accounts.google.com', 'accounts.google.com'],
})

/** Apple no da un secreto: hay que firmar uno con su clave cada vez. */
export const apple = (cliente: string, equipo: string, idClave: string, pem: string): Oidc => ({
  nombre: 'apple', cliente, autoriza: 'https://appleid.apple.com/auth/authorize', canjea: 'https://appleid.apple.com/auth/token',
  emisores: ['https://appleid.apple.com'],
  async secreto() {
    const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----|\\n|\s/g, '')), (c) => c.charCodeAt(0))
    const clave = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
    const ahora = Math.floor(Date.now() / 1000)
    const que = [{ alg: 'ES256', kid: idClave }, { iss: equipo, iat: ahora, exp: ahora + 300, aud: 'https://appleid.apple.com', sub: cliente }]
      .map((x) => base64url(bytes(JSON.stringify(x)))).join('.')
    return `${que}.${base64url(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, clave, bytes(que)))}`
  },
})
