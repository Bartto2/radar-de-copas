import type { Aporte, AporteAjeno, Cambio, Proveedor, Ruta } from '../dominio/tipos.ts'
import type { Almacen, Freno, Quien } from '../puertos.ts'

/** Lo que se usa de la base de datos D1 de Cloudflare. */
interface Orden {
  bind(...valores: (string | number | null)[]): Orden
  first<T>(): Promise<T | null>
  all<T>(): Promise<{ results: T[] }>
  run(): Promise<unknown>
}
export interface D1 {
  prepare(sql: string): Orden
  /** Todo o nada. */
  batch<T = unknown>(ordenes: Orden[]): Promise<{ results: T[] }[]>
}

/** Lo que cabe por usuario: de sobra para cualquiera y poco para quien quiera llenar la base de datos. */
const MAX = { favoritos: 500, rutas: 50, aportes: 300 }

interface FilaAporte { local_id: string; precios: string; musica: string; ofrece: string; horario: string | null }
const deFila = ({ local_id, precios, musica, ofrece, horario }: FilaAporte): Aporte =>
  ({ local_id, precios: JSON.parse(precios), musica: JSON.parse(musica), ofrece: JSON.parse(ofrece), horario })

/** Los avisos de que un chivatazo (`a`) no es verdad: los de después de contarlo, aunque luego lo retoque, sin los de los vetados. Ninguno si un admin lo ha dado por bueno. */
const AVISOS = `(SELECT count(*) FROM avisos AS v JOIN usuarios AS w ON w.id = v.usuario
  WHERE v.local_id = a.local_id AND v.creado >= a.creado AND a.revisado = 0 AND w.vetado = 0)`

/** Los valores van siempre aparte, con bind: en el texto de una orden no se mete nada que venga de fuera. */
export function almacenD1(bd: D1): Almacen {
  const di = (sql: string, ...valores: (string | number | null)[]) => bd.prepare(sql).bind(...valores)

  const orden = (usuario: string, c: Cambio, t: number): Orden => {
    switch (c.que) {
      case 'favorito': return c.si
        ? di(`INSERT INTO favoritos (usuario, local_id, creado) SELECT ?1, ?2, ?3
              WHERE (SELECT count(*) FROM favoritos WHERE usuario = ?1) < ?4 ON CONFLICT DO NOTHING`, usuario, c.id, t, MAX.favoritos)
        : di('DELETE FROM favoritos WHERE usuario = ?1 AND local_id = ?2', usuario, c.id)
      case 'ruta': return di(
        `INSERT INTO rutas (usuario, id, nombre, paradas, creado) SELECT ?1, ?2, ?3, ?4, ?5
         WHERE (SELECT count(*) FROM rutas WHERE usuario = ?1 AND id <> ?2) < ?6
         ON CONFLICT (usuario, id) DO UPDATE SET nombre = excluded.nombre, paradas = excluded.paradas`,
        usuario, c.ruta.id, c.ruta.nombre, JSON.stringify(c.ruta.paradas), t, MAX.rutas)
      case 'borra-ruta': return di('DELETE FROM rutas WHERE usuario = ?1 AND id = ?2', usuario, c.id)
      case 'aporte': return di(
        `INSERT INTO aportes (usuario, local_id, precios, musica, ofrece, horario, cambiado, creado) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7
         WHERE (SELECT count(*) FROM aportes WHERE usuario = ?1 AND local_id <> ?2) < ?8
         ON CONFLICT (usuario, local_id) DO UPDATE SET precios = excluded.precios, musica = excluded.musica, ofrece = excluded.ofrece,
           horario = excluded.horario, cambiado = excluded.cambiado, (creado, revisado) = (
             SELECT iif(revisado AND NOT igual, excluded.cambiado, creado), revisado AND igual FROM (SELECT precios = excluded.precios
             AND musica = excluded.musica AND ofrece = excluded.ofrece AND horario IS excluded.horario AS igual))`,
        usuario, c.aporte.local_id, JSON.stringify(c.aporte.precios), JSON.stringify(c.aporte.musica), JSON.stringify(c.aporte.ofrece),
        c.aporte.horario, t, MAX.aportes)
      case 'borra-aporte': return di('DELETE FROM aportes WHERE usuario = ?1 AND local_id = ?2', usuario, c.id)
    }
  }

  return {
    async usuarioDe(proveedor: Proveedor, sujeto, nuevo) {
      const [, , quien] = await bd.batch<{ usuario: string }>([
        di(`INSERT INTO usuarios (id, alias, creado) SELECT ?1, ?2, ?3
            WHERE NOT EXISTS (SELECT 1 FROM identidades WHERE proveedor = ?4 AND sujeto = ?5)`, nuevo.id, nuevo.alias, nuevo.creado, proveedor, sujeto),
        di('INSERT INTO identidades (proveedor, sujeto, usuario) SELECT ?1, ?2, id FROM usuarios WHERE id = ?3', proveedor, sujeto, nuevo.id),
        di('SELECT usuario FROM identidades WHERE proveedor = ?1 AND sujeto = ?2', proveedor, sujeto),
      ])
      return quien.results[0].usuario
    },
    async cambiaAlias(usuario, alias) { await di('UPDATE usuarios SET alias = ?2 WHERE id = ?1', usuario, alias).run() },
    async borraUsuario(usuario) {
      await bd.batch([
        di('DELETE FROM usuarios WHERE id = ?1 AND vetado = 0', usuario),
        // De un vetado se queda solo con qué entra: si no, le bastaría con borrarse y volver
        di("UPDATE usuarios SET alias = 'Ave nocturna' WHERE id = ?1", usuario),
        ...['sesiones', 'favoritos', 'rutas', 'aportes', 'avisos'].map((tabla) => di(`DELETE FROM ${tabla} WHERE usuario = ?1`, usuario)),
      ])
    },

    async abreSesion(huella, usuario, vence) {
      await di('INSERT INTO sesiones (huella, usuario, vence) VALUES (?1, ?2, ?3)', huella, usuario, vence).run()
    },
    sesion: (huella, ahora) => di(
      `SELECT u.id, u.alias, u.rol, s.vence FROM sesiones AS s JOIN usuarios AS u ON u.id = s.usuario
       WHERE s.huella = ?1 AND s.vence > ?2`, huella, ahora).first<Quien & { vence: number }>(),
    async alargaSesion(huella, vence) { await di('UPDATE sesiones SET vence = ?2 WHERE huella = ?1', huella, vence).run() },
    async cierraSesion(huella) { await di('DELETE FROM sesiones WHERE huella = ?1', huella).run() },
    async cierraSesiones(usuario) { await di('DELETE FROM sesiones WHERE usuario = ?1', usuario).run() },

    async guardaCodigo(c) {
      await di('INSERT INTO codigos (huella, sujeto, codigo, vence) VALUES (?1, ?2, ?3, ?4)', c.huella, c.sujeto, c.codigo, c.vence).run()
    },
    gastaIntento: (huella, ahora, maximo) => di(
      `UPDATE codigos SET intentos = intentos + 1 WHERE huella = ?1 AND vence > ?2 AND intentos < ?3 RETURNING sujeto, codigo`,
      huella, ahora, maximo).first<{ sujeto: string; codigo: string }>(),
    async quemaCodigo(huella) {
      return (await di('DELETE FROM codigos WHERE huella = ?1 RETURNING huella', huella).first()) !== null
    },

    async datosDe(usuario) {
      const [favoritos, rutas, aportes] = await bd.batch<never>([
        di('SELECT local_id FROM favoritos WHERE usuario = ?1 ORDER BY creado DESC', usuario),
        di('SELECT id, nombre, paradas FROM rutas WHERE usuario = ?1 ORDER BY creado DESC', usuario),
        di('SELECT local_id, precios, musica, ofrece, horario FROM aportes WHERE usuario = ?1 ORDER BY cambiado DESC', usuario),
      ])
      return {
        favoritos: favoritos.results.map((f: { local_id: string }) => f.local_id),
        rutas: rutas.results.map((r: Omit<Ruta, 'paradas'> & { paradas: string }) => ({ ...r, paradas: JSON.parse(r.paradas) })),
        aportes: aportes.results.map(deFila),
      }
    },
    async aplica(usuario, cambios, ahora) { await bd.batch(cambios.map((c, i) => orden(usuario, c, ahora + i))) },

    async aportesDe(provincia, desde, avisos) {
      const { results } = await di(
        `SELECT a.usuario, a.local_id, a.precios, a.musica, a.ofrece, a.horario FROM aportes AS a JOIN usuarios AS u ON u.id = a.usuario
         WHERE a.local_id > ?1 AND a.local_id < ?2 AND a.cambiado > ?3 AND u.vetado = 0 AND ${AVISOS} < ?4`,
        provincia, `${provincia}g`, desde, avisos).all<FilaAporte & { usuario: string }>() // detrás de la «f», que es la última cifra que puede llevar
      return results.map((f) => ({ ...deFila(f), usuario: f.usuario }))
    },
    async avisa(usuario, local, ahora) {
      await di(
        `INSERT INTO avisos (usuario, local_id, creado) SELECT ?1, ?2, ?3
         WHERE EXISTS (SELECT 1 FROM aportes AS a JOIN usuarios AS u ON u.id = a.usuario WHERE a.local_id = ?2 AND a.revisado = 0 AND u.vetado = 0)
         ON CONFLICT (usuario, local_id) DO UPDATE SET creado = excluded.creado`, usuario, local, ahora).run()
    },
    async ultimosAportes(cuantos) {
      const { results } = await di(
        // shortcut: los recorre todos para poner delante los avisados, guarda la cuenta cuando pasen de unos 50.000
        // Los de un sitio avisado salen juntos: «dar por bueno» vale para todos los de ese sitio y hay que verlos
        `SELECT local_id, precios, musica, ofrece, horario, cambiado, usuario, alias, avisos FROM (
           SELECT *, max(avisos) OVER (PARTITION BY local_id) AS peor FROM (
             SELECT a.*, u.alias, ${AVISOS} AS avisos FROM aportes AS a JOIN usuarios AS u ON u.id = a.usuario WHERE u.vetado = 0))
         ORDER BY peor DESC, iif(peor, local_id, ''), avisos DESC, cambiado DESC LIMIT ?1`, cuantos)
        .all<FilaAporte & Pick<AporteAjeno, 'usuario' | 'alias' | 'cambiado' | 'avisos'>>()
      return results.map((f) => ({ ...deFila(f), usuario: f.usuario, alias: f.alias, cambiado: f.cambiado, avisos: f.avisos }))
    },
    async retiraAporte(usuario, local) { await di('DELETE FROM aportes WHERE usuario = ?1 AND local_id = ?2', usuario, local).run() },
    async daPorBueno(local) {
      await bd.batch([di('UPDATE aportes SET revisado = 1 WHERE local_id = ?1', local), di('DELETE FROM avisos WHERE local_id = ?1', local)])
    },
    async veta(usuario) { await di("UPDATE usuarios SET vetado = 1 WHERE id = ?1 AND rol = 'usuario'", usuario).run() },

    async limpia(ahora) {
      await bd.batch(['sesiones', 'codigos', 'frenos'].map((tabla) => di(`DELETE FROM ${tabla} WHERE vence < ?1`, ahora)))
    },
  }
}

/** Cuenta en la base de datos. A quien ya se ha pasado no se le apunta nada: insistir no gasta escrituras. */
export const cuentaD1 = (bd: D1, ahora: () => number): Freno['pasa'] => async (clave, maximo, segundos, suma = 1) =>
  (await bd.prepare(
    `INSERT INTO frenos (clave, veces, vence) VALUES (?1, ?2, ?3)
     ON CONFLICT (clave) DO UPDATE SET veces = iif(vence <= ?4, 0, veces) + excluded.veces, vence = iif(vence <= ?4, excluded.vence, vence)
       WHERE vence <= ?4 OR veces + excluded.veces <= ?5
     RETURNING veces`,
  ).bind(clave, suma, ahora() + segundos * 1000, ahora(), maximo).first()) !== null
