import { useEffect, useState } from 'react'
import { CONCEPTO, rango, RANGOS } from '../lib/frases'
import { euros } from '../lib/precio'
import { ACCESOS, bajaAportes, borraAporte, borraCuenta, cambiaAlias, entraCon, entraConCorreo, hayNube } from '../lib/nube'
import type { Acceso, AporteAjeno } from '../lib/nube'
import type { Cambios, Espana } from '../lib/datos'
import { CONCEPTOS } from '../lib/tipos'
import type { Aporte, Local } from '../lib/tipos'
import type { Usuario } from '../lib/usuario'
import { Icono } from './Iconos'

export function Yo({ u, nombre, abre, avisa, espana, cambios }: {
  u: Usuario
  nombre: (id: string) => Local | undefined
  abre: (id: string) => void
  avisa: (t: string) => void
  espana: Espana | null
  cambios: Cambios
}) {
  const { aportes, favoritos, rutas } = u.datos
  const n = aportes.length
  const [nuevos, cerrados] = [Object.keys(cambios.nuevos).length, Object.values(cambios.cerrados).filter(([, , f]) => Date.now() - +new Date(f) < 45 * 864e5).length]
  const siguiente = RANGOS.find(([desde]) => desde > n)
  return (
    <div className="yo">
      <section className="carnet">
        <p className="neon">{rango(n)}</p>
        <p>{siguiente ? `Te ${siguiente[0] - n === 1 ? 'falta 1 chivatazo' : `faltan ${siguiente[0] - n} chivatazos`} para ser «${siguiente[1]}».` : 'No hay rango más alto. Pide agua.'}</p>
        <dl>
          <div><dt>Chivatazos</dt><dd>{n}</dd></div>
          <div><dt>Pecados</dt><dd>{favoritos.length}</dd></div>
          <div><dt>Rutas</dt><dd>{rutas.length}</dd></div>
        </dl>
      </section>

      <Cuenta u={u} avisa={avisa} />

      {n > 0 && (
        <>
          <h3>Tus chivatazos</h3>
          <ul className="elige-ruta">
            {aportes.map((a) => (
              <li key={a.local_id}>
                <button onClick={() => abre(a.local_id)}><span><b>{nombre(a.local_id)?.nombre ?? cambios.cerrados[a.local_id]?.[0] ?? 'Garito desaparecido'}</b><small>{dicho(a)}</small></span></button>
              </li>
            ))}
          </ul>
        </>
      )}

      {u.perfil?.rol === 'admin' && <Moderar nombre={nombre} abre={abre} avisa={avisa} />}

      <h3>De dónde sale todo esto</h3>
      <div className="letra">
        {cambios.fecha && <p>
          <b>Al día el {new Date(cambios.fecha).toLocaleDateString('es-ES')}.</b>
          {(nuevos > 0 || cerrados > 0) && ` En el último mes y medio: ${nuevos.toLocaleString('es-ES')} ${nuevos === 1 ? 'garito nuevo' : 'garitos nuevos'} en el mapa y ${cerrados.toLocaleString('es-ES')} que ya no ${cerrados === 1 ? 'está' : 'están'}.`}
        </p>}
        <p>
          <b>{espana?.total.toLocaleString('es-ES')} locales</b> de <a href="https://overturemaps.org" target="_blank" rel="noreferrer">Overture Maps</a> (CDLA Permissive 2.0)
          y <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> (ODbL), que también pone calles, barrios y parte
          de los horarios, y el <a href="https://datos.madrid.es/dataset/200085-0-censo-locales" target="_blank" rel="noreferrer">censo de locales
          del Ayuntamiento de Madrid</a> (CC BY 4.0{espana?.censo && `, del ${new Date(espana.censo).toLocaleDateString('es-ES')}`}). El mapa es de{' '}
          <a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a>.
        </p>
        <p>
          Los precios son <b>orientativos</b>: salen de guías y webs públicas{espana && ` consultadas el ${new Date(espana.consultado).toLocaleDateString('es-ES')}`}, con enlace en cada ficha,
          y de lo que cuenta la gente. Si no hay precio es que nadie lo ha dicho; aquí no se inventa ninguno.
        </p>
        <p><b>+18.</b> Bebe con cabeza y vuelve en metro, taxi o a hombros. Si conduces, el refresco también tiene precio en la carta.</p>
      </div>
    </div>
  )
}

const dicho = (a: Pick<Aporte, 'precios' | 'horario' | 'musica' | 'ofrece'>) =>
  [
    ...CONCEPTOS.flatMap((k) => (a.precios[k] === undefined ? [] : [`${CONCEPTO[k]} ${euros([a.precios[k], a.precios[k]])}`])),
    a.horario, ...a.musica, ...a.ofrece,
  ].filter(Boolean).join(' · ')

const ENTRAR: Record<Acceso, string> = { google: 'Entrar con Google', apple: 'Entrar con Apple', email: 'Entrar con mi correo' }

function Cuenta({ u, avisa }: { u: Usuario; avisa: (t: string) => void }) {
  const [correo, setCorreo] = useState('')
  const [pide, setPide] = useState(false)
  const [mandado, setMandado] = useState(false)
  const [error, setError] = useState('')
  const [borrar, setBorrar] = useState(false)
  const [alias, setAlias] = useState<string | null>(null)
  const prueba = (p: Promise<unknown>) => { setError(''); return p.then(() => true, () => { setError('El portero no contesta. Mira la conexión y vuelve a intentarlo.'); return false }) }

  if (!hayNube) {
    return (
      <section className="cuenta-usuario">
        <h3>Modo discreto</h3>
        <p>Tus pecados, rutas y chivatazos se quedan en este móvil. Cuando se abran las cuentas, entrarás con Google, Apple o tu correo y te seguirán a todas partes.</p>
      </section>
    )
  }
  if (!u.correo) {
    return (
      <section className="cuenta-usuario">
        <h3>Entra y no pierdas nada</h3>
        <p>Tus pecados y tus rutas, en todos tus móviles. Lo que ya tengas aquí se sube contigo.</p>
        {mandado ? (
          <p className="aviso"><Icono n="tic" />Te hemos mandado un enlace a {correo}. Ábrelo en este mismo móvil.</p>
        ) : ACCESOS.map((a) => a === 'email' ? (
          pide ? (
            <form key={a} className="una-linea" onSubmit={async (e) => { e.preventDefault(); if (await prueba(entraConCorreo(correo))) setMandado(true) }}>
              <label>Tu correo<input className="campo" type="email" required autoFocus autoComplete="email" value={correo} onChange={(e) => setCorreo(e.target.value)} /></label>
              <button className="boton acido">Mándame el enlace</button>
            </form>
          ) : <button key={a} className="boton" onClick={() => setPide(true)}>{ENTRAR[a]}</button>
        ) : <button key={a} className="boton" onClick={() => prueba(entraCon(a))}>{ENTRAR[a]}</button>)}
        {error && <p className="error" role="alert">{error}</p>}
      </section>
    )
  }
  return (
    <section className="cuenta-usuario">
      <h3>{u.perfil?.alias || 'Tu cuenta'}{u.perfil?.rol === 'admin' && <span className="etiqueta">Admin</span>}</h3>
      <p>{u.correo}</p>
      <p className="nota">{u.pendientes ? `${u.pendientes === 1 ? '1 cambio espera' : `${u.pendientes} cambios esperan`} cobertura para subir.` : 'Todo guardado en tu cuenta.'}</p>
      {alias !== null && u.perfil && (
        <form className="una-linea" onSubmit={async (e) => {
          e.preventDefault()
          if (await prueba(cambiaAlias(u.perfil!.id, alias.trim()))) { u.relee(); setAlias(null); avisa('Nuevo nombre de guerra guardado.') }
        }}>
          <label>Nombre de guerra<input className="campo" autoFocus required maxLength={30} value={alias} onChange={(e) => setAlias(e.target.value)} /></label>
          <button className="boton acido" disabled={!alias.trim()}>Guardar</button>
        </form>
      )}
      <div className="trio">
        {alias === null && u.perfil && <button className="boton" onClick={() => setAlias(u.perfil!.alias)}>Cambiar nombre</button>}
        <button className="boton" onClick={() => prueba(u.cierra())}>Salir</button>
      </div>
      <button className="enlace" onBlur={() => setBorrar(false)}
        onClick={async () => { if (!borrar) return setBorrar(true); if (await prueba(borraCuenta())) avisa('Cuenta borrada. Aquí no ha pasado nada.') }}>
        {borrar ? '¿Seguro? Se borra todo y no hay vuelta atrás' : 'Borrar mi cuenta y todo lo mío'}
      </button>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}

/** Solo para el rol admin: ver y retirar lo que ha contado la gente. */
function Moderar({ nombre, abre, avisa }: { nombre: (id: string) => Local | undefined; abre: (id: string) => void; avisa: (t: string) => void }) {
  const [lista, setLista] = useState<AporteAjeno[] | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => { bajaAportes().then(setLista, () => setError(true)) }, [])
  return (
    <>
      <h3>Moderar chivatazos</h3>
      {error && <p className="error">No se han podido cargar.</p>}
      {lista?.length === 0 && <p className="nota">Nadie se ha chivado de nada todavía.</p>}
      <ul className="elige-ruta">
        {lista?.map((a) => (
          <li key={a.usuario + a.local_id} className="moderar">
            <button onClick={() => abre(a.local_id)}>
              <span><b>{nombre(a.local_id)?.nombre ?? a.local_id}</b><small>{dicho(a)} — {a.perfiles?.alias}, {new Date(a.cambiado).toLocaleDateString('es-ES')}</small></span>
            </button>
            <button aria-label="Retirar este chivatazo" onClick={() => borraAporte(a.usuario, a.local_id).then(
              () => { setLista((l) => l!.filter((x) => x !== a)); avisa('Chivatazo retirado.') },
              () => avisa('No se ha podido retirar.'),
            )}><Icono n="basura" /></button>
          </li>
        ))}
      </ul>
    </>
  )
}
