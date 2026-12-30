import { avisa, borraCuenta, cambia, cambiaAlias, daPorBueno, gente, retiraAporte, ultimosAportes, veta, yo } from '../casos/datos.ts'
import { accesos, entraConCodigo, ESPERA, pideCodigo, quienEs, sal, salDeTodos, SESION, vaA, vuelveDe } from '../casos/entrar.ts'
import { Frena, NoPasa, NoVale } from '../dominio/errores.ts'
import { permite } from '../dominio/permisos.ts'
import { leeAlias, leeCambios, leeCodigo, leeCorreo, leeLocal, leeToken, leeUuid, objeto } from '../dominio/reglas.ts'
import type { Sesion } from '../dominio/tipos.ts'
import type { Puertos, Quien } from '../puertos.ts'

const MAX_CUERPO = 64 * 1024
const HORA = 3600
const DIA = 24 * HORA

// Con el prefijo __Host- el navegador solo las acepta cifradas y de este mismo dominio, no de otro ni de un subdominio
const DE_SESION = '__Host-sesion'
const DE_CODIGO = '__Host-codigo'
const DE_FUERA = '__Host-fuera'

const FIJAS = {
  'cache-control': 'no-store',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
  'cross-origin-resource-policy': 'same-origin',
  'referrer-policy': 'no-referrer',
  'strict-transport-security': 'max-age=31536000',
  'x-content-type-options': 'nosniff',
}

/** Lo único que se cuenta de un error: nada de lo que ha pasado por dentro. */
const DICE: Record<number, string> = {
  400: 'Eso no vale.', 401: 'Entra primero.', 403: 'Por aquí no pasas.', 404: 'Aquí no hay nada.', 405: 'Así no.', 409: 'Esa ya no es tu cuenta.',
  413: 'Es demasiado grande.', 415: 'Solo se admite JSON.', 429: 'Con calma. Prueba dentro de un rato.', 500: 'Se ha caído una bandeja. Prueba otra vez.',
}
class Corta extends Error {
  estado: number
  constructor(estado: number) {
    super()
    this.estado = estado
  }
}

interface Llamada {
  p: Puertos
  url: URL
  /** Lo que trae dentro, sin comprobar. */
  cuerpo: unknown
  quien: () => Promise<Quien | null>
  galleta: (nombre: string) => string | undefined
  pon: (nombre: string, valor: string, segundos: number, sitio?: 'Strict' | 'Lax') => void
}

type Metodo = 'GET' | 'POST' | 'PATCH' | 'DELETE'
export type Ruta = {
  /** Cuántas veces por hora puede usarla una misma red, además del tope general. */
  porHora?: number
  /** Cuántas veces al día puede usarla un mismo usuario. */
  alDia?: number
  /** Segundos que vale la misma respuesta para todo el mundo. */
  dura?: number
} & (
  | { acceso: 'publico'; hace: (x: Llamada) => Promise<unknown> }
  | { acceso: 'usuario' | 'admin'; hace: (x: Llamada, quien: Quien) => Promise<unknown> }
)

const ve = (location: string) => new Response(null, { status: 303, headers: { location } })

/** Ir a Google o Apple y volver. */
const deFuera = (quien: 'google' | 'apple'): [string, Partial<Record<Metodo, Ruta>>][] => {
  const vuelta = `/api/entrar/${quien}/vuelta`
  return [
    [`/api/entrar/${quien}`, { GET: {
      acceso: 'publico',
      async hace({ p, url, pon }) {
        const { secreto, destino } = await vaA(p, quien, url.origin + vuelta)
        pon(DE_FUERA, secreto, ESPERA, 'Lax') // viene de otro sitio: con Strict no la traería a la vuelta
        return ve(destino)
      },
    } }],
    [vuelta, { GET: {
      acceso: 'publico', porHora: 200,
      async hace({ p, url, pon, galleta }) {
        pon(DE_FUERA, '', 0, 'Lax')
        try {
          pon(DE_SESION, await vuelveDe(p, quien, url.searchParams, leeToken(galleta(DE_FUERA)), url.origin + vuelta), SESION)
          return ve('/#/yo')
        } catch (e) {
          if (!(e instanceof NoPasa || e instanceof NoVale)) console.error(vuelta, e)
          return ve('/#/yo/no')
        }
      },
    } }],
  ]
}

/**
 * Todo lo que se puede pedir, con quién puede pedirlo. Se busca la dirección exacta: lo que no está aquí no existe, y ninguna
 * lleva el usuario dentro, así que cambiando la dirección no se llega a lo de otro.
 */
export const RUTAS = new Map<string, Partial<Record<Metodo, Ruta>>>([
  ...Array.from({ length: 52 }, (_, i): [string, Partial<Record<Metodo, Ruta>>] => {
    const provincia = String(i + 1).padStart(2, '0')
    return [`/api/gente/${provincia}`, { GET: { acceso: 'publico', dura: 300, hace: ({ p }) => gente(p, provincia) } }]
  }),

  ['/api/sesion', { GET: {
    acceso: 'publico',
    async hace({ p, quien }): Promise<Sesion> {
      const q = await quien()
      if (q && !(await p.freno.pasa(`sesion:${q.id}`, 300, DIA))) throw new Frena(DIA)
      return { accesos: accesos(p), yo: q && await yo(p, q) }
    },
  } }],
  ...deFuera('google'),
  ...deFuera('apple'),
  ['/api/entrar/correo', { POST: {
    acceso: 'publico', porHora: 60,
    async hace({ p, cuerpo, pon }) { pon(DE_CODIGO, await pideCodigo(p, leeCorreo(objeto(cuerpo, 'correo').correo)), ESPERA) },
  } }],
  ['/api/entrar/codigo', { POST: {
    acceso: 'publico', porHora: 200,
    async hace({ p, cuerpo, pon, galleta }) {
      const codigo = leeCodigo(objeto(cuerpo, 'codigo').codigo)
      pon(DE_SESION, await entraConCodigo(p, leeToken(galleta(DE_CODIGO)), codigo), SESION)
      pon(DE_CODIGO, '', 0)
    },
  } }],

  ['/api/salir', { POST: {
    acceso: 'usuario',
    async hace({ p, cuerpo, pon, galleta }, quien) {
      const { todos } = objeto(cuerpo, 'todos')
      if (typeof todos !== 'boolean') throw new NoVale()
      await (todos ? salDeTodos(p, quien) : sal(p, galleta(DE_SESION)!))
      pon(DE_SESION, '', 0)
    },
  } }],
  ['/api/cambios', { POST: {
    acceso: 'usuario',
    async hace({ p, cuerpo }, quien) {
      const o = objeto(cuerpo, 'cuenta', 'cambios')
      const cambios = leeCambios(o.cambios)
      if (leeUuid(o.cuenta) !== quien.id) throw new Corta(409) // ha entrado con otra cuenta en otra pestaña
      if (!(await p.freno.pasa(`cambios:${quien.id}`, 500, DIA, cambios.length))) throw new Frena(DIA)
      await cambia(p, quien, cambios)
    },
  } }],
  ['/api/yo', {
    PATCH: { acceso: 'usuario', alDia: 30, hace: ({ p, cuerpo }, quien) => cambiaAlias(p, quien, leeAlias(objeto(cuerpo, 'alias').alias)) },
    DELETE: {
      acceso: 'usuario',
      async hace({ p, pon }, quien) {
        await borraCuenta(p, quien)
        pon(DE_SESION, '', 0)
      },
    },
  }],

  ['/api/avisar', { POST: { acceso: 'usuario', alDia: 20, hace: ({ p, cuerpo }, quien) => avisa(p, quien, leeLocal(objeto(cuerpo, 'local_id').local_id)) } }],

  ['/api/moderar', { GET: { acceso: 'admin', hace: ({ p }) => ultimosAportes(p) } }],
  ['/api/moderar/retirar', { POST: {
    acceso: 'admin',
    hace({ p, cuerpo }) {
      const { usuario, local_id } = objeto(cuerpo, 'usuario', 'local_id')
      return retiraAporte(p, leeUuid(usuario), leeLocal(local_id))
    },
  } }],
  ['/api/moderar/bueno', { POST: { acceso: 'admin', hace: ({ p, cuerpo }) => daPorBueno(p, leeLocal(objeto(cuerpo, 'local_id').local_id)) } }],
  ['/api/moderar/vetar', { POST: { acceso: 'admin', hace: ({ p, cuerpo }) => veta(p, leeUuid(objeto(cuerpo, 'usuario').usuario)) } }],
])

async function lee(req: Request): Promise<unknown> {
  if (!/^application\/json *(;|$)/i.test(req.headers.get('content-type') ?? '')) throw new Corta(415)
  const trozos: Uint8Array<ArrayBuffer>[] = []
  let n = 0
  // Se cuenta según llega: la longitud que dice la cabecera puede ser mentira
  for await (const t of req.body ?? []) {
    if ((n += t.length) > MAX_CUERPO) throw new Corta(413)
    trozos.push(t)
  }
  try {
    return JSON.parse(await new Blob(trozos).text())
  } catch {
    throw new NoVale()
  }
}

/** La puerta de la API. `red` es la dirección de la que viene la petición. */
export function api(p: Puertos) {
  const guardado = new Map<string, { texto: string; vence: number }>()

  return async (req: Request, red: string): Promise<Response> => {
    const url = new URL(req.url)
    const cabeceras = new Headers(FIJAS)
    const responde = (estado: number, texto: string | null) => {
      if (texto !== null) cabeceras.set('content-type', 'application/json; charset=utf-8')
      return new Response(texto, { status: estado, headers: cabeceras })
    }
    try {
      if (!(await p.freno.general(red))) throw new Frena(60)
      const aqui = RUTAS.get(url.pathname)
      if (!aqui) throw new Corta(404)
      const ruta = Object.hasOwn(aqui, req.method) ? aqui[req.method as Metodo]! : null
      if (!ruta) {
        cabeceras.set('allow', Object.keys(aqui).join(', '))
        throw new Corta(405)
      }
      if (ruta.dura) {
        const ya = guardado.get(url.pathname)
        if (ya && ya.vence > p.ahora()) {
          cabeceras.set('cache-control', `public, max-age=${ruta.dura}`)
          return responde(200, ya.texto)
        }
      }
      // Lo que cambia algo solo se acepta desde la propia app: otra web no puede hacerlo por el usuario
      if (req.method !== 'GET' && req.headers.get('origin') !== url.origin) throw new Corta(403)

      const galletas = new Map((req.headers.get('cookie') ?? '').split(/; */).map((g) => {
        const i = g.indexOf('=')
        return [g.slice(0, i), g.slice(i + 1)]
      }))
      const x: Llamada = {
        p, url, cuerpo: undefined,
        galleta: (nombre) => galletas.get(nombre),
        // HttpOnly: ni el código de la página puede leerlas
        pon: (nombre, valor, segundos, sitio = 'Strict') =>
          cabeceras.append('set-cookie', `${nombre}=${valor}; Path=/; Max-Age=${segundos}; HttpOnly; Secure; SameSite=${sitio}`),
        async quien() {
          const t = galletas.get(DE_SESION)
          if (!t) return null
          const s = /^[\w-]{43}$/.test(t) ? await quienEs(p, t) : null
          if (!s) x.pon(DE_SESION, '', 0)
          else if (s.alargada) x.pon(DE_SESION, t, SESION)
          return s?.quien ?? null
        },
      }

      let r: unknown
      if (ruta.porHora && !(await p.freno.pasa(`${url.pathname}:${await p.firma(`red:${red}`)}`, ruta.porHora, HORA))) throw new Frena(HORA)
      if (ruta.acceso === 'publico') {
        if (req.method !== 'GET') x.cuerpo = await lee(req)
        r = await ruta.hace(x)
      } else {
        const quien = await x.quien()
        if (!quien) throw new Corta(401)
        if (!permite(ruta.acceso, quien.rol)) throw new Corta(403)
        if (ruta.alDia && !(await p.freno.pasa(`${req.method} ${url.pathname}:${quien.id}`, ruta.alDia, DIA))) throw new Frena(DIA)
        if (req.method !== 'GET' && req.method !== 'DELETE') x.cuerpo = await lee(req)
        r = await ruta.hace(x, quien)
      }

      if (r instanceof Response) {
        for (const [k, v] of r.headers) cabeceras.set(k, v)
        return new Response(null, { status: r.status, headers: cabeceras })
      }
      if (r === undefined) return responde(204, null)
      const texto = JSON.stringify(r)
      if (ruta.dura) {
        guardado.set(url.pathname, { texto, vence: p.ahora() + ruta.dura * 1000 })
        cabeceras.set('cache-control', `public, max-age=${ruta.dura}`)
      }
      return responde(200, texto)
    } catch (e) {
      const estado = e instanceof Corta ? e.estado : e instanceof NoVale ? 400 : e instanceof NoPasa ? 403 : e instanceof Frena ? 429 : 500
      if (e instanceof Frena) cabeceras.set('retry-after', String(e.segundos))
      if (estado === 500) console.error(req.method, url.pathname, e)
      return responde(estado, JSON.stringify({ error: DICE[estado] }))
    }
  }
}
