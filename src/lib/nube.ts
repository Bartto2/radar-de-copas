import type { Session, SupabaseClient } from '@supabase/supabase-js'
import type { Cambio, MisDatos } from './misdatos'
import type { Aporte, Resumen, Ruta } from './tipos'

const url = import.meta.env.VITE_SUPABASE_URL
const clave = import.meta.env.VITE_SUPABASE_KEY

/** Sin estas dos variables la app funciona igual, pero todo se queda en el móvil. */
export const hayNube = Boolean(url && clave)

export type Acceso = 'google' | 'apple' | 'email'
export const ACCESOS = (import.meta.env.VITE_ACCESOS || 'google,email').split(',').map((a: string) => a.trim()) as Acceso[]

export interface Perfil {
  id: string
  alias: string
  rol: 'usuario' | 'admin'
}

let cliente: Promise<SupabaseClient> | undefined
const nube = () =>
  (cliente ??= import('@supabase/supabase-js').then(({ createClient }) => createClient(url!, clave!, { auth: { flowType: 'pkce' } })))

export class Fallo extends Error {
  estado: number
  constructor(mensaje: string, estado: number) {
    super(mensaje)
    this.estado = estado
  }
  /** El servidor lo ha entendido y no lo quiere: repetirlo no sirve de nada. */
  get rechazado() {
    return this.estado >= 400 && this.estado < 500 && ![401, 408, 429].includes(this.estado)
  }
}

/** PostgREST devuelve el error en vez de lanzarlo. */
async function vale<T>(consulta: PromiseLike<{ data: T | null; error: { message: string } | null; status: number }>): Promise<T> {
  const { data, error, status } = await consulta
  if (error) throw new Fallo(error.message, status)
  return data as T
}

// ---- Cuenta

export async function alCambiarSesion(avisa: (s: Session | null) => void): Promise<() => void> {
  const { data } = (await nube()).auth.onAuthStateChange((_, sesion) => avisa(sesion))
  return () => data.subscription.unsubscribe()
}

/** Vuelve a la misma pantalla en la que estaba. */
const vuelta = () => location.href.split(/[?#]/)[0]

export async function entraCon(proveedor: 'google' | 'apple') {
  const { error } = await (await nube()).auth.signInWithOAuth({ provider: proveedor, options: { redirectTo: vuelta() } })
  if (error) throw error
}

export async function entraConCorreo(email: string) {
  const { error } = await (await nube()).auth.signInWithOtp({ email, options: { emailRedirectTo: vuelta() } })
  if (error) throw error
}

export const sal = async () => { await (await nube()).auth.signOut({ scope: 'local' }) }

export async function borraCuenta() {
  await vale((await nube()).rpc('borrar_mi_cuenta'))
  await sal()
}

export const bajaPerfil = async (id: string) =>
  vale<Perfil>((await nube()).from('perfiles').select('id, alias, rol').eq('id', id).single())

export const cambiaAlias = async (id: string, alias: string) => {
  await vale((await nube()).from('perfiles').update({ alias }).eq('id', id))
}

// ---- Datos de uno

export async function bajaMisDatos(usuario: string): Promise<MisDatos> {
  const db = await nube()
  const [favoritos, rutas, aportes] = await Promise.all([
    vale<{ local_id: string }[]>(db.from('favoritos').select('local_id').eq('usuario', usuario).order('creado', { ascending: false })),
    vale<Ruta[]>(db.from('rutas').select('id, nombre, paradas').eq('usuario', usuario).order('creado', { ascending: false })),
    vale<Aporte[]>(db.from('aportes').select('local_id, precios, musica, ofrece, horario').eq('usuario', usuario).order('cambiado', { ascending: false })),
  ])
  return { favoritos: favoritos.map((f) => f.local_id), rutas, aportes }
}

export async function sube(c: Cambio, usuario: string): Promise<void> {
  const db = await nube()
  switch (c.que) {
    case 'favorito':
      if (c.si) await vale(db.from('favoritos').upsert({ usuario, local_id: c.id }, { ignoreDuplicates: true }))
      else await vale(db.from('favoritos').delete().match({ usuario, local_id: c.id }))
      break
    case 'ruta':
      await vale(db.from('rutas').upsert({ usuario, ...c.ruta }))
      break
    case 'borra-ruta':
      await vale(db.from('rutas').delete().match({ usuario, id: c.id }))
      break
    case 'aporte':
      await vale(db.from('aportes').upsert({ usuario, ...c.aporte }))
      break
    case 'borra-aporte':
      await vale(db.from('aportes').delete().match({ usuario, local_id: c.id }))
  }
}

// ---- Lo que cuenta la gente

const PAGINA = 1000

export async function bajaGente(): Promise<Map<string, Resumen>> {
  const db = await nube()
  const todo = new Map<string, Resumen>()
  for (let desde = 0; ; desde += PAGINA) {
    const filas = await vale<Resumen[]>(db.from('resumen_locales').select('*').order('local_id').range(desde, desde + PAGINA - 1))
    for (const f of filas) todo.set(f.local_id, f)
    if (filas.length < PAGINA) return todo
  }
}

export interface AporteAjeno extends Aporte {
  usuario: string
  cambiado: string
  perfiles: { alias: string } | null
}

/** Solo devuelve algo a un admin: lo impide la base de datos, no la app. */
export const bajaAportes = async () =>
  vale<AporteAjeno[]>(
    (await nube()).from('aportes').select('usuario, local_id, precios, musica, ofrece, horario, cambiado, perfiles(alias)')
      .order('cambiado', { ascending: false }).limit(60) as never,
  )

export const borraAporte = async (usuario: string, local_id: string) => {
  await vale((await nube()).from('aportes').delete().match({ usuario, local_id }))
}
