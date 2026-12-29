// La API de verdad, pero con un Google, un Apple y un buzón de mentira (tests/servidor.mjs) y un reloj que se adelanta.
// Solo lo arrancan las pruebas: nada de esto está en api/worker.ts, que es lo que se publica.
import { api } from '../api/adaptadores/http.ts'
import { identidadOidc } from '../api/adaptadores/oidc.ts'
import { correoResend } from '../api/adaptadores/resend.ts'
import { almacenD1 } from '../api/adaptadores/d1.ts'
import { compone, redDe } from '../api/worker.ts'
import type { Env } from '../api/worker.ts'

let adelanto = 0
const ahora = () => Date.now() + adelanto
let atiende: ReturnType<typeof api> | undefined

export default {
  async fetch(req: Request, env: Env & { FALSO: string }) {
    const url = new URL(req.url)
    if (url.pathname === '/prueba/reloj') adelanto += Number(await req.text()) * 1000
    else if (url.pathname === '/prueba/sql') return Response.json((await env.BD.prepare(await req.text()).all()).results)
    else if (url.pathname === '/prueba/limpia') await almacenD1(env.BD).limpia(ahora())
    else {
      const de = (nombre: string) => identidadOidc({
        nombre, cliente: `cliente-${nombre}`, secreto: async () => 'secreto-de-cliente', emisores: [env.FALSO],
        autoriza: `${env.FALSO}/${nombre}`, canjea: `${env.FALSO}/canjea`,
      })
      atiende ??= api({
        ...compone(env, ahora), identidades: { google: de('google'), apple: de('apple') },
        correo: correoResend('clave-del-correo', 'Radar <hola@ejemplo.es>', `${env.FALSO}/correo`),
      })
      return atiende(req, redDe(req.headers.get('x-ip') ?? '127.0.0.1'))
    }
    return new Response()
  },
}
