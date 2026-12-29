import { cuantos, SIN_FILTROS } from '../lib/filtros'
import type { Filtros as F } from '../lib/filtros'
import { TIPO } from '../lib/frases'
import { MUSICAS, OFERTAS, TIPOS } from '../lib/tipos'
import { Coctel } from './Coctel'
import { Opciones, Ventana } from './Piezas'

export function Filtros({ f, alCambiar, alCerrar, hay, hayNuevos }: {
  f: F; alCambiar: (f: F) => void; alCerrar: () => void; hay: number; hayNuevos: boolean
}) {
  const pon = (p: Partial<F>) => alCambiar({ ...f, ...p })
  return (
    <Ventana
      titulo="Ponte exquisito" alCerrar={alCerrar}
      pie={<>
        <button className="boton hueco" disabled={!cuantos(f)} onClick={() => alCambiar(SIN_FILTROS)}>Quitar todo</button>
        <button className="boton acido" onClick={alCerrar}>Ver {hay.toLocaleString('es-ES')} garitos</button>
      </>}
    >
      <h3>¿Qué te pide el cuerpo?</h3>
      <Opciones todas={TIPOS} puestas={f.tipos} alCambiar={(tipos) => pon({ tipos })} nombre={(t) => <><Coctel tipo={t} nivel={0} />{TIPO[t].varios}</>} />

      <h3>Ahora mismo</h3>
      <div className="opciones">
        <button type="button" className="ficha-opcion" aria-pressed={f.abierto} onClick={() => pon({ abierto: !f.abierto })}>Abierto ahora</button>
        <button type="button" className="ficha-opcion" aria-pressed={f.tarde} onClick={() => pon({ tarde: !f.tarde })}>Hasta las 5</button>
        <button type="button" className="ficha-opcion" aria-pressed={f.conPrecio} onClick={() => pon({ conPrecio: !f.conPrecio })}>Con precio</button>
        {hayNuevos && <button type="button" className="ficha-opcion" aria-pressed={f.nuevo} onClick={() => pon({ nuevo: !f.nuevo })}>Nuevos</button>}
      </div>
      {(f.abierto || f.tarde || f.copaMax !== null || f.entradaMax !== null || f.musica.length > 0) && (
        <p className="nota">Solo salen los garitos de los que conocemos ese dato. Puede haber más.</p>
      )}

      <Tope titulo="La copa, como mucho" valor={f.copaMax} min={4} max={20} alCambiar={(copaMax) => pon({ copaMax })} />
      <Tope titulo="La entrada, como mucho" valor={f.entradaMax} min={0} max={40} paso={5} alCambiar={(entradaMax) => pon({ entradaMax })} />

      <h3>Que suene</h3>
      <Opciones todas={MUSICAS} puestas={f.musica} alCambiar={(musica) => pon({ musica })} />

      <h3>Que tenga</h3>
      <Opciones todas={OFERTAS} puestas={f.ofrece} alCambiar={(ofrece) => pon({ ofrece })} />
    </Ventana>
  )
}

/** En el extremo derecho no hay tope. */
function Tope({ titulo, valor, min, max, paso = 1, alCambiar }: {
  titulo: string; valor: number | null; min: number; max: number; paso?: number; alCambiar: (v: number | null) => void
}) {
  return (
    <label className="tope">
      <span><b>{titulo}</b><output>{valor === null ? 'Me da igual' : valor === 0 ? 'Gratis' : `${valor} €`}</output></span>
      <input
        type="range" min={min} max={max + paso} step={paso} value={valor ?? max + paso}
        onChange={(e) => alCambiar(+e.target.value > max ? null : +e.target.value)}
      />
    </label>
  )
}
