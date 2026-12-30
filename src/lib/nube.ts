import type { AporteAjeno, Cambio, Resumen, Sesion } from '../../api/dominio/tipos.ts'
import { unaVez } from './datos'

// Todo lo que se le pide a la API (carpeta api/). El token de la sesión va en una cookie que desde aquí no se puede leer.

/** La API ha contestado que no. */
export class Fallo extends Error {
  estado: number
  constructor(estado: number) {
    super(`La API ha contestado ${estado}`)
    this.estado = estado
  }
}

async function llama<T = void>(metodo: string, camino: string, cuerpo?: object): Promise<T> {
  const r = await fetch(`/api/${camino}`, {
    method: metodo, ...(cuerpo && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(cuerpo) }),
  })
  if (!r.ok) throw new Fallo(r.status)
  return (r.status === 204 ? undefined : await r.json()) as T
}
const salvo = <T,>(estado: number, valor: T) => (e: unknown): T => {
  if (e instanceof Fallo && e.estado === estado) return valor
  throw e
}

// ---- Cuenta. Si la app está en un sitio sin API, no hay cuentas y ya está
export const bajaSesion = () => llama<Sesion>('GET', 'sesion').catch(salvo<Sesion>(404, { accesos: [], yo: null }))
export const pideCodigo = (correo: string) => llama('POST', 'entrar/correo', { correo })
export const entraConCodigo = (codigo: string) => llama('POST', 'entrar/codigo', { codigo })
export const sal = (todos: boolean) => llama('POST', 'salir', { todos }).catch(salvo(401, undefined))
export const cambiaAlias = (alias: string) => llama('PATCH', 'yo', { alias })
export const borraCuenta = () => llama('DELETE', 'yo')
export const sube = (cuenta: string, cambios: Cambio[]) => llama('POST', 'cambios', { cuenta, cambios })

// ---- Lo que cuenta la gente, por provincias
export const bajaGente = unaVez(async (provincia) =>
  new Map((await llama<Resumen[]>('GET', `gente/${provincia}`).catch(salvo<Resumen[]>(404, []))).map((r) => [r.local_id, r])))

export const avisaDe = (local_id: string) => llama('POST', 'avisar', { local_id })

// ---- Moderar. Solo contesta a un admin: lo decide la API, no la app
export const bajaAportes = () => llama<AporteAjeno[]>('GET', 'moderar')
export const retiraAporte = (usuario: string, local_id: string) => llama('POST', 'moderar/retirar', { usuario, local_id })
export const daPorBueno = (local_id: string) => llama('POST', 'moderar/bueno', { local_id })
export const veta = (usuario: string) => llama('POST', 'moderar/vetar', { usuario })
