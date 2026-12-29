import type { Correo } from '../puertos.ts'

/** Manda los correos con Resend (o cualquiera que hable igual). */
export const correoResend = (clave: string, de: string, donde = 'https://api.resend.com/emails'): Correo => ({
  async manda(a, asunto, texto) {
    const r = await fetch(donde, {
      method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(8000),
      headers: { authorization: `Bearer ${clave}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: de, to: [a], subject: asunto, text: texto }),
    })
    if (!r.ok) throw new Error(`El correo no ha salido: ${r.status}`)
  },
})
