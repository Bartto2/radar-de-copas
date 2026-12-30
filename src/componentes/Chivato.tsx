import { useState } from 'react'
import { CONCEPTO } from '../lib/frases'
import { DIAS_CORTOS, escribeHorario, leeHorario, hora } from '../lib/horario'
import { creible } from '../lib/precio'
import { CONCEPTOS, MUSICAS, OFERTAS, TECHO, TESTIGOS } from '../lib/tipos'
import type { Aporte, Concepto, Local } from '../lib/tipos'
import { Opciones, Ventana } from './Piezas'

const PRIMEROS: Concepto[] = ['entrada', 'copa', 'coctel', 'cerveza']
export const PRECIO_MAX = 2000

/** "12,5" → 12.5; vacío → undefined; cualquier otra cosa → null. */
export function leePrecio(t: string): number | undefined | null {
  if (!t.trim()) return undefined
  const v = Number(t.replace(',', '.').replace('€', '').trim())
  return Number.isFinite(v) && v >= 0 && v <= PRECIO_MAX ? Math.round(v * 100) / 100 : null
}

export function Chivato({ l, conocidos, primeroMusica, mio, va, alGuardar, alBorrar, alCerrar }: {
  l: Local
  /** Los sitios con precio de una guía, para notar lo que se sale de lo normal. */
  conocidos: Local[]
  /** Viene de tocar «¿Qué suena?»: eso va lo primero. */
  primeroMusica: boolean
  mio: Aporte | undefined
  /** Dónde acaba lo que se cuente: publicado, en el móvil hasta que entre en su cuenta o solo en el móvil. */
  va: 'publico' | 'espera' | 'movil'
  alGuardar: (a: Aporte) => void
  alBorrar: () => void
  alCerrar: () => void
}) {
  const [precios, setPrecios] = useState<Partial<Record<Concepto, string>>>(
    () => Object.fromEntries(Object.entries(mio?.precios ?? {}).map(([k, v]) => [k, String(v).replace('.', ',')])),
  )
  const [musica, setMusica] = useState<string[]>(mio?.musica ?? [])
  const [ofrece, setOfrece] = useState<string[]>(mio?.ofrece ?? [])
  const tramos = mio?.horario ? leeHorario(mio.horario) : []
  const [dias, setDias] = useState(() => DIAS_CORTOS.map((_, i) => tramos.some((t) => t.dia === i)))
  const [abre, setAbre] = useState(tramos[0] ? hora(tramos[0].ini) : '')
  const [cierra, setCierra] = useState(tramos[0] ? hora(tramos[0].fin) : '')
  const [error, setError] = useState('')

  const raro = CONCEPTOS.find((k) => {
    const v = leePrecio(precios[k] ?? '')
    return v != null && (v >= TECHO[k] || !creible(l, k, v, conocidos))
  })

  const guarda = () => {
    const leidos: Aporte['precios'] = {}
    for (const k of CONCEPTOS) {
      const v = leePrecio(precios[k] ?? '')
      if (v === null) return setError(`Ese precio de «${CONCEPTO[k]}» no hay quien se lo beba. Pon un número entre 0 y ${PRECIO_MAX}.`)
      if (v !== undefined) leidos[k] = v
    }
    const horario = escribeHorario(dias, abre, cierra)
    if (!horario && (dias.some(Boolean) || abre || cierra)) return setError('Al horario le falta algo: marca los días y pon las dos horas.')
    if (horario && abre === cierra) return setError('¿Abre y cierra a la misma hora? Repásalo, que igual vas fino.')
    if (!Object.keys(leidos).length && !musica.length && !ofrece.length && !horario) return setError('Suelta algo, aunque sea lo que cuesta la caña.')
    alGuardar({ local_id: l.id, precios: leidos, musica, ofrece, horario })
  }

  const campo = (k: Concepto) => (
    <label key={k} className="precio">
      <span>{CONCEPTO[k]}</span>
      <input inputMode="decimal" autoComplete="off" placeholder="—" maxLength={8} value={precios[k] ?? ''}
        onChange={(e) => { setPrecios({ ...precios, [k]: e.target.value }); setError('') }} />
      <i>€</i>
    </label>
  )

  const musicaYDemas = (
    <>
      <h3>¿Qué suele sonar?</h3>
      <p className="nota">Lo de casi siempre, no lo de una noche suelta. El techno, el house y el hardcore van en Electrónica.</p>
      <Opciones todas={MUSICAS} puestas={musica} alCambiar={setMusica} />
      <h3>¿Qué tiene?</h3>
      <p className="nota">A los demás les sale cuando lo digan dos personas. LGTBI+ y accesible, cuando lo digan {TESTIGOS}.</p>
      <Opciones todas={OFERTAS} puestas={ofrece} alCambiar={setOfrece} />
    </>
  )

  return (
    <Ventana
      titulo={`Chívate de ${l.nombre}`} alCerrar={alCerrar}
      pie={<>
        {error && <p className="error" role="alert">{error}</p>}
        {mio && <button className="boton hueco" onClick={alBorrar}>Retirarlo</button>}
        <button className="boton acido" onClick={guarda}>Soltarlo todo</button>
      </>}
    >
      <p className="nota">
        {va === 'publico' ? 'Se publica sin tu nombre, junto a lo que digan los demás.'
          : va === 'espera' ? 'Se queda en tu móvil hasta que entres en tu cuenta; entonces se publica, sin tu nombre.'
          : 'De momento se queda en tu móvil: las cuentas aún no están abiertas.'} Rellena solo lo que sepas: al soltarlo aceptas las <a href="./privacidad.html#normas" target="_blank" rel="noreferrer">normas</a>.
      </p>
      {primeroMusica && <>{musicaYDemas}<h3>¿Cuánto cobran?</h3></>}
      <div className="precios-campos">{PRIMEROS.map(campo)}</div>
      <details open={CONCEPTOS.some((k) => !PRIMEROS.includes(k) && precios[k])}>
        <summary>Más cosas que cobran</summary>
        <div className="precios-campos">{CONCEPTOS.filter((k) => !PRIMEROS.includes(k)).map(campo)}</div>
      </details>
      {raro && <p className="nota" role="status">¿{precios[raro]!.replace('€', '').trim()} € de {CONCEPTO[raro].toLowerCase()}? Se guarda, pero a los demás no les sale hasta que lo digan {TESTIGOS} personas.</p>}
      <h3>¿Cuándo abre?</h3>
      <div className="opciones dias">
        {DIAS_CORTOS.map((d, i) => (
          <button key={d} type="button" className="ficha-opcion" aria-pressed={dias[i]} onClick={() => setDias(dias.with(i, !dias[i]))}>{d}</button>
        ))}
      </div>
      <div className="horas">
        <label>De <input type="time" value={abre} onChange={(e) => setAbre(e.target.value)} /></label>
        <label>a <input type="time" value={cierra} onChange={(e) => setCierra(e.target.value)} /></label>
      </div>
      {!primeroMusica && musicaYDemas}
    </Ventana>
  )
}
