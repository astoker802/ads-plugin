import { Buffer } from 'buffer'
const randomBytes = (n: number) => {
  const b = Buffer.from(crypto.getRandomValues(new Uint8Array(n)))
  return { toString: (enc: string) => (enc === 'base64url' ? b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : b.toString(enc as BufferEncoding)) }
}
const nope = (): never => { throw new Error('Indisponível na demonstração') }
export default { randomBytes, scryptSync: nope, createHmac: nope, timingSafeEqual: (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]) }
