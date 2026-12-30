import { useEffect, useState } from 'react'
import { dicho, rango, RANGOS } from '../lib/frases'
import { bajaAportes, cambiaAlias, daPorBueno, entraConCodigo, Fallo, pideCodigo, retiraAporte, veta } from '../lib/nube'
import type { Cambios, Espana } from '../lib/datos'
import type { AporteAjeno, Local, Proveedor } from '../lib/tipos'
import type { Usuario } from '../lib/usuario'
import { Icono } from './Iconos'
import { Seguro } from './Piezas'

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

      {u.yo?.rol === 'admin' && <Moderar nombre={nombre} abre={abre} avisa={avisa} />}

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
          del Ayuntamiento de Madrid</a> (CC BY 4.0{espana?.censo && `, del ${new Date(espana.censo).toLocaleDateString('es-ES')}`}). En Barcelona,
          también los <a href="https://opendata-ajuntament.barcelona.cat/data/dataset/culturailleure-espaismusicacopes" target="_blank" rel="noreferrer">espacios
          de música y copas del Ayuntamiento</a> (CC BY 4.0). Otros horarios los pone cada local en su web. El mapa es de{' '}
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

const ENTRAR: Record<Proveedor, string> = { google: 'Entrar con Google', apple: 'Entrar con Apple', correo: 'Entrar con mi correo' }
/** Cuándo se pidió el código: al ir a leer el correo, el móvil puede cerrar la app. */
const pedido = {
  hay() { try { return Date.now() - Number(localStorage.getItem('radar-de-copas:codigo')) < 10 * 60_000 } catch { return false } },
  pon(t: number) { try { localStorage.setItem('radar-de-copas:codigo', String(t)) } catch { /* modo privado */ } },
}

const pega = (e: unknown): string => {
  const estado = e instanceof Fallo ? e.estado : 0
  return estado === 400 ? 'Eso no parece estar bien escrito.'
    : estado === 403 ? 'Ese código no es, o ya ha caducado. Pide otro.'
    : estado === 429 ? 'Demasiadas veces seguidas. Prueba dentro de un rato.'
    : 'El portero no contesta. Mira la conexión y vuelve a intentarlo.'
}

function Cuenta({ u, avisa }: { u: Usuario; avisa: (t: string) => void }) {
  const [error, setError] = useState(() => (location.hash === '#/yo/no' ? 'No hemos podido comprobar quién eres. Prueba otra vez.' : ''))
  const [borrar, setBorrar] = useState(false)
  const [alias, setAlias] = useState<string | null>(null)
  const { yo, accesos, mira } = u
  const prueba = (p: Promise<unknown>) => { setError(''); return p.then(() => true, (e) => { setError(pega(e)); return false }) }
  useEffect(() => { mira().catch((e) => setError(pega(e))) }, [mira])

  const quepega = error && <p className="error" role="alert">{error}</p>
  if (yo) {
    return (
      <section className="cuenta-usuario">
        <h3>{yo.alias}{yo.rol === 'admin' && <span className="etiqueta">Admin</span>}</h3>
        <p className="nota">{u.pendientes ? `${u.pendientes === 1 ? '1 cambio espera' : `${u.pendientes} cambios esperan`} cobertura para subir.` : 'Todo guardado en tu cuenta.'}</p>
        {alias !== null && (
          <form className="una-linea" onSubmit={async (e) => {
            e.preventDefault()
            if (await prueba(cambiaAlias(alias.trim()).then(mira))) { setAlias(null); avisa('Nuevo nombre de guerra guardado.') }
          }}>
            <label>Nombre de guerra<input className="campo" autoFocus required maxLength={30} value={alias} onChange={(e) => setAlias(e.target.value)} /></label>
            <button className="boton acido" disabled={!alias.trim()}>Guardar</button>
          </form>
        )}
        <div className="trio">
          {alias === null && <button className="boton" onClick={() => setAlias(yo.alias)}>Cambiar nombre</button>}
          <button className="boton" onClick={() => prueba(u.cierra(false))}>Salir</button>
        </div>
        <button className="enlace" onClick={() => prueba(u.cierra(true))}>Salir de todos mis móviles</button>
        <button className="enlace" onClick={() => setBorrar(true)}>Borrar mi cuenta y todo lo mío</button>
        {borrar && (
          <Seguro
            titulo="¿Borrar tu cuenta?" texto="Se van tus pecados, tus rutas y tus chivatazos. No hay vuelta atrás." si="Sí, borrarlo todo" alCerrar={() => setBorrar(false)}
            alSi={async () => { if (await prueba(u.borra())) avisa('Cuenta borrada. Aquí no ha pasado nada.') }}
          />
        )}
        {quepega}
      </section>
    )
  }
  if (!accesos?.length) {
    return (
      <section className="cuenta-usuario">
        <h3>Modo discreto</h3>
        <p>Tus pecados, rutas y chivatazos se quedan en este móvil.{accesos && ' Cuando se abran las cuentas, entrarás con Google, Apple o tu correo y te seguirán a todas partes.'}</p>
        {!accesos && !error && <p className="nota" role="status">Preguntando al portero si hay cuentas…</p>}
        {quepega}
      </section>
    )
  }
  return (
    <section className="cuenta-usuario">
      <h3>Entra y no pierdas nada</h3>
      {u.pendientes ? <p>Tu sesión ha caducado. Entra otra vez con la misma cuenta y sube lo que falta.</p>
        : <p>Tus pecados y tus rutas, en todos tus móviles. Lo que ya tengas aquí se sube contigo.</p>}
      {accesos.map((a) => a === 'correo' ? <PorCorreo key={a} prueba={prueba} mira={mira} /> : <a key={a} className="boton" href={`/api/entrar/${a}`}>{ENTRAR[a]}</a>)}
      {quepega}
      <p className="nota">No guardamos ni tu nombre ni tu correo. Entra siempre por la misma puerta: con otra es otra cuenta. <a href="./privacidad.html">Privacidad</a></p>
    </section>
  )
}

/** Un código de ocho cifras al correo. Solo vale en el navegador que lo pide. */
function PorCorreo({ prueba, mira }: { prueba: (p: Promise<unknown>) => Promise<boolean>; mira: () => Promise<void> }) {
  const [paso, setPaso] = useState<'nada' | 'correo' | 'codigo'>(() => (pedido.hay() ? 'codigo' : 'nada'))
  const [correo, setCorreo] = useState('')
  const [codigo, setCodigo] = useState('')
  if (paso === 'nada') return <button className="boton" onClick={() => setPaso('correo')}>{ENTRAR.correo}</button>
  if (paso === 'correo') {
    return (
      <form className="una-linea" onSubmit={async (e) => {
        e.preventDefault()
        if (!(await prueba(pideCodigo(correo)))) return
        pedido.pon(Date.now())
        setPaso('codigo')
      }}>
        <label>Tu correo<input className="campo" type="email" required autoFocus autoComplete="email" maxLength={254} value={correo} onChange={(e) => setCorreo(e.target.value)} /></label>
        <button className="boton acido">Mándame el código</button>
      </form>
    )
  }
  return (
    <>
      <p className="aviso"><Icono n="tic" />Te hemos mandado un código de ocho cifras{correo && ` a ${correo}`}. Vale diez minutos.</p>
      <form className="una-linea" onSubmit={async (e) => {
        e.preventDefault()
        if (await prueba(entraConCodigo(codigo.replace(/\D/g, '')).then(mira))) pedido.pon(0)
        else setCodigo('')
      }}>
        <label>El código<input className="campo" inputMode="numeric" autoComplete="one-time-code" required autoFocus maxLength={12} value={codigo} onChange={(e) => setCodigo(e.target.value)} /></label>
        <button className="boton acido">Entrar</button>
      </form>
      <button className="enlace" onClick={() => { pedido.pon(0); setCodigo(''); setPaso('correo') }}>Pedir otro código</button>
    </>
  )
}

/** Solo para el rol admin: ver lo que ha contado la gente, primero lo que alguien dice que no es verdad, y quitarlo. */
function Moderar({ nombre, abre, avisa }: { nombre: (id: string) => Local | undefined; abre: (id: string) => void; avisa: (t: string) => void }) {
  const [lista, setLista] = useState<AporteAjeno[] | null>(null)
  const [error, setError] = useState(false)
  const [mentiroso, setMentiroso] = useState<AporteAjeno | null>(null)
  useEffect(() => { bajaAportes().then(setLista, () => setError(true)) }, [])
  const hace = (p: Promise<unknown>, cambio: (l: AporteAjeno[]) => AporteAjeno[], t: string) =>
    p.then(() => { setLista((l) => cambio(l!)); avisa(t) }, () => avisa('No se ha podido. Prueba otra vez.'))
  return (
    <>
      <h3>Moderar chivatazos</h3>
      {error && <p className="error">No se han podido cargar.</p>}
      {lista?.length === 0 && <p className="nota">Nadie se ha chivado de nada todavía.</p>}
      <ul className="elige-ruta">
        {lista?.map((a) => (
          <li key={a.usuario + a.local_id} className="moderar">
            <button onClick={() => abre(a.local_id)}>
              <span><b>{nombre(a.local_id)?.nombre ?? a.local_id}</b><small>{a.avisos > 0 && <b>{a.avisos === 1 ? '1 aviso' : `${a.avisos} avisos`} de que es mentira. </b>}{dicho(a)} — {a.alias}, {new Date(a.cambiado).toLocaleDateString('es-ES')}</small></span>
            </button>
            {a.avisos > 0 && <button aria-label="Dar por bueno" onClick={() => hace(daPorBueno(a.local_id), (l) => l.map((x) => (x.local_id === a.local_id ? { ...x, avisos: 0 } : x)), 'Dado por bueno.')}><Icono n="tic" /></button>}
            <button aria-label="Retirar este chivatazo" onClick={() => hace(retiraAporte(a.usuario, a.local_id), (l) => l.filter((x) => x !== a), 'Chivatazo retirado.')}><Icono n="basura" /></button>
            <button aria-label={`Vetar a ${a.alias}`} onClick={() => setMentiroso(a)}><Icono n="cierra" /></button>
          </li>
        ))}
      </ul>
      {mentiroso && (
        <Seguro
          titulo={`¿Vetar a ${mentiroso.alias}?`} texto="Todo lo que ha contado deja de salir, y lo que cuente después, también. No se le dice nada." si="Sí, vetar" alCerrar={() => setMentiroso(null)}
          alSi={() => hace(veta(mentiroso.usuario), (l) => l.filter((x) => x.usuario !== mentiroso.usuario), 'Vetado. Que mienta a otro.')}
        />
      )}
    </>
  )
}
