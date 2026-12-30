import type { Aporte, AporteAjeno, Cambio, MisDatos, Proveedor, Rol } from './dominio/tipos.ts'

// Lo que los casos de uso necesitan de fuera. Cómo se hace, en adaptadores/.

export interface Quien {
  id: string
  alias: string
  rol: Rol
}

export interface Almacen {
  /** El usuario de esa identidad. Si es la primera vez que entra, lo crea con lo de `nuevo`. */
  usuarioDe(proveedor: Proveedor, sujeto: string, nuevo: { id: string; alias: string; creado: number }): Promise<string>
  cambiaAlias(usuario: string, alias: string): Promise<void>
  /** Con todo lo suyo. */
  borraUsuario(usuario: string): Promise<void>

  abreSesion(huella: string, usuario: string, vence: number): Promise<void>
  sesion(huella: string, ahora: number): Promise<(Quien & { vence: number }) | null>
  alargaSesion(huella: string, vence: number): Promise<void>
  cierraSesion(huella: string): Promise<void>
  cierraSesiones(usuario: string): Promise<void>

  guardaCodigo(c: { huella: string; sujeto: string; codigo: string; vence: number }): Promise<void>
  /** Gasta uno de los intentos, y solo si quedaba alguno dice qué código es. */
  gastaIntento(huella: string, ahora: number, maximo: number): Promise<{ sujeto: string; codigo: string } | null>
  /** Verdadero solo para el primero que lo quema. */
  quemaCodigo(huella: string): Promise<boolean>

  datosDe(usuario: string): Promise<MisDatos>
  aplica(usuario: string, cambios: Cambio[], ahora: number): Promise<void>

  /** Sin los de los vetados ni los que tengan `avisos` avisos o más de que no son verdad. */
  aportesDe(provincia: string, desde: number, avisos: number): Promise<(Aporte & { usuario: string })[]>
  /** Uno por persona y local, y solo si la gente ha contado algo desde el suyo anterior. */
  avisa(usuario: string, local: string, ahora: number): Promise<void>
  ultimosAportes(cuantos: number): Promise<AporteAjeno[]>
  retiraAporte(usuario: string, local: string): Promise<void>
  /** Lo que hay dicho de ese local queda revisado tal como está: ya no se puede avisar contra ello. */
  daPorBueno(local: string): Promise<void>
  /** Lo suyo deja de contar, también lo que diga después. A un admin no se le veta. */
  veta(usuario: string): Promise<void>

  /** Quita lo caducado. */
  limpia(ahora: number): Promise<void>
}

export interface Freno {
  /** El tope de peticiones de cada red, para cualquier ruta. */
  general(red: string): Promise<boolean>
  /** Apunta `suma` veces más si con ellas no se pasa del máximo en ese tiempo. Si se pasa, no apunta nada y dice que no. */
  pasa(clave: string, maximo: number, segundos: number, suma?: number): Promise<boolean>
}

export interface Correo {
  manda(a: string, asunto: string, texto: string): Promise<void>
}

/** Google o Apple. `secreto` lo sabe solo el navegador que empezó a entrar. */
export interface Identidad {
  ida(secreto: string, vuelta: string): Promise<string>
  /** Quién es, o NoPasa. */
  vuelta(respuesta: URLSearchParams, secreto: string, vuelta: string): Promise<string>
}

export interface Puertos {
  almacen: Almacen
  freno: Freno
  /** Los que no estén configurados no se ofrecen. */
  correo?: Correo
  identidades: Partial<Record<Exclude<Proveedor, 'correo'>, Identidad>>
  /** Huella con el secreto del servidor, para lo que se podría adivinar probando: correos, códigos y direcciones IP. */
  firma(texto: string): Promise<string>
  ahora(): number
}
