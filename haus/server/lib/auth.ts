import crypto from 'node:crypto'
import type { Context, Next } from 'hono'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import { q } from '../db.ts'
import { HttpError, token } from './util.ts'

export type Role = 'usuario' | 'gerente' | 'admin'
export type User = { id: number; name: string; email: string; role: Role; active: number }
const RANK: Record<Role, number> = { usuario: 1, gerente: 2, admin: 3 }
export const atLeast = (u: User, role: Role) => RANK[u.role] >= RANK[role]

export function hashPassword(password: string) {
  const salt = crypto.randomBytes(16).toString('hex')
  return `${salt}:${crypto.scryptSync(password, salt, 64).toString('hex')}`
}
export function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(':')
  const test = crypto.scryptSync(password, salt, 64)
  const ref = Buffer.from(hash, 'hex')
  return ref.length === test.length && crypto.timingSafeEqual(ref, test)
}

const COOKIE = 'haus_session'
const DAYS = 30
export function startSession(c: Context, userId: number) {
  const t = token(32)
  const expires = new Date(Date.now() + DAYS * 864e5)
  q.run('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)', t, userId, expires.toISOString())
  setCookie(c, COOKIE, t, { httpOnly: true, sameSite: 'Lax', path: '/', expires, secure: process.env.NODE_ENV === 'production' && (process.env.PUBLIC_URL || '').startsWith('https') })
}
export function endSession(c: Context) {
  const t = getCookie(c, COOKIE)
  if (t) q.run('DELETE FROM sessions WHERE token = ?', t)
  deleteCookie(c, COOKIE, { path: '/' })
}
export function currentUser(c: Context): User | undefined {
  const t = getCookie(c, COOKIE)
  if (!t) return
  return q.get<User>(
    `SELECT u.id, u.name, u.email, u.role, u.active FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token = ? AND s.expires_at > ? AND u.active = 1`, t, new Date().toISOString())
}
export type Env = { Variables: { user: User } }
export const requireAuth = async (c: Context<Env>, next: Next) => {
  const u = currentUser(c)
  if (!u) throw new HttpError(401, 'Sessão expirada. Entre novamente.')
  c.set('user', u)
  await next()
}
export const requireRole = (role: Role) => async (c: Context<Env>, next: Next) => {
  if (!atLeast(c.get('user'), role)) throw new HttpError(403, 'Seu perfil não tem permissão para isso.')
  await next()
}

// Limite simples de tentativas de login por IP/e-mail
const attempts = new Map<string, { n: number; until: number }>()
export function checkLoginRate(key: string) {
  const a = attempts.get(key)
  if (a && a.n >= 8 && a.until > Date.now()) throw new HttpError(429, 'Muitas tentativas. Aguarde alguns minutos.')
}
export function noteLoginFail(key: string) {
  const a = attempts.get(key)
  if (!a || a.until < Date.now()) attempts.set(key, { n: 1, until: Date.now() + 10 * 60e3 })
  else a.n++
}
export const clearLoginFail = (key: string) => attempts.delete(key)
