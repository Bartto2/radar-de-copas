import { useDetalle } from '../lib/carga'
import { dominio, direccionWeb, enlaceMaps, entradas } from '../lib/enlaces'
import { CONCEPTO, dicho, EN_CENSO, etiqueta, fraseEstado, NIVEL, PENDIENTE, SIN_ENTRADA, TIPO } from '../lib/frases'
import { DIAS_LARGOS, estado, hora, nocheDe, normaDe, tabla, tope } from '../lib/horario'
import { bebida, cantaCopa, copaEstimada, euros, loNormal, nivel } from '../lib/precio'
import { CONCEPTOS } from '../lib/tipos'
import type { Aporte, Local, Precio } from '../lib/tipos'
import { Coctel } from './Coctel'
import { Icono } from './Iconos'
import { dondeEsta } from './Lista'
import type { Contexto } from './Lista'
import { Tique } from './Piezas'

interface Props {
  l: Local
  c: Contexto
  /** Cuándo se consultaron los precios. */
  consultado?: string
  /** Los demás, para dar una pista cuando no se sabe el precio. */
  todos: Local[]
  mio?: Aporte
  /** Lo mío aún no lo ve nadie más: no he entrado con mi cuenta. */
  soloMio: boolean
  alPecar: () => void
  alRuta: () => void
  alChivar: () => void
  /** Chivarse de lo que suena y lo que hay. */
  alSonar: () => void
  alCompartir: () => void
  /** Decir que lo que cuenta la gente no es verdad. Sin definir, si nadie ha contado nada. */
  alAvisar?: () => void
}

export function CabeceraFicha({ l, c, alPecar, alCerrar }: Pick<Props, 'l' | 'c' | 'alPecar'> & { alCerrar: () => void }) {
  const si = c.favoritos.has(l.id)
  return (
    <div className="cabecera-ficha">
      <div>
        <h2 className="neon">{l.nombre}</h2>
        <p>{TIPO[l.tipo].uno} · {dondeEsta(l, c.lugares)}</p>
      </div>
      <button className="redondo pecar" aria-pressed={si} aria-label={si ? 'Quitar de tus pecados' : 'Guardar en tus pecados'} onClick={alPecar}>
        <Icono n="corazon" lleno={si} />
      </button>
      <button className="redondo" aria-label="Cerrar la ficha" onClick={alCerrar}><Icono n="cierra" /></button>
    </div>
  )
}

const CENSO = 'https://datos.madrid.es/dataset/200085-0-censo-locales'

const quien = (p: Precio) =>
  p.origen === 'gente' ? (p.votos === 1 ? 'lo dice 1 persona' : `lo dicen ${p.votos} personas`) : p.origen === 'yo' ? 'lo dices tú' : ''

export function Ficha({ l, c, consultado, todos, mio, soloMio, alRuta, alChivar, alSonar, alCompartir, alAvisar }: Props) {
  const ahora = c.ahora(l.lon)
  const hoy = Math.floor(ahora / 1440)
  const noche = nocheDe(ahora)
  const e = estado(l.horario, ahora)
  const cierra = tope(l, noche)
  const frase = fraseEstado(e, hoy)
  const n = nivel(l)
  const b = cantaCopa(l) ? bebida(l) : null // si solo se sabe la cerveza, va abajo con lo demás
  const { precios } = l
  const suEntrada = precios.entrada ? null : loNormal(l, ['entrada'], todos)
  const suCopa = b ? null : copaEstimada(l, c.cobran)
  const deLejos = [suEntrada, suCopa].some((s) => s && !s.cerca)
  const norma = normaDe(l.id)
  const falta = !b || !precios.entrada
  const ciudad = c.lugares.ciudades[c.lugares.zonas[l.zona].ciudad]
  const d = useDetalle(l.id)
  const venta = entradas({ ...l, ...d }, ciudad.nombre)
  const menores = CONCEPTOS.filter((k) => k !== 'entrada' && k !== b?.concepto && precios[k])
  const tieneGuia = Object.values(precios).some((p) => p.origen === 'guia')
  return (
    <article className="ficha">
      <p className={`estado ${e ? (e.abierto ? 'abierto' : 'cerrado') : ''}`}><b>{frase.largo}.</b> {!e && cierra ? `Hoy, hasta las ${cierra} como mucho.` : frase.guasa}</p>
      {l.censo === 'cerrado' && <p className="aviso"><Icono n="aviso" /><span>En el <a href={CENSO} target="_blank" rel="noreferrer">censo de Madrid</a> consta cerrado. Asegúrate de que sigue vivo.</span></p>}
      {l.censo === 'baja' && <p className="aviso"><Icono n="aviso" /><span>En <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> lo dan por cerrado; otras fuentes, no. Asegúrate de que sigue vivo.</span></p>}

      <div className={`cuenta nivel${n}`}>
        <Coctel tipo={l.tipo} nivel={n} />
        <dl>
          <div>
            <dt>Entrada</dt>
            <dd>{precios.entrada ? <Tique p={precios.entrada} /> : <i>{SIN_ENTRADA}</i>}</dd>
            {l.incluye ? <dd className="nota">Con {l.incluye === 1 ? 'una copa' : `${l.incluye} copas`} dentro</dd> : <dd className="nota">{precios.entrada ? quien(precios.entrada) : <>No lo sabemos.{suEntrada && <> Si cobran, {suEntrada.cerca ? 'suele ser' : 'en otras zonas es'} <span>{euros(suEntrada.rango)}</span></>}</>}</dd>}
          </div>
          <div>
            <dt>{CONCEPTO[b?.concepto ?? (l.tipo === 'cocteleria' ? 'coctel' : 'copa')]}</dt>
            <dd>{b ? <b>{euros(b.precio.rango)}</b> : <i>Unos {suCopa!.precio} €</i>}</dd>
            <dd className="nota">{b ? quien(b.precio) : 'Es una estimación'}</dd>
          </div>
        </dl>
        <p>
          <b>{NIVEL[n].nombre}.</b> {NIVEL[n].pista}
          {(suEntrada || suCopa) && ` Lo estimado sale de sitios parecidos ${deLejos ? 'de otras zonas' : 'de por aquí'} que sí han cantado: puede ser otra cosa.`}
        </p>
        {!mio && falta && <button className="boton hueco" onClick={alChivar}><Icono n="chivato" />¿Lo sabes tú? Chívate</button>}
      </div>

      {menores.length > 0 && (
        <ul className="carta">
          {menores.map((k) => (
            <li key={k}><span>{CONCEPTO[k]}</span><i /><b>{euros(precios[k]!.rango)}</b>{quien(precios[k]!) && <small>{quien(precios[k]!)}</small>}</li>
          ))}
        </ul>
      )}

      <div className="acciones">
        {venta && (
          <a className={`boton ${venta.clase === 'busqueda' ? 'hueco' : 'acido'}`} href={venta.url} target="_blank" rel="noreferrer">
            <Icono n="tique" />
            <span>
              {venta.clase === 'taquilla' ? 'Comprar entradas' : venta.clase === 'web' ? 'Entradas en su web' : 'Buscar entradas'}
              <small>{venta.clase === 'busqueda' ? 'En Google: no conocemos su taquilla' : `En ${dominio(venta.url)}`}</small>
            </span>
          </a>
        )}
        <a className="boton" href={enlaceMaps({ ...l, ...d }, ciudad.nombre)} target="_blank" rel="noreferrer">
          <Icono n="pin" /><span>Ver en Google Maps<small>Fotos, reseñas y cómo llegar</small></span>
        </a>
        <div className="trio">
          <button className="boton" onClick={alRuta}><Icono n="ruta" />A la ruta</button>
          <button className="boton" onClick={alCompartir}><Icono n="comparte" />Pásalo</button>
        </div>
      </div>

      {l.aviso && <p className="aviso"><Icono n="aviso" />{l.aviso}</p>}

      <h3>Lo que suele sonar</h3>
      <Etiquetas de={l.musica} />
      {l.musica.length > 0 && (
        <p className="nota">
          {l.origenMusica === 'yo' ? 'Lo dices tú.' : <>
            {l.origenMusica === 'gente' && (l.oyen === 1 ? 'Lo dice 1 persona. ' : `Lo dicen ${l.oyen} personas. `)}Si esa noche hay otra fiesta, puede cambiar.
          </>}
        </p>
      )}
      {!mio?.musica.length && <button className="boton hueco" onClick={alSonar}><Icono n="chivato" />{l.musica.length ? '¿Suena otra cosa? Dilo tú' : '¿Qué suena? Dilo tú'}</button>}
      <h3>Lo que ofrece</h3>
      <Etiquetas de={l.ofrece} />
      {mio && mio.ofrece.length > 0 && <p className="nota">Lo dices tú: {mio.ofrece.map(etiqueta).join(', ')}.</p>}

      <h3>Horario</h3>
      {l.horario && e ? (
        <>
          <table className="horario">
            <tbody>
              {tabla(l.horario).map((h, i) => <tr key={i} className={i === noche ? 'hoy' : ''}><th scope="row">{etiqueta(DIAS_LARGOS[i])}</th><td>{h || 'Cerrado'}</td></tr>)}
            </tbody>
          </table>
          {l.origenHorario === 'osm' && <p className="nota">Lo dice {['OpenStreetMap', 'el Ayuntamiento de Barcelona', 'su web'][d?.deQuien ?? 0]}{d?.anoHorario && `, ${d.deQuien === 2 ? 'leída' : 'revisado'} en ${d.anoHorario}`}. Si vas con el tiempo justo, llama antes.</p>}
          {l.origenHorario === 'gente' && <p className="nota">Lo cuenta la gente que ha ido.</p>}
          {l.origenHorario === 'yo' && <p className="nota">Lo dices tú.</p>}
        </>
      ) : (
        <p className="nota">
          {PENDIENTE}: nadie nos lo ha confirmado. {l.censo && l.censo !== 'cerrado' && l.censo !== 'baja' ? (
            <>En el <a href={CENSO} target="_blank" rel="noreferrer">censo de Madrid</a> consta como {EN_CENSO[l.censo]},
              que <a href={norma!.url} target="_blank" rel="noreferrer">por norma</a> cierra como tarde a las {tope(l)}. Media hora más los
              viernes, sábados y vísperas, y puede que otro poco en Nochevieja y fiestas.</>
          ) : norma && (
            <>En {norma.donde}, <a href={norma.url} target="_blank" rel="noreferrer">por norma</a>, un bar de copas cierra
              como tarde a las {hora(norma.copas[0])} y una discoteca a las {hora(norma.discoteca[0])}
              {[norma.copas, norma.discoteca].some(([diario, finde]) => finde > diario)
                && `; los viernes, sábados y vísperas, a las ${hora(norma.copas[1])} y las ${hora(norma.discoteca[1])}`}.
              Puede que otro poco en verano, Nochevieja y fiestas.</>
          )}
        </p>
      )}

      <h3>Dónde y cómo</h3>
      <ul className="contacto">
        <li><Icono n="pin" />{[d?.dir, d?.cp, ciudad.nombre].filter(Boolean).join(', ')}</li>
        {d?.tel && <li><Icono n="telefono" /><a href={`tel:${d.tel}`}>{telefono(d.tel)}</a></li>}
        {d?.web && <li><Icono n="web" /><a href={direccionWeb(d.web)} target="_blank" rel="noreferrer">{dominio(direccionWeb(d.web))}</a></li>}
        {d?.ig && <li><Icono n="instagram" /><a href={`https://www.instagram.com/${d.ig}`} target="_blank" rel="noreferrer">@{d.ig}</a></li>}
        {d?.fb && <li><Icono n="facebook" /><a href={direccionWeb(d.fb)} target="_blank" rel="noreferrer">Facebook</a></li>}
      </ul>

      {(mio || !falta) && (
        <div className="chivar">
          <p>
            <b>{mio ? `Tú has dicho: ${dicho(mio)}.` : '¿Cuánto te han clavado?'}</b>{' '}
            {mio ? (soloMio ? 'De momento solo lo ves tú, en este móvil.' : 'Se suma a lo que cuenta la gente.') : 'Chívate y enciende su neón para los demás.'}
          </p>
          <button className="boton hueco" onClick={alChivar}><Icono n="chivato" />{mio ? 'Cambiar mi chivatazo' : 'Chivarse del precio'}</button>
        </div>
      )}

      {alAvisar && <button className="enlace" onClick={alAvisar}>¿Algo de lo que dice la gente es mentira? Avisa</button>}

      {l.fuentes.length > 0 && (
        <p className="fuentes">
          {tieneGuia ? 'Precios orientativos' : 'Datos'} consultados {consultado && `el ${new Date(consultado).toLocaleDateString('es-ES')} `}en{' '}
          {l.fuentes.map((f, i) => <span key={f}>{i > 0 && ', '}<a href={f} target="_blank" rel="noreferrer">{dominio(f)}</a></span>)}. Cambian según la noche y la fiesta.
        </p>
      )}
    </article>
  )
}

const Etiquetas = ({ de }: { de: string[] }) =>
  de.length ? <p className="etiquetas">{de.map((m) => <span key={m}>{etiqueta(m)}</span>)}</p> : <p className="nota">{PENDIENTE}</p>

const telefono = (t: string) => t.replace(/^\+34(\d{3})(\d{2,3})(\d{2,3})(\d{0,3})$/, (_, a, b, c, d) => [a, b, c, d].filter(Boolean).join(' '))
