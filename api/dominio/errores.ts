/** Lo que ha llegado no tiene la forma que toca. */
export class NoVale extends Error {}

/** No se deja pasar. Nunca se dice por qué: sería una pista. */
export class NoPasa extends Error {}

/** Demasiadas veces seguidas. */
export class Frena extends Error {
  segundos: number
  constructor(segundos: number) {
    super()
    this.segundos = segundos
  }
}
