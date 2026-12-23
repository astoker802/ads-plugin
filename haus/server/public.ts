import { Hono } from 'hono'
import { q, tx, getSettings } from './db.ts'
import { orderFull } from './api.ts'
import { HttpError, bad, normPhone, normPlate } from './lib/util.ts'
import { createAppointment, durationFor, freeDays, slotsFor } from './lib/agenda.ts'

// ---------- Rotas publicas (cliente final) ----------
const hits = new Map<string, { n: number; until: number }>()
function limit(c: any, max: number) {
  const ip = c.req.header('x-forwarded-for')?.split(',')[0].trim() || c.env?.incoming?.socket?.remoteAddress || 'local'
  const h = hits.get(ip)
  if (!h || h.until < Date.now()) hits.set(ip, { n: 1, until: Date.now() + 3600e3 })
  else if (++h.n > max) throw new HttpError(429, 'Muitas tentativas. Tente mais tarde.')
}
export const pub = new Hono()
pub.get('/info', c => {
  const s = getSettings()
  return c.json({
    business_name: s.business_name, business_phone: s.business_phone, size_labels: s.size_labels, hours: s.hours,
    services: q.all(`SELECT id, name, description, category, duration_min, price_p, price_m, price_g, price_on_request FROM services WHERE active = 1 ORDER BY category, name`),
  })
})
const ids = (v?: string) => (v ? v.split(',').map(Number).filter(Number.isInteger) : [])
const sz = (v: unknown) => (['P', 'M', 'G'].includes(v as string) ? (v as 'P' | 'M' | 'G') : 'P')
pub.get('/slots', c => {
  const dur = durationFor(ids(c.req.query('services')), sz(c.req.query('size')))
  const date = c.req.query('date')
  return c.json(date ? { duration: dur, slots: slotsFor(date, dur) } : { duration: dur, days: freeDays(dur, 14) })
})
function findOrCreateClient(b: any, source: string) {
  const name = String(b.name || '').trim(), phone = normPhone(b.phone)
  if (name.length < 2 || !phone || phone.length < 12) bad('Informe seu nome e um telefone com DDD.')
  const ex = q.get<{ id: number }>('SELECT id FROM clients WHERE phone = ?', phone)
  const clientId = ex?.id ?? Number(q.run('INSERT INTO clients (name, phone, wa_id, source) VALUES (?, ?, ?, ?)', name.slice(0, 80), phone, phone, source).lastInsertRowid)
  let vehicleId: number | null = null
  const plate = normPlate(b.plate), model = String(b.model || '').trim().slice(0, 60) || null
  if (plate || model) {
    const v = plate ? q.get<{ id: number }>('SELECT id FROM vehicles WHERE client_id = ? AND plate = ?', clientId, plate) : undefined
    vehicleId = v?.id ?? Number(q.run('INSERT INTO vehicles (client_id, plate, model, size) VALUES (?, ?, ?, ?)', clientId, plate, model, sz(b.size)).lastInsertRowid)
  }
  return { clientId: clientId!, vehicleId, name, phone: phone! }
}
pub.post('/register', async c => {
  limit(c, 10)
  const b = await c.req.json()
  const r = tx(() => findOrCreateClient(b, 'qr'))
  return c.json({ ok: true, id: r.clientId })
})
pub.post('/booking', async c => {
  limit(c, 10)
  const b: any = await c.req.json()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date) || !/^\d{2}:\d{2}$/.test(b.time)) bad('Escolha o dia e o horário.')
  try {
    const out = tx(() => {
      const cl = findOrCreateClient(b, 'web')
      return createAppointment({ client_id: cl.clientId, vehicle_id: cl.vehicleId, client_name: cl.name, phone: cl.phone, date: b.date, time: b.time, service_ids: (b.service_ids || []).map(Number).filter(Number.isInteger), size: sz(b.size), source: 'web', notes: String(b.notes || '').slice(0, 300) || null })
    })
    return c.json(out)
  } catch (e: any) {
    if (e instanceof HttpError) throw e
    return bad(e.message, 409)
  }
})
pub.get('/os/:token', c => {
  const o = orderFull('o.token = ?', c.req.param('token'))
  if (!o) return bad('Ordem de serviço não encontrada.', 404)
  const s = getSettings()
  return c.json({
    business_name: s.business_name, business_phone: s.business_phone, size_label: s.size_labels[o.size],
    id: o.id, status: o.status, client_name: o.client_name, plate: o.plate, model: o.model, color: o.color,
    checkin_at: o.checkin_at, checkout_at: o.checkout_at, notes: o.notes,
    subtotal: o.subtotal, discount: o.discount, surcharge: o.surcharge, total: o.total, payment_method: o.payment_method,
    items: o.items.map((i: any) => ({ name: i.name, price: i.price })),
    photos: o.photos.map((p: any) => ({ kind: p.kind, file: p.file, description: p.description })),
  })
})
