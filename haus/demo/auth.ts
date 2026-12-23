// Sessão da demonstração: sem cookie nem senha de verdade, o perfil fica na memória da aba.
import type { Context, Next } from 'hono'
import { q } from '../server/db.ts'
import { HttpError } from '../server/lib/util.ts'

export type Role = 'usuario' | 'gerente' | 'admin'
export type User = { id: number; name: string; email: string; role: Role; active: number }
const RANK: Record<Role, number> = { usuario: 1, gerente: 2, admin: 3 }
export const atLeast = (u: User, role: Role) => RANK[u.role] >= RANK[role]
export const hashPassword = (_: string) => 'demo'
export const verifyPassword = (_: string, __: string) => true

let userId: number | null = 1
export const startSession = (_: Context, id: number) => { userId = id }
export const endSession = (_: Context) => { userId = null }
export const currentUser = (_: Context) => (userId ? q.get<User>('SELECT id, name, email, role, active FROM users WHERE id = ? AND active = 1', userId) : undefined)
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
export const checkLoginRate = (_: string) => {}
export const noteLoginFail = (_: string) => {}
export const clearLoginFail = (_: string) => {}
