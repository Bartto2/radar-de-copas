import { useEffect, useState } from 'react'
import type { Local } from '../lib/tipos'

const VUELTAS = 16

/** Pasa nombres cada vez más despacio hasta quedarse con el elegido. */
export function Ruleta({ entre, sale, alAcabar }: { entre: Local[]; sale: Local; alAcabar: () => void }) {
  const [i, setI] = useState(0)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return alAcabar()
    const t = setTimeout(() => (i < VUELTAS ? setI(i + 1) : alAcabar()), i < VUELTAS ? 40 + i * i * 0.75 : 650)
    return () => clearTimeout(t)
  }, [i])
  const l = i < VUELTAS ? entre[(i * 7919) % entre.length] : sale
  return (
    <div className="ruleta" role="status" onClick={alAcabar}>
      <p>El radar está eligiendo…</p>
      <strong className={`neon ${i === VUELTAS ? 'fijo' : ''}`} key={i}>{l.nombre}</strong>
    </div>
  )
}
