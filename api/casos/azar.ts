export const base64url = (b: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')

/** 256 bits: no hay quien lo adivine. */
export const token = () => base64url(crypto.getRandomValues(new Uint8Array(32)))

/** De un token se guarda solo la huella: si alguien se llevara la base de datos, no podría entrar con ella. */
export const huella = async (texto: string) => base64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto)))

/** Un entero de 0 a n - 1, todos igual de probables. */
export function alAzar(n: number): number {
  const tope = 2 ** 32 - (2 ** 32 % n)
  for (;;) {
    const [x] = crypto.getRandomValues(new Uint32Array(1))
    if (x < tope) return x % n
  }
}
