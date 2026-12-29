import { useState } from 'react'
import { COLOR_NIVEL } from '../lib/colores'
import { NIVEL } from '../lib/frases'
import type { Nivel } from '../lib/precio'
import { Coctel } from './Coctel'
import { Ventana } from './Piezas'

/** La primera vez: mayoría de edad y cómo se lee el mapa, de una sentada. */
export function Portero({ alPasar }: { alPasar: () => void }) {
  const [menor, setMenor] = useState(false)
  if (menor) {
    return (
      <Ventana titulo="Hoy no, campeón" fija alCerrar={() => {}} pie={<button className="boton hueco" onClick={() => setMenor(false)}>Le he dado sin querer</button>}>
        <p>Esto va de copas y es para mayores de 18. Vuelve cuando los tengas: te guardamos el sitio.</p>
      </Ventana>
    )
  }
  return (
    <Ventana
      titulo="Alto ahí, ¿tienes 18?" fija alCerrar={() => {}}
      pie={<>
        <button className="boton hueco" onClick={() => setMenor(true)}>Aún no</button>
        <button className="boton acido" onClick={alPasar}>Sí, y me cruje la rodilla</button>
      </>}
    >
      <p>Pasa, pero antes aprende a leer el mapa:</p>
      <ul className="leyenda">
        <li>
          <span className="muestra nivel2"><Coctel tipo="cocteleria" nivel={2} /><span><span className="tique">15€</span><b>10€</b></span></span>
          <p><b>En el tique, la entrada.</b> Al lado del vaso, lo que cuesta beber.</p>
        </li>
        <li>
          <span className="niveles">{([1, 2, 3, 4] as Nivel[]).map((n) => <span key={n} style={{ color: COLOR_NIVEL[n] }}><Coctel tipo="discoteca" nivel={n} />{NIVEL[n].nombre}</span>)}</span>
        </li>
        <li>
          <span className="muestra apagada"><Coctel tipo="pub" nivel={0} /></span>
          <p><b>Vaso vacío:</b> nadie ha cantado el precio. Chívate tú y enciende su neón.</p>
        </li>
      </ul>
    </Ventana>
  )
}
