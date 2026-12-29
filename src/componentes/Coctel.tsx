import { useId } from 'react'
import { COLOR_NIVEL } from '../lib/colores'
import type { Nivel } from '../lib/precio'
import type { Tipo } from '../lib/tipos'
import { LLENO, VASOS } from '../lib/vasos'

/** El vaso de cada tipo de local, más lleno y más rojo cuanto más caro. Vacío si nadie ha dicho el precio. */
export function Coctel({ tipo, nivel }: { tipo: Tipo; nivel: Nivel }) {
  const id = useId()
  const { vaso, liquido, extra, linea, fondo } = VASOS[tipo]
  const arriba = fondo - (fondo - linea) * LLENO[nivel]
  return (
    <svg className="coctel" viewBox="-1 0 26 32" aria-hidden="true" style={{ color: COLOR_NIVEL[nivel] }}>
      <clipPath id={id}><path d={liquido} /></clipPath>
      {nivel > 0 && <rect clipPath={`url(#${id})`} x="0" y={arriba} width="24" height={fondo - arriba} fill="currentColor" opacity=".88" />}
      <path className="extra" d={extra} />
      <path className={nivel ? 'vaso' : 'vaso vacio'} d={vaso} />
    </svg>
  )
}

/** Un martini en mitad de un radar. */
export function Logo() {
  return (
    <svg className="logo" viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="18" />
      <circle cx="20" cy="20" r="11.500" className="fino" />
      <path className="haz" d="M20 20 20 2A18 18 0 0 1 35.600 11z" />
      <path className="copa" d="M10.500 13.500h19L20 24.500zM20 24.500v7M15.500 31.500h9" />
    </svg>
  )
}
