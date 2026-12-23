process.env.TZ ||= 'America/Sao_Paulo'
import fs from 'node:fs'
import path from 'node:path'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { serve } from '@hono/node-server'
import { q, tx, getSettings, setSetting, UPLOAD_DIR } from './db.ts'
import { api, orderFull } from './api.ts'
import { hashPassword } from './lib/auth.ts'
import { HttpError, bad, normPhone, normPlate, token } from './lib/util.ts'
import { createAppointment, durationFor, freeDays, slotsFor } from './lib/agenda.ts'
import { handleWebhook, verifySignature } from './lib/whatsapp.ts'

// ---------- Primeira execução ----------
if (!q.get('SELECT 1 FROM users')) {
  const email = (process.env.ADMIN_EMAIL || 'admin@haus.local').toLowerCase()
  const password = process.env.ADMIN_PASSWORD || 'haus1234'
  q.run('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)', 'Administrador', email, hashPassword(password), 'admin')
  console.log(`[haus] Administrador criado: ${email}${process.env.ADMIN_PASSWORD ? '' : ' (senha padrao haus1234 - troque no primeiro acesso)'}`)
}
if (!getSettings().calendar_key) setSetting('calendar_key', token(18))
if (!q.get('SELECT 1 FROM services')) {
  const starter: [string, string, number, number, number | null, number | null][] = [
    ['Lavagem simples', 'Lavagem', 40, 50, 60, 70],
    ['Lavagem completa', 'Lavagem', 75, 80, 100, 120],
    ['Lavagem de motor', 'Lavagem', 40, 70, 80, 90],
    ['Higienização interna', 'Interior', 180, 280, 330, 380],
    ['Hidratação de couro', 'Interior', 60, 150, 180, 200],
    ['Enceramento', 'Pintura', 60, 120, 150, 180],
    ['Polimento técnico', 'Pintura', 360, 600, 750, 900],
    ['Vitrificação de pintura', 'Pintura', 480, 1200, 1500, 1800],
  ]
  for (const s of starter) q.run('INSERT INTO services (name, category, duration_min, price_p, price_m, price_g) VALUES (?, ?, ?, ?, ?, ?)', ...s)
}

const app = new Hono()
app.onError((err, c) => {
  if (err instanceof HttpError) return c.json({ error: err.message }, err.status as 400)
  console.error(err)
  return c.json({ error: 'Algo deu errado no servidor. Tente de novo.' }, 500)
})
app.use('/api/*', bodyLimit({ maxSize: 40 * 1024 * 1024, onError: c => c.json({ error: 'Arquivo grande demais.' }, 413) }))

// ---------- Rotas publicas (cliente final) ----------
const hits = new Map<string, { n: number; until: number }>()
function limit(c: any, max: number) {
  const ip = c.req.header('x-forwarded-for')?.split(',')[0].trim() || c.env?.incoming?.socket?.remoteAddress || 'local'
  const h = hits.get(ip)
  if (!h || h.until < Date.now()) hits.set(ip, { n: 1, until: Date.now() + 3600e3 })
  else if (++h.n > max) throw new HttpError(429, 'Muitas tentativas. Tente mais tarde.')
}
const pub = new Hono()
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
app.route('/api/public', pub)

// ---------- Webhook do WhatsApp (Cloud API) ----------
app.get('/webhooks/whatsapp', c => {
  const ok = c.req.query('hub.mode') === 'subscribe' && c.req.query('hub.verify_token') === (process.env.WHATSAPP_VERIFY_TOKEN || 'haus-verify')
  return ok ? c.text(c.req.query('hub.challenge') || '') : c.text('Forbidden', 403)
})
app.post('/webhooks/whatsapp', async c => {
  const raw = await c.req.text()
  if (!verifySignature(raw, c.req.header('x-hub-signature-256'))) return c.text('Assinatura inválida', 401)
  // Responde rápido e processa em seguida: a Meta reenvia se demorar
  queueMicrotask(() => handleWebhook(JSON.parse(raw)).catch(e => console.error('[whatsapp]', e)))
  return c.text('ok')
})

// ---------- Agenda em iCalendar (assinar no Google Agenda, Apple, Outlook) ----------
app.get('/calendar.ics', c => {
  const s = getSettings()
  if (c.req.query('key') !== s.calendar_key) return c.text('Forbidden', 403)
  const rows = q.all<any>(`SELECT a.*, COALESCE(cl.name, a.client_name) AS name, v.plate, v.model FROM appointments a LEFT JOIN clients cl ON cl.id = a.client_id LEFT JOIN vehicles v ON v.id = a.vehicle_id WHERE a.status NOT IN ('cancelado', 'faltou') AND a.start_at >= date('now', '-30 days')`)
  const names = new Map(q.all<{ id: number; name: string }>('SELECT id, name FROM services').map(x => [x.id, x.name]))
  const fmt = (t: string) => t.replace(/[-:]/g, '') + '00'
  const esc = (t: string) => t.replace(/([,;\\])/g, '\\$1').replace(/\n/g, '\\n')
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Haus//Agenda//PT', `X-WR-CALNAME:${esc(s.business_name)} - Agenda`, `X-WR-TIMEZONE:${process.env.TZ}`]
  for (const a of rows) {
    const svc = JSON.parse(a.service_ids).map((i: number) => names.get(i)).filter(Boolean).join(', ')
    lines.push('BEGIN:VEVENT', `UID:haus-${a.id}@agenda`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
      `DTSTART;TZID=${process.env.TZ}:${fmt(a.start_at)}`, `DTEND;TZID=${process.env.TZ}:${fmt(a.end_at)}`,
      `SUMMARY:${esc(`${a.name || 'Cliente'}${svc ? ' - ' + svc : ''}`)}`, `DESCRIPTION:${esc([a.plate, a.model, a.notes].filter(Boolean).join(' / '))}`, 'END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return c.body(lines.join('\r\n'), 200, { 'Content-Type': 'text/calendar; charset=utf-8' })
})

app.route('/api', api)
app.all('/api/*', c => c.json({ error: 'Rota não encontrada' }, 404))

// ---------- Arquivos ----------
const MIME: Record<string, string> = { '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.pdf': 'application/pdf', '.xml': 'application/xml', '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.woff2': 'font/woff2' }
function sendFile(c: any, root: string, rel: string, cache: string) {
  const file = path.join(root, path.normalize(rel).replace(/^(\.\.[/\\])+/, ''))
  if (!file.startsWith(root) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return null
  return c.body(fs.readFileSync(file), 200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': cache })
}
app.get('/uploads/:file', c => sendFile(c, UPLOAD_DIR, path.basename(c.req.param('file') || ''), 'private, max-age=31536000, immutable') ?? c.text('Não encontrado', 404))
const DIST = path.resolve('dist')
app.get('*', c => {
  const p = c.req.path
  return sendFile(c, DIST, p, p.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache')
    ?? sendFile(c, DIST, 'index.html', 'no-cache')
    ?? c.text('Rode "npm run build" para gerar o aplicativo, ou "npm run dev" em desenvolvimento.', 404)
})

const port = Number(process.env.PORT || 3000)
serve({ fetch: app.fetch, port }, () => console.log(`[haus] no ar em http://localhost:${port}`))
