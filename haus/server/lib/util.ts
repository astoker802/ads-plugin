import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { UPLOAD_DIR } from '../db.ts'

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message) }
}
export const bad = (msg: string, status = 400): never => { throw new HttpError(status, msg) }

/** Só digitos, com DDI 55 quando o número vem no formato nacional. */
export function normPhone(raw?: string | null): string | null {
  if (!raw) return null
  let d = String(raw).replace(/\D/g, '')
  if (!d) return null
  d = d.replace(/^0+/, '')
  if (d.length === 10 || d.length === 11) d = '55' + d
  return d
}
export const normPlate = (raw?: string | null) => (raw ? String(raw).toUpperCase().replace(/[^A-Z0-9]/g, '') || null : null)

const pad = (n: number) => String(n).padStart(2, '0')
/** Data/hora local sem fuso: YYYY-MM-DDTHH:mm */
export const localStamp = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
export const localDate = (d: Date) => localStamp(d).slice(0, 10)
export const toMin = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m }
export const fromMin = (min: number) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`
export const addDays = (date: string, n: number) => { const d = new Date(date + 'T12:00'); d.setDate(d.getDate() + n); return localDate(d) }
export const brDate = (date: string) => { const [y, m, d] = date.slice(0, 10).split('-'); return `${d}/${m}/${y}` }
export const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
export const brl = (n: number) => 'R$ ' + n.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.')

const MIME_EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf', 'text/xml': 'xml', 'application/xml': 'xml' }
export function parseDataUrl(dataUrl: string) {
  const m = /^data:([\w/+.-]+);base64,(.+)$/s.exec(dataUrl || '')
  if (!m) return bad('Arquivo inválido')
  return { mime: m[1], base64: m[2], buffer: Buffer.from(m[2], 'base64') }
}
export function saveDataUrl(dataUrl: string): string {
  const { mime, buffer } = parseDataUrl(dataUrl)
  const ext = MIME_EXT[mime] ?? (buffer.subarray(0, 1).toString() === '<' ? 'xml' : undefined)
  if (!ext) bad('Tipo de arquivo não aceito')
  const name = `${crypto.randomBytes(16).toString('hex')}.${ext}`
  fs.writeFileSync(path.join(UPLOAD_DIR, name), buffer)
  return name
}
export const removeUpload = (name: string) => { try { fs.unlinkSync(path.join(UPLOAD_DIR, path.basename(name))) } catch { /* já removido */ } }
export const token = (bytes = 12) => crypto.randomBytes(bytes).toString('base64url')
export const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
