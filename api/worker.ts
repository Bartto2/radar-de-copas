import { correoResend } from './adaptadores/resend.ts'
import { almacenD1, cuentaD1 } from './adaptadores/d1.ts'
import type { D1 } from './adaptadores/d1.ts'
import { api } from './adaptadores/http.ts'
import { apple, google, identidadOidc } from './adaptadores/oidc.ts'
import { base64url } from './casos/azar.ts'
import type { Puertos } from './puertos.ts'

// Donde se junta todo: la API en un Worker de Cloudflare con su base de datos D1.

/** Lo que pone Cloudflare. Los secretos se guardan allí, nunca en el repositorio; sin ellos la app funciona sin cuentas. */
export interface Env {
  BD: D1
  FRENO: { limit(o: { key: string }): Promise<{ success: boolean }> }
  SECRETO?: string
  GOOGLE_CLIENTE?: string
  GOOGLE_SECRETO?: string
  APPLE_CLIENTE?: string
  APPLE_EQUIPO?: string
  APPLE_ID_CLAVE?: string
  APPLE_CLAVE?: string
  RESEND_CLAVE?: string
  CORREO_DE?: string
}

const hmac = (secreto: string) => async (texto: string) => {
  const de = (t: string) => new TextEncoder().encode(t)
  const clave = await crypto.subtle.importKey('raw', de(secreto), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return base64url(await crypto.subtle.sign('HMAC', clave, de(texto)))
}

export function compone(env: Env, ahora = Date.now): Puertos {
  const { SECRETO, GOOGLE_CLIENTE, GOOGLE_SECRETO, APPLE_CLIENTE, APPLE_EQUIPO, APPLE_ID_CLAVE, APPLE_CLAVE, RESEND_CLAVE, CORREO_DE } = env
  return {
    ahora,
    almacen: almacenD1(env.BD),
    freno: { general: async (red) => (await env.FRENO.limit({ key: red })).success, pasa: cuentaD1(env.BD, ahora) },
    firma: hmac(SECRETO || crypto.randomUUID()),
    correo: SECRETO && RESEND_CLAVE && CORREO_DE ? correoResend(RESEND_CLAVE, CORREO_DE) : undefined,
    identidades: {
      google: GOOGLE_CLIENTE && GOOGLE_SECRETO ? identidadOidc(google(GOOGLE_CLIENTE, GOOGLE_SECRETO)) : undefined,
      apple: APPLE_CLIENTE && APPLE_EQUIPO && APPLE_ID_CLAVE && APPLE_CLAVE
        ? identidadOidc(apple(APPLE_CLIENTE, APPLE_EQUIPO, APPLE_ID_CLAVE, APPLE_CLAVE)) : undefined,
    },
  }
}

/** La red de quien llama. Con IPv6 en cada casa hay millones de direcciones, así que cuentan como una. */
export function redDe(ip: string): string {
  if (!ip.includes(':')) return ip
  const [delante, detras] = ip.split('::').map((x) => x.split(':').filter(Boolean))
  return (detras ? [...delante, ...Array(8 - delante.length - detras.length).fill('0'), ...detras] : delante).slice(0, 4).join(':')
}

let atiende: ReturnType<typeof api> | undefined

export default {
  fetch(req: Request, env: Env) {
    atiende ??= api(compone(env))
    return atiende(req, redDe(req.headers.get('cf-connecting-ip') ?? '')) // la pone Cloudflare: quien llama no puede falsearla
  },
  scheduled: (_: unknown, env: Env) => almacenD1(env.BD).limpia(Date.now()),
}
