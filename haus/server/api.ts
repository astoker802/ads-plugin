import { Hono } from 'hono'
import { db, q, tx, getSettings, setSetting, round2, nowIso, DEFAULT_SETTINGS } from './db.ts'
import { atLeast, checkLoginRate, clearLoginFail, currentUser, endSession, hashPassword, noteLoginFail, requireAuth, requireRole, startSession, verifyPassword, type Env } from './lib/auth.ts'
import { addDays, bad, fold, localDate, normPhone, normPlate, parseDataUrl, removeUpload, saveDataUrl, token } from './lib/util.ts'
import { capacityMinutes, createAppointment, durationFor, freeDays, slotsFor, type Size } from './lib/agenda.ts'
import { consumeForOrder, consumptionSuggestions, serviceCost, stockCount, stockIn } from './lib/stock.ts'
import { aiEnabled, describeDamage, parseInvoiceFile, searchPrices, suggestRecipe } from './lib/ai.ts'
import { matchProducts, parseNfeXml } from './lib/nfe.ts'
import { handleMessage, waEnabled } from './lib/whatsapp.ts'

export const api = new Hono<Env>()
const body = (c: { req: { json: () => Promise<unknown> } }) => c.req.json() as Promise<any>
const id = (v?: string) => { const n = Number(v); if (!Number.isInteger(n)) bad('Identificador inválido'); return n }
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
const num = (v: unknown, def = 0) => { const n = Number(v); return Number.isFinite(n) ? n : def }
const SIZES = ['P', 'M', 'G']
const size = (v: unknown): Size => (SIZES.includes(v as string) ? (v as Size) : 'P')

// ---------- Sessão ----------
api.post('/login', async c => {
  const { email, password } = await body(c)
  const key = String(email || '').toLowerCase()
  checkLoginRate(key)
  const u = q.get<{ id: number; password_hash: string; active: number }>('SELECT id, password_hash, active FROM users WHERE email = ?', key)
  if (!u || !u.active || !verifyPassword(String(password || ''), u.password_hash)) { noteLoginFail(key); return bad('E-mail ou senha incorretos.', 401) }
  clearLoginFail(key)
  startSession(c, u.id)
  return c.json({ ok: true })
})
api.post('/logout', c => { endSession(c); return c.json({ ok: true }) })
api.get('/me', c => {
  const user = currentUser(c)
  const s = getSettings()
  return c.json({ user: user ?? null, business_name: s.business_name, features: { ai: aiEnabled(), whatsapp: waEnabled() } })
})

api.use('*', requireAuth)

// ---------- Configurações e usuários ----------
api.get('/settings', c => c.json(getSettings()))
api.put('/settings', requireRole('admin'), async c => {
  const b = await body(c)
  for (const k of Object.keys(DEFAULT_SETTINGS)) if (k in b) setSetting(k, b[k])
  return c.json(getSettings())
})
api.get('/users', c => c.json(q.all(`SELECT id, name, email, role, active FROM users ORDER BY active DESC, name`)))
api.post('/users', requireRole('admin'), async c => {
  const b = await body(c)
  if (!str(b.name) || !str(b.email) || String(b.password || '').length < 6) bad('Informe nome, e-mail e uma senha de pelo menos 6 caracteres.')
  if (q.get('SELECT 1 FROM users WHERE email = ?', b.email.toLowerCase())) bad('Já existe um usuário com este e-mail.')
  const r = q.run('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)', b.name.trim(), b.email.toLowerCase().trim(), hashPassword(b.password), ['admin', 'gerente', 'usuario'].includes(b.role) ? b.role : 'usuario')
  return c.json({ id: r.lastInsertRowid })
})
api.put('/users/:id', requireRole('admin'), async c => {
  const uid = id(c.req.param('id')), b = await body(c), me = c.get('user')
  const u = q.get<{ role: string }>('SELECT role FROM users WHERE id = ?', uid) ?? bad('Usuário não encontrado', 404)
  const role = ['admin', 'gerente', 'usuario'].includes(b.role) ? b.role : u.role
  const active = b.active === undefined ? 1 : b.active ? 1 : 0
  if (uid === me.id && (role !== 'admin' || !active)) bad('Você não pode remover o proprio acesso de administrador.')
  q.run('UPDATE users SET name = COALESCE(?, name), email = COALESCE(?, email), role = ?, active = ? WHERE id = ?', str(b.name), str(b.email)?.toLowerCase() ?? null, role, active, uid)
  if (b.password) {
    if (String(b.password).length < 6) bad('A senha precisa de pelo menos 6 caracteres.')
    q.run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(b.password), uid)
    q.run('DELETE FROM sessions WHERE user_id = ? ', uid)
  }
  if (!active) q.run('DELETE FROM sessions WHERE user_id = ?', uid)
  return c.json({ ok: true })
})
api.put('/me/password', async c => {
  const b = await body(c), me = c.get('user')
  const u = q.get<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = ?', me.id)!
  if (!verifyPassword(String(b.current || ''), u.password_hash)) bad('A senha atual não confere.')
  if (String(b.password || '').length < 6) bad('A nova senha precisa de pelo menos 6 caracteres.')
  q.run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(b.password), me.id)
  return c.json({ ok: true })
})

// ---------- Clientes e veículos ----------
const clientRow = `c.id, c.name, c.phone, c.notes, c.source, c.created_at`
function clientsWithVehicles(rows: any[]) {
  if (!rows.length) return rows
  const vs = q.all(`SELECT * FROM vehicles WHERE client_id IN (${rows.map(() => '?').join(',')})`, ...rows.map(r => r.id))
  return rows.map(r => ({ ...r, vehicles: vs.filter(v => v.client_id === r.id) }))
}
api.get('/clients', c => {
  const term = (c.req.query('q') || '').trim()
  if (!term) return c.json(clientsWithVehicles(q.all(`SELECT ${clientRow} FROM clients c ORDER BY c.id DESC LIMIT 50`)))
  const digits = term.replace(/\D/g, ''), plate = normPlate(term) || '', like = `%${term}%`
  const rows = q.all(
    `SELECT DISTINCT ${clientRow} FROM clients c LEFT JOIN vehicles v ON v.client_id = c.id
     WHERE c.name LIKE ? COLLATE NOCASE OR (? != '' AND c.phone LIKE ?) OR (? != '' AND v.plate LIKE ?) OR v.model LIKE ? COLLATE NOCASE
     ORDER BY c.name LIMIT 30`, like, digits, `%${digits}%`, plate, `%${plate}%`, like)
  return c.json(clientsWithVehicles(rows))
})
/** Cadastros que acabaram de chegar por QR ou WhatsApp, para o atalho do check-in. */
api.get('/clients/recent', c => {
  const since = new Date(Date.now() - 30 * 60e3).toISOString().slice(0, 19).replace('T', ' ')
  const fresh = clientsWithVehicles(q.all(`SELECT ${clientRow} FROM clients c WHERE c.source IN ('qr', 'whatsapp') AND c.created_at >= ? ORDER BY c.id DESC LIMIT 5`, since))
  const wa = q.all(`SELECT wa_id, name, last_message, last_at, client_id FROM wa_contacts ORDER BY last_at DESC LIMIT 8`)
  return c.json({ fresh, whatsapp: wa })
})
function saveVehicle(clientId: number, v: any) {
  const plate = normPlate(v?.plate), model = str(v?.model)
  if (!plate && !model) return null
  if (plate) {
    const ex = q.get<{ id: number }>('SELECT id FROM vehicles WHERE client_id = ? AND plate = ?', clientId, plate)
    if (ex) return ex.id
  }
  return Number(q.run('INSERT INTO vehicles (client_id, plate, model, color, size) VALUES (?, ?, ?, ?, ?)', clientId, plate, model, str(v.color), size(v.size)).lastInsertRowid)
}
api.post('/clients', async c => {
  const b = await body(c)
  if (!str(b.name)) bad('Informe o nome do cliente.')
  const phone = normPhone(b.phone)
  if (phone) {
    const ex = q.get<{ id: number; name: string }>('SELECT id, name FROM clients WHERE phone = ?', phone)
    if (ex) return c.json({ error: `Este telefone já está no cadastro de ${ex.name}.`, existing_id: ex.id }, 409)
  }
  const out = tx(() => {
    const cid = Number(q.run('INSERT INTO clients (name, phone, wa_id, notes, source) VALUES (?, ?, ?, ?, ?)', b.name.trim(), phone, str(b.wa_id) ?? phone, str(b.notes), str(b.source) ?? 'app').lastInsertRowid)
    const vid = saveVehicle(cid, b.vehicle)
    if (b.wa_id) q.run('UPDATE wa_contacts SET client_id = ? WHERE wa_id = ?', cid, b.wa_id)
    return { id: cid, vehicle_id: vid }
  })
  return c.json(out)
})
api.get('/clients/:id', c => {
  const cid = id(c.req.param('id'))
  const cl = q.get(`SELECT ${clientRow} FROM clients c WHERE c.id = ?`, cid) ?? bad('Cliente não encontrado', 404)
  const orders = q.all(`SELECT o.id, o.status, o.checkin_at, o.checkout_at, o.total, v.plate, v.model,
    (SELECT group_concat(name, ', ') FROM order_items WHERE order_id = o.id) AS services
    FROM orders o LEFT JOIN vehicles v ON v.id = o.vehicle_id WHERE o.client_id = ? ORDER BY o.id DESC LIMIT 50`, cid)
  return c.json({ ...clientsWithVehicles([cl])[0], orders })
})
api.put('/clients/:id', async c => {
  const cid = id(c.req.param('id')), b = await body(c)
  if (!str(b.name)) bad('Informe o nome do cliente.')
  const phone = normPhone(b.phone)
  if (phone && q.get('SELECT 1 FROM clients WHERE phone = ? AND id != ?', phone, cid)) bad('Este telefone já pertence a outro cliente.', 409)
  q.run('UPDATE clients SET name = ?, phone = ?, notes = ? WHERE id = ?', b.name.trim(), phone, str(b.notes), cid)
  return c.json({ ok: true })
})
api.delete('/clients/:id', requireRole('gerente'), c => {
  const cid = id(c.req.param('id'))
  if (q.get('SELECT 1 FROM orders WHERE client_id = ?', cid)) bad('Este cliente tem ordens de serviço e não pode ser excluido.')
  q.run('DELETE FROM clients WHERE id = ?', cid)
  return c.json({ ok: true })
})
api.post('/clients/:id/vehicles', async c => {
  const cid = id(c.req.param('id')), b = await body(c)
  const vid = saveVehicle(cid, b) ?? bad('Informe a placa ou o modelo.')
  return c.json({ id: vid })
})
api.put('/vehicles/:id', async c => {
  const b = await body(c)
  q.run('UPDATE vehicles SET plate = ?, model = ?, color = ?, size = ? WHERE id = ?', normPlate(b.plate), str(b.model), str(b.color), size(b.size), id(c.req.param('id')))
  return c.json({ ok: true })
})
api.delete('/vehicles/:id', c => {
  const vid = id(c.req.param('id'))
  if (q.get('SELECT 1 FROM orders WHERE vehicle_id = ?', vid)) bad('Este veículo já tem ordens de serviço e não pode ser excluido.')
  q.run('DELETE FROM vehicles WHERE id = ?', vid)
  return c.json({ ok: true })
})

// ---------- Serviços ----------
function serviceList(all = false) {
  const rows = q.all(`SELECT * FROM services ${all ? '' : 'WHERE active = 1'} ORDER BY active DESC, category, name`)
  const recipes = q.all(`SELECT sp.service_id, sp.product_id, sp.qty, p.name, p.unit, p.avg_cost FROM service_products sp JOIN products p ON p.id = sp.product_id`)
  return rows.map(s => {
    const recipe = recipes.filter(r => r.service_id === s.id)
    return { ...s, recipe, cost: round2(recipe.reduce((a, r) => a + r.qty * r.avg_cost, 0)) }
  })
}
api.get('/services', c => c.json(serviceList(c.req.query('all') === '1')))
function saveService(b: any, sid?: number) {
  if (!str(b.name)) bad('Informe o nome do serviço.')
  const opt = (v: unknown) => (v === null || v === '' || v === undefined ? null : num(v))
  const vals = [b.name.trim(), str(b.description), str(b.category), Math.max(5, Math.round(num(b.duration_min, 60))), num(b.price_p), opt(b.price_m), opt(b.price_g), b.price_on_request ? 1 : 0, b.active === false || b.active === 0 ? 0 : 1]
  return tx(() => {
    if (sid) q.run('UPDATE services SET name = ?, description = ?, category = ?, duration_min = ?, price_p = ?, price_m = ?, price_g = ?, price_on_request = ?, active = ? WHERE id = ?', ...vals, sid)
    else sid = Number(q.run('INSERT INTO services (name, description, category, duration_min, price_p, price_m, price_g, price_on_request, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', ...vals).lastInsertRowid)
    if (Array.isArray(b.recipe)) {
      q.run('DELETE FROM service_products WHERE service_id = ?', sid)
      for (const r of b.recipe) if (num(r.qty) > 0) q.run('INSERT OR REPLACE INTO service_products (service_id, product_id, qty) VALUES (?, ?, ?)', sid, num(r.product_id), num(r.qty))
    }
    return sid
  })
}
api.post('/services', requireRole('gerente'), async c => c.json({ id: saveService(await body(c)) }))
api.put('/services/:id', requireRole('gerente'), async c => c.json({ id: saveService(await body(c), id(c.req.param('id'))) }))
api.get('/services/:id/suggestions', requireRole('gerente'), c => c.json(consumptionSuggestions(id(c.req.param('id')))))
api.post('/services/:id/suggest-recipe', requireRole('gerente'), async c => {
  const s = q.get<{ name: string; description: string | null }>('SELECT name, description FROM services WHERE id = ?', id(c.req.param('id'))) ?? bad('Serviço não encontrado', 404)
  const products = q.all<{ id: number; name: string; unit: string; avg_cost: number }>(`SELECT id, name || COALESCE(' ' || brand, '') AS name, unit, avg_cost FROM products WHERE active = 1`)
  if (!products.length) bad('Cadastre os produtos (ou envie uma nota de compra) antes de pedir a sugestão.')
  const items = await suggestRecipe(s, products)
  return c.json(items.map(i => { const p = products.find(p => p.id === i.product_id)!; return { ...i, name: p.name, unit: p.unit, avg_cost: p.avg_cost } }))
})

// ---------- Produtos e estoque ----------
api.get('/products', c => {
  const since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 19).replace('T', ' ')
  const rows = q.all(
    `SELECT p.*, COALESCE((SELECT -SUM(qty) FROM stock_moves WHERE product_id = p.id AND type = 'consumo' AND created_at >= ?), 0) AS used_30d,
      (SELECT COUNT(*) FROM service_products WHERE product_id = p.id) AS services_count
     FROM products p WHERE p.active = 1 ORDER BY p.name`, since)
  return c.json(rows.map(p => ({ ...p, stock_value: round2(Math.max(p.stock_qty, 0) * p.avg_cost), days_left: p.used_30d > 0 ? Math.max(0, Math.round(p.stock_qty / (p.used_30d / 30))) : null, low: p.stock_qty <= p.min_stock })))
})
function saveProduct(b: any, pid?: number) {
  if (!str(b.name)) bad('Informe o nome do produto.')
  const unit = ['ml', 'g', 'un'].includes(b.unit) ? b.unit : 'ml'
  if (pid) { q.run('UPDATE products SET name = ?, brand = ?, unit = ?, min_stock = ?, search_term = ? WHERE id = ?', b.name.trim(), str(b.brand), unit, num(b.min_stock), str(b.search_term), pid); return pid }
  return Number(q.run('INSERT INTO products (name, brand, unit, min_stock, search_term) VALUES (?, ?, ?, ?, ?)', b.name.trim(), str(b.brand), unit, num(b.min_stock), str(b.search_term)).lastInsertRowid)
}
api.post('/products', requireRole('gerente'), async c => c.json({ id: saveProduct(await body(c)) }))
api.put('/products/:id', requireRole('gerente'), async c => c.json({ id: saveProduct(await body(c), id(c.req.param('id'))) }))
api.delete('/products/:id', requireRole('gerente'), c => { q.run('UPDATE products SET active = 0 WHERE id = ?', id(c.req.param('id'))); return c.json({ ok: true }) })
api.get('/products/:id', c => {
  const pid = id(c.req.param('id'))
  const p = q.get('SELECT * FROM products WHERE id = ?', pid) ?? bad('Produto não encontrado', 404)
  const moves = q.all('SELECT id, type, qty, unit_cost, ref_type, ref_id, note, created_at FROM stock_moves WHERE product_id = ? ORDER BY id DESC LIMIT 60', pid)
  const services = q.all('SELECT s.id, s.name, sp.qty FROM service_products sp JOIN services s ON s.id = sp.service_id WHERE sp.product_id = ?', pid)
  const purchases = q.all(`SELECT pu.date, pu.supplier, pi.qty, pi.unit_cost, pi.total FROM purchase_items pi JOIN purchases pu ON pu.id = pi.purchase_id WHERE pi.product_id = ? ORDER BY pu.date DESC LIMIT 12`, pid)
  return c.json({ ...p, moves, services, purchases })
})
api.post('/products/:id/count', async c => {
  const b = await body(c)
  if (num(b.qty, -1) < 0) bad('Informe a quantidade contada.')
  tx(() => stockCount(id(c.req.param('id')), num(b.qty), str(b.note) ?? `Contagem por ${c.get('user').name}`))
  return c.json({ ok: true })
})
api.get('/products/:id/prices', requireRole('gerente'), async c => {
  const p = q.get<{ name: string; brand: string | null; search_term: string | null }>('SELECT name, brand, search_term FROM products WHERE id = ?', id(c.req.param('id'))) ?? bad('Produto não encontrado', 404)
  const term = p.search_term || [p.name, p.brand].filter(Boolean).join(' ')
  const e = encodeURIComponent(term)
  const links = [
    { store: 'Mercado Livre', url: `https://lista.mercadolivre.com.br/${e.replace(/%20/g, '-')}_OrderId_PRICE_NoIndex_True` },
    { store: 'Google Shopping', url: `https://www.google.com/search?tbm=shop&q=${e}&tbs=p_ord:p` },
    { store: 'Amazon', url: `https://www.amazon.com.br/s?k=${e}&s=price-asc-rank` },
    { store: 'Shopee', url: `https://shopee.com.br/search?keyword=${e}&order=asc&sortBy=price` },
  ]
  const offers = c.req.query('ai') === '1' ? await searchPrices(term) : []
  return c.json({ term, links, offers })
})

// ---------- Compras (notas) ----------
api.get('/purchases', requireRole('gerente'), c => {
  const rows = q.all(`SELECT p.*, (SELECT COUNT(*) FROM purchase_items WHERE purchase_id = p.id) AS items_count FROM purchases p ORDER BY p.date DESC, p.id DESC LIMIT 100`)
  return c.json(rows)
})
api.get('/purchases/:id', requireRole('gerente'), c => {
  const pid = id(c.req.param('id'))
  const p = q.get('SELECT * FROM purchases WHERE id = ?', pid) ?? bad('Compra não encontrada', 404)
  return c.json({ ...p, items: q.all('SELECT pi.*, pr.name AS product_name, pr.unit FROM purchase_items pi LEFT JOIN products pr ON pr.id = pi.product_id WHERE pi.purchase_id = ?', pid) })
})
/** Le a nota (XML da NF-e, PDF ou foto) e devolve um rascunho para conferência. Nada e gravado aqui. */
api.post('/purchases/parse', requireRole('gerente'), async c => {
  const { file } = await body(c)
  const f = parseDataUrl(file)
  const isXml = f.mime.includes('xml') || f.buffer.subarray(0, 200).toString().includes('<?xml') || f.buffer.subarray(0, 200).toString().includes('<nfeProc')
  let draft
  if (isXml) { try { draft = parseNfeXml(f.buffer.toString('utf8')) } catch (e: any) { bad(e.message) } }
  else draft = await parseInvoiceFile(f.mime, f.base64)
  return c.json({ ...matchProducts(draft!), source: isXml ? 'xml' : 'ia' })
})
api.post('/purchases', requireRole('gerente'), async c => {
  const b = await body(c)
  const items: any[] = Array.isArray(b.items) ? b.items.filter((i: any) => num(i.total) > 0 || num(i.quantity) > 0) : []
  if (!items.length) bad('Inclua pelo menos um item.')
  const file = b.file ? saveDataUrl(b.file) : null
  const pid = tx(() => {
    const total = round2(num(b.total) || items.reduce((a, i) => a + num(i.total), 0))
    const purchaseId = Number(q.run('INSERT INTO purchases (supplier, date, total, invoice_number, file_path, source, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
      str(b.supplier), str(b.date) ?? localDate(new Date()), total, str(b.invoice_number), file, str(b.source) ?? 'manual', c.get('user').id).lastInsertRowid)
    for (const it of items) {
      let productId: number | null = it.product_id ? num(it.product_id) : null
      const unit = ['ml', 'g', 'un'].includes(it.unit) ? it.unit : 'un'
      if (!productId && it.stock !== false) productId = saveProduct({ name: str(it.product_name) ?? it.description, unit })
      const qty = num(it.quantity, 1) * num(it.pack_size, 1)
      const unitCost = qty > 0 ? num(it.total) / qty : 0
      q.run('INSERT INTO purchase_items (purchase_id, product_id, description, qty, unit_cost, total) VALUES (?, ?, ?, ?, ?, ?)', purchaseId, productId, str(it.description), qty, unitCost, num(it.total))
      if (productId) stockIn(productId, qty, unitCost, 'compra', purchaseId, str(b.supplier) ?? undefined)
    }
    return purchaseId
  })
  return c.json({ id: pid })
})
api.delete('/purchases/:id', requireRole('admin'), c => {
  const pid = id(c.req.param('id'))
  const p = q.get<{ file_path: string | null }>('SELECT file_path FROM purchases WHERE id = ?', pid) ?? bad('Compra não encontrada', 404)
  tx(() => {
    for (const it of q.all<{ product_id: number | null; qty: number }>('SELECT product_id, qty FROM purchase_items WHERE purchase_id = ?', pid)) {
      if (!it.product_id) continue
      q.run('UPDATE products SET stock_qty = stock_qty - ? WHERE id = ?', it.qty, it.product_id)
      q.run(`INSERT INTO stock_moves (product_id, type, qty, note) VALUES (?, 'estorno', ?, 'Compra excluida')`, it.product_id, -it.qty)
    }
    q.run('DELETE FROM purchases WHERE id = ?', pid)
  })
  if (p.file_path) removeUpload(p.file_path)
  return c.json({ ok: true })
})

// ---------- Despesas ----------
api.get('/expenses', requireRole('gerente'), c => {
  const from = c.req.query('from') || addDays(localDate(new Date()), -30), to = c.req.query('to') || localDate(new Date())
  return c.json(q.all('SELECT e.*, u.name AS user_name FROM expenses e LEFT JOIN users u ON u.id = e.created_by WHERE e.date BETWEEN ? AND ? ORDER BY e.date DESC, e.id DESC', from, to))
})
api.post('/expenses', requireRole('gerente'), async c => {
  const b = await body(c)
  if (num(b.amount) <= 0 || !str(b.category)) bad('Informe a categoria e o valor.')
  const r = q.run('INSERT INTO expenses (date, category, description, amount, created_by) VALUES (?, ?, ?, ?, ?)', str(b.date) ?? localDate(new Date()), b.category, str(b.description), round2(num(b.amount)), c.get('user').id)
  return c.json({ id: r.lastInsertRowid })
})
api.put('/expenses/:id', requireRole('gerente'), async c => {
  const b = await body(c)
  if (num(b.amount) <= 0 || !str(b.category)) bad('Informe a categoria e o valor.')
  q.run('UPDATE expenses SET date = ?, category = ?, description = ?, amount = ? WHERE id = ?', str(b.date) ?? localDate(new Date()), b.category, str(b.description), round2(num(b.amount)), id(c.req.param('id')))
  return c.json({ ok: true })
})
api.delete('/expenses/:id', requireRole('gerente'), c => { q.run('DELETE FROM expenses WHERE id = ?', id(c.req.param('id'))); return c.json({ ok: true }) })

// ---------- Agenda ----------
const parseIds = (v?: string) => (v ? v.split(',').map(Number).filter(Number.isInteger) : [])
api.get('/availability', c => {
  const dur = durationFor(parseIds(c.req.query('services')), size(c.req.query('size')))
  const date = c.req.query('date')
  const ignore = c.req.query('ignore') ? Number(c.req.query('ignore')) : undefined
  return c.json(date ? { duration: dur, slots: slotsFor(date, dur, ignore) } : { duration: dur, days: freeDays(dur, 14) })
})
api.get('/appointments', c => {
  const from = c.req.query('from') || localDate(new Date()), to = c.req.query('to') || from
  const rows = q.all(
    `SELECT a.*, COALESCE(cl.name, a.client_name) AS name, COALESCE(cl.phone, a.phone) AS client_phone, v.plate, v.model, v.color
     FROM appointments a LEFT JOIN clients cl ON cl.id = a.client_id LEFT JOIN vehicles v ON v.id = a.vehicle_id
     WHERE substr(a.start_at, 1, 10) BETWEEN ? AND ? ORDER BY a.start_at`, from, to)
  const names = new Map(q.all<{ id: number; name: string }>('SELECT id, name FROM services').map(s => [s.id, s.name]))
  return c.json(rows.map(a => ({ ...a, service_ids: JSON.parse(a.service_ids), services: JSON.parse(a.service_ids).map((i: number) => names.get(i)).filter(Boolean) })))
})
api.get('/appointments/:id', c => {
  const a = q.get<any>('SELECT * FROM appointments WHERE id = ?', id(c.req.param('id'))) ?? bad('Agendamento não encontrado', 404)
  return c.json({ ...a, service_ids: JSON.parse(a.service_ids) })
})
api.post('/appointments', async c => {
  const b = await body(c)
  if (!b.client_id && !str(b.client_name)) bad('Informe o cliente.')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date) || !/^\d{2}:\d{2}$/.test(b.time)) bad('Escolha o dia e o horário.')
  try {
    return c.json(tx(() => createAppointment({ client_id: b.client_id, vehicle_id: b.vehicle_id, client_name: str(b.client_name), phone: normPhone(b.phone), date: b.date, time: b.time, service_ids: (b.service_ids || []).map(Number), size: size(b.size), notes: str(b.notes) })))
  } catch (e: any) { return bad(e.message, 409) }
})
api.put('/appointments/:id', async c => {
  const aid = id(c.req.param('id')), b = await body(c)
  const a = q.get<any>('SELECT * FROM appointments WHERE id = ?', aid) ?? bad('Agendamento não encontrado', 404)
  if (b.status) {
    if (!['agendado', 'confirmado', 'cancelado', 'faltou', 'concluido'].includes(b.status)) bad('Situação inválida')
    q.run('UPDATE appointments SET status = ? WHERE id = ?', b.status, aid)
  }
  if (b.date && b.time) {
    const ids = (b.service_ids ?? JSON.parse(a.service_ids)).map(Number), sz = size(b.size ?? a.size)
    const dur = durationFor(ids, sz)
    if (!slotsFor(b.date, dur, aid).includes(b.time)) bad('Esse horário não esta livre.', 409)
    const [h, m] = b.time.split(':').map(Number), end = h * 60 + m + dur
    q.run('UPDATE appointments SET start_at = ?, end_at = ?, service_ids = ?, size = ?, notes = ? WHERE id = ?', `${b.date}T${b.time}`, `${b.date}T${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`, JSON.stringify(ids), sz, str(b.notes) ?? a.notes, aid)
  }
  return c.json({ ok: true })
})

// ---------- Ordens de serviço ----------
const priceFor = (s: any, sz: Size) => (sz === 'G' ? s.price_g ?? s.price_m ?? s.price_p : sz === 'M' ? s.price_m ?? s.price_p : s.price_p)
function recalc(orderId: number) {
  const o = q.get<{ discount: number; surcharge: number }>('SELECT discount, surcharge FROM orders WHERE id = ?', orderId)!
  const sub = q.get<{ s: number }>('SELECT COALESCE(SUM(price), 0) AS s FROM order_items WHERE order_id = ?', orderId)!.s
  q.run('UPDATE orders SET subtotal = ?, total = ? WHERE id = ?', round2(sub), round2(Math.max(0, sub - o.discount + o.surcharge)), orderId)
}
export function orderFull(where: string, param: unknown) {
  const o = q.get<any>(
    `SELECT o.*, c.name AS client_name, c.phone AS client_phone, v.plate, v.model, v.color,
       ui.name AS checkin_by_name, uo.name AS checkout_by_name, ua.name AS assigned_name
     FROM orders o JOIN clients c ON c.id = o.client_id LEFT JOIN vehicles v ON v.id = o.vehicle_id
     LEFT JOIN users ui ON ui.id = o.checkin_by LEFT JOIN users uo ON uo.id = o.checkout_by LEFT JOIN users ua ON ua.id = o.assigned_to
     WHERE ${where}`, param)
  if (!o) return null
  o.items = q.all('SELECT i.*, u.name AS done_by_name FROM order_items i LEFT JOIN users u ON u.id = i.done_by WHERE i.order_id = ? ORDER BY i.id', o.id)
  o.photos = q.all('SELECT id, kind, file, description, created_at FROM order_photos WHERE order_id = ? ORDER BY id', o.id)
  return o
}
function addItems(orderId: number, sz: Size, serviceIds: number[], extras: any[], overrides: Record<string, number> = {}) {
  const factor = getSettings().size_factor[sz] ?? 1
  for (const sid of serviceIds) {
    const s = q.get<any>('SELECT * FROM services WHERE id = ?', sid)
    if (!s) continue
    const price = overrides[sid] !== undefined ? num(overrides[sid]) : priceFor(s, sz)
    q.run('INSERT INTO order_items (order_id, service_id, name, price, duration_min) VALUES (?, ?, ?, ?, ?)', orderId, sid, s.name, round2(price), Math.round(s.duration_min * factor))
  }
  for (const e of extras) if (str(e?.name)) q.run('INSERT INTO order_items (order_id, name, price, duration_min) VALUES (?, ?, ?, ?)', orderId, e.name.trim(), round2(num(e.price)), Math.round(num(e.duration_min)))
}
function addPhotos(orderId: number, photos: any[]) {
  for (const p of photos || []) {
    if (!['antes', 'avaria', 'depois'].includes(p.kind) || !p.data) continue
    q.run('INSERT INTO order_photos (order_id, kind, file, description) VALUES (?, ?, ?, ?)', orderId, p.kind, saveDataUrl(p.data), str(p.description))
  }
}
/** Só gerente ou admin mudam preço de tabela; serviço "sob consulta" qualquer perfil define. */
function allowedOverrides(c: any, overrides: Record<string, number> | undefined, serviceIds: number[]) {
  if (!overrides) return {}
  if (atLeast(c.get('user'), 'gerente')) return overrides
  const out: Record<string, number> = {}
  for (const sid of serviceIds) {
    const s = q.get<{ price_on_request: number }>('SELECT price_on_request FROM services WHERE id = ?', sid)
    if (s?.price_on_request && overrides[sid] !== undefined) out[sid] = overrides[sid]
  }
  return out
}

api.get('/orders', c => {
  const status = c.req.query('status'), date = c.req.query('date'), term = c.req.query('q')
  let where = '1 = 1'; const p: unknown[] = []
  if (status === 'abertas') where += ` AND o.status IN ('aguardando', 'em_andamento', 'pronto')`
  else if (status) { where += ' AND o.status = ?'; p.push(status) }
  if (date) { where += ' AND substr(o.checkin_at, 1, 10) = ?'; p.push(date) }
  if (term) {
    // Busca por nome, telefone, placa ou número da ordem
    const digits = term.replace(/\D/g, '')
    where += ` AND (c.name LIKE ? COLLATE NOCASE OR v.plate LIKE ? OR v.model LIKE ? COLLATE NOCASE OR (? != '' AND c.phone LIKE ?) OR o.id = ?)`
    p.push(`%${term}%`, `%${normPlate(term) || term}%`, `%${term}%`, digits.length >= 4 ? digits : '', `%${digits}%`, Number(term) || -1)
  }
  const rows = q.all(
    `SELECT o.id, o.status, o.size, o.checkin_at, o.started_at, o.finished_at, o.checkout_at, o.total, o.assigned_to,
       c.name AS client_name, v.plate, v.model, ua.name AS assigned_name,
       (SELECT group_concat(name, ', ') FROM order_items WHERE order_id = o.id) AS services,
       (SELECT COALESCE(SUM(duration_min), 0) FROM order_items WHERE order_id = o.id) AS planned_min
     FROM orders o JOIN clients c ON c.id = o.client_id LEFT JOIN vehicles v ON v.id = o.vehicle_id LEFT JOIN users ua ON ua.id = o.assigned_to
     WHERE ${where} ORDER BY o.id DESC LIMIT 100`, ...p)
  return c.json(rows)
})
api.post('/orders', async c => {
  const b = await body(c), me = c.get('user')
  if (!b.client_id) bad('Escolha o cliente.')
  const serviceIds: number[] = (b.service_ids || []).map(Number)
  const extras: any[] = b.extras || []
  if (!serviceIds.length && !extras.length) bad('Escolha pelo menos um serviço.')
  const orderId = tx(() => {
    const oid = Number(q.run(
      // O check-in é feito quando o serviço começa: a ordem já nasce em andamento
      `INSERT INTO orders (token, client_id, vehicle_id, size, status, checkin_at, started_at, checkin_by, assigned_to, notes, appointment_id) VALUES (?, ?, ?, ?, 'em_andamento', ?, ?, ?, ?, ?, ?)`,
      token(), num(b.client_id), b.vehicle_id ? num(b.vehicle_id) : null, size(b.size), nowIso(), nowIso(), me.id, b.assigned_to ? num(b.assigned_to) : me.id, str(b.notes), b.appointment_id ? num(b.appointment_id) : null).lastInsertRowid)
    addItems(oid, size(b.size), serviceIds, extras, allowedOverrides(c, b.price_overrides, serviceIds))
    addPhotos(oid, b.photos)
    if (b.vehicle_id) q.run('UPDATE vehicles SET size = ? WHERE id = ?', size(b.size), num(b.vehicle_id))
    if (b.appointment_id) q.run(`UPDATE appointments SET status = 'confirmado', order_id = ? WHERE id = ?`, oid, num(b.appointment_id))
    recalc(oid)
    return oid
  })
  return c.json({ id: orderId })
})
api.get('/orders/:id', c => c.json(orderFull('o.id = ?', id(c.req.param('id'))) ?? bad('Ordem de serviço não encontrada', 404)))
const openOrder = (oid: number) => {
  const o = q.get<any>('SELECT * FROM orders WHERE id = ?', oid) ?? bad('Ordem de serviço não encontrada', 404)
  if (['entregue', 'cancelado'].includes(o.status)) bad('Esta ordem de serviço já foi encerrada.')
  return o
}
api.put('/orders/:id', async c => {
  const oid = id(c.req.param('id')), b = await body(c)
  openOrder(oid)
  q.run('UPDATE orders SET notes = ?, assigned_to = ? WHERE id = ?', str(b.notes), b.assigned_to ? num(b.assigned_to) : null, oid)
  return c.json({ ok: true })
})
api.post('/orders/:id/items', async c => {
  const oid = id(c.req.param('id')), b = await body(c), o = openOrder(oid)
  const ids = (b.service_ids || []).map(Number)
  tx(() => {
    addItems(oid, o.size, ids, b.extras || [], allowedOverrides(c, b.price_overrides, ids))
    if (o.status === 'pronto') q.run(`UPDATE orders SET status = 'em_andamento', finished_at = NULL WHERE id = ?`, oid)
    recalc(oid)
  })
  return c.json({ ok: true })
})
api.put('/orders/:id/items/:item', async c => {
  const oid = id(c.req.param('id')), iid = id(c.req.param('item')), b = await body(c), me = c.get('user')
  openOrder(oid)
  const it = q.get<any>('SELECT * FROM order_items WHERE id = ? AND order_id = ?', iid, oid) ?? bad('Item não encontrado', 404)
  tx(() => {
    if (b.action === 'start' && !it.started_at) {
      q.run('UPDATE order_items SET started_at = ?, done_by = ? WHERE id = ?', nowIso(), me.id, iid)
      q.run(`UPDATE orders SET status = 'em_andamento', started_at = COALESCE(started_at, ?), assigned_to = COALESCE(assigned_to, ?) WHERE id = ?`, nowIso(), me.id, oid)
    }
    if (b.action === 'finish' && !it.finished_at) {
      // Tempo da tarefa: conta desde a tarefa anterior concluída (ou desde o início da ordem)
      const prev = q.get<{ t: string | null }>('SELECT MAX(finished_at) AS t FROM order_items WHERE order_id = ? AND id <> ? AND finished_at IS NOT NULL', oid, iid)?.t
      const o = q.get<any>('SELECT started_at, checkin_at FROM orders WHERE id = ?', oid)
      q.run('UPDATE order_items SET started_at = ?, finished_at = ?, done_by = ? WHERE id = ?', prev || o.started_at || o.checkin_at, nowIso(), me.id, iid)
      q.run(`UPDATE orders SET started_at = COALESCE(started_at, ?) WHERE id = ?`, nowIso(), oid)
      if (!q.get('SELECT 1 FROM order_items WHERE order_id = ? AND finished_at IS NULL', oid)) q.run(`UPDATE orders SET status = 'pronto', finished_at = ? WHERE id = ?`, nowIso(), oid)
      else q.run(`UPDATE orders SET status = 'em_andamento' WHERE id = ?`, oid)
    }
    if (b.action === 'reopen') {
      q.run('UPDATE order_items SET finished_at = NULL WHERE id = ?', iid)
      q.run(`UPDATE orders SET status = 'em_andamento', finished_at = NULL WHERE id = ?`, oid)
    }
    if (b.price !== undefined) {
      if (!atLeast(me, 'gerente')) bad('Seu perfil não pode alterar preços.', 403)
      q.run('UPDATE order_items SET price = ? WHERE id = ?', round2(Math.max(0, num(b.price))), iid)
      recalc(oid)
    }
  })
  return c.json({ ok: true })
})
api.delete('/orders/:id/items/:item', c => {
  const oid = id(c.req.param('id'))
  openOrder(oid)
  if (q.get<{ n: number }>('SELECT COUNT(*) AS n FROM order_items WHERE order_id = ?', oid)!.n <= 1) bad('A ordem precisa de pelo menos um serviço.')
  tx(() => { q.run('DELETE FROM order_items WHERE id = ? AND order_id = ?', id(c.req.param('item')), oid); recalc(oid) })
  return c.json({ ok: true })
})
api.post('/orders/:id/status', async c => {
  const oid = id(c.req.param('id')), { status } = await body(c), me = c.get('user'), o = openOrder(oid)
  tx(() => {
    if (status === 'em_andamento') {
      q.run(`UPDATE orders SET status = 'em_andamento', started_at = COALESCE(started_at, ?), finished_at = NULL, assigned_to = COALESCE(assigned_to, ?) WHERE id = ?`, nowIso(), me.id, oid)
    } else if (status === 'pronto') {
      q.run(`UPDATE order_items SET finished_at = ?, done_by = COALESCE(done_by, ?) WHERE order_id = ? AND finished_at IS NULL`, nowIso(), me.id, oid)
      q.run(`UPDATE orders SET status = 'pronto', started_at = COALESCE(started_at, checkin_at), finished_at = ? WHERE id = ?`, nowIso(), oid)
    } else if (status === 'cancelado') {
      if (!atLeast(me, 'gerente')) bad('Só gerente ou administrador cancelam uma ordem.', 403)
      q.run(`UPDATE orders SET status = 'cancelado', checkout_at = ? WHERE id = ?`, nowIso(), oid)
      if (o.appointment_id) q.run(`UPDATE appointments SET status = 'cancelado' WHERE id = ?`, o.appointment_id)
    } else bad('Situação inválida')
  })
  return c.json({ ok: true })
})
api.post('/orders/:id/photos', async c => {
  const oid = id(c.req.param('id')), b = await body(c)
  q.get('SELECT 1 FROM orders WHERE id = ?', oid) ?? bad('Ordem de serviço não encontrada', 404)
  addPhotos(oid, b.photos)
  return c.json({ ok: true })
})
api.put('/photos/:id', async c => { q.run('UPDATE order_photos SET description = ? WHERE id = ?', str((await body(c)).description), id(c.req.param('id'))); return c.json({ ok: true }) })
api.delete('/photos/:id', c => {
  const p = q.get<{ file: string }>('SELECT file FROM order_photos WHERE id = ?', id(c.req.param('id')))
  if (p) { q.run('DELETE FROM order_photos WHERE id = ?', id(c.req.param('id'))); removeUpload(p.file) }
  return c.json({ ok: true })
})
api.post('/ai/describe-damage', async c => {
  const f = parseDataUrl((await body(c)).image)
  return c.json({ description: await describeDamage(f.mime, f.base64) })
})
api.post('/orders/:id/checkout', async c => {
  const oid = id(c.req.param('id')), b = await body(c), me = c.get('user')
  openOrder(oid)
  const discount = round2(Math.max(0, num(b.discount))), surcharge = round2(Math.max(0, num(b.surcharge)))
  const sub = q.get<{ s: number }>('SELECT COALESCE(SUM(price), 0) AS s FROM order_items WHERE order_id = ?', oid)!.s
  if (!atLeast(me, 'gerente')) {
    const maxPct = num(getSettings().max_discount_pct_usuario)
    if (surcharge > 0) bad('Seu perfil não pode aplicar acréscimo. Chame um gerente.', 403)
    if (discount > round2(sub * maxPct / 100)) bad(maxPct > 0 ? `Seu perfil pode dar no máximo ${maxPct}% de desconto.` : 'Seu perfil não pode aplicar desconto. Chame um gerente.', 403)
  }
  if (discount > sub + surcharge) bad('O desconto não pode ser maior que o valor da ordem.')
  if (!str(b.payment_method)) bad('Informe a forma de pagamento.')
  tx(() => {
    addPhotos(oid, b.photos)
    q.run(`UPDATE order_items SET finished_at = ?, done_by = COALESCE(done_by, ?) WHERE order_id = ? AND finished_at IS NULL`, nowIso(), me.id, oid)
    const cost = consumeForOrder(oid)
    q.run(
      `UPDATE orders SET status = 'entregue', discount = ?, surcharge = ?, adjust_reason = ?, payment_method = ?, cost_products = ?,
         started_at = COALESCE(started_at, checkin_at), finished_at = COALESCE(finished_at, ?), checkout_at = ?, checkout_by = ? WHERE id = ?`,
      discount, surcharge, str(b.adjust_reason), b.payment_method, cost, nowIso(), nowIso(), me.id, oid)
    recalc(oid)
    q.run(`UPDATE appointments SET status = 'concluido' WHERE order_id = ?`, oid)
  })
  return c.json(orderFull('o.id = ?', oid))
})

// ---------- WhatsApp ----------
api.post('/whatsapp/simulate', requireRole('admin'), async c => {
  const b = await body(c)
  if (!normPhone(b.from) || !str(b.text)) bad('Informe o telefone e a mensagem.')
  return c.json({ replies: handleMessage(b.from, str(b.name), b.text) })
})

// ---------- Painel e relatórios ----------
const mins = (a?: string | null, b?: string | null) => (a && b ? Math.max(0, (new Date(b).getTime() - new Date(a).getTime()) / 60000) : null)
/** Minutos ocupados por dia: agendamentos ainda sem ordem + tempo previsto das ordens que entraram no dia. */
function occupiedByDay(from: string, to: string): Map<string, number> {
  const out = new Map<string, number>()
  const add = (d: string, m: number) => out.set(d, (out.get(d) ?? 0) + m)
  for (const a of q.all<{ d: string; m: number }>(`SELECT substr(start_at, 1, 10) AS d, SUM((julianday(end_at) - julianday(start_at)) * 1440) AS m FROM appointments WHERE substr(start_at, 1, 10) BETWEEN ? AND ? AND status NOT IN ('cancelado', 'faltou') AND order_id IS NULL GROUP BY d`, from, to)) add(a.d, a.m)
  const a = new Date(from + 'T00:00').toISOString(), b = new Date(addDays(to, 1) + 'T00:00').toISOString()
  for (const o of q.all<{ checkin_at: string; m: number }>(`SELECT o.checkin_at, COALESCE((SELECT SUM(duration_min) FROM order_items WHERE order_id = o.id), 0) AS m FROM orders o WHERE o.status != 'cancelado' AND o.checkin_at >= ? AND o.checkin_at < ?`, a, b)) add(localDate(new Date(o.checkin_at)), o.m)
  return out
}
api.get('/home', c => {
  const today = localDate(new Date())
  const startOfDay = new Date(today + 'T00:00').toISOString()
  const done = q.get<{ n: number; total: number }>(`SELECT COUNT(*) AS n, COALESCE(SUM(total), 0) AS total FROM orders WHERE status = 'entregue' AND checkout_at >= ?`, startOfDay)!
  const booked = occupiedByDay(today, today).get(today) ?? 0
  const cap = capacityMinutes(today)
  const low = q.get<{ n: number }>('SELECT COUNT(*) AS n FROM products WHERE active = 1 AND stock_qty <= min_stock AND min_stock > 0')!.n
  return c.json({ delivered_today: done.n, revenue_today: atLeast(c.get('user'), 'gerente') ? round2(done.total) : null, occupancy: cap ? Math.min(100, Math.round((booked / cap) * 100)) : 0, low_stock: low })
})
api.get('/reports/overview', requireRole('gerente'), c => {
  const today = localDate(new Date())
  const from = c.req.query('from') || today.slice(0, 8) + '01', to = c.req.query('to') || today
  const a = new Date(from + 'T00:00').toISOString(), b = new Date(addDays(to, 1) + 'T00:00').toISOString()
  const orders = q.all<any>(`SELECT * FROM orders WHERE status = 'entregue' AND checkout_at >= ? AND checkout_at < ?`, a, b)
  const revenue = round2(orders.reduce((s, o) => s + o.total, 0))
  const productCost = round2(orders.reduce((s, o) => s + o.cost_products, 0))
  const expenses = q.all<{ category: string; total: number }>('SELECT category, SUM(amount) AS total FROM expenses WHERE date BETWEEN ? AND ? GROUP BY category ORDER BY total DESC', from, to)
  const expensesTotal = round2(expenses.reduce((s, e) => s + e.total, 0))
  const purchases = q.get<{ t: number }>('SELECT COALESCE(SUM(total), 0) AS t FROM purchases WHERE date BETWEEN ? AND ?', from, to)!.t
  const stockValue = q.get<{ t: number }>('SELECT COALESCE(SUM(MAX(stock_qty, 0) * avg_cost), 0) AS t FROM products WHERE active = 1')!.t

  // Por serviço: receita rateada pelo desconto/acrescimo da OS, custo de produtos e tempo real x previsto
  const items = orders.length ? q.all<any>(`SELECT i.*, o.subtotal, o.total AS order_total, o.started_at AS o_start, o.finished_at AS o_end FROM order_items i JOIN orders o ON o.id = i.order_id WHERE o.id IN (${orders.map(() => '?').join(',')})`, ...orders.map(o => o.id)) : []
  const plannedByOrder = new Map<number, number>()
  for (const i of items) plannedByOrder.set(i.order_id, (plannedByOrder.get(i.order_id) ?? 0) + i.duration_min)
  const svc = new Map<string, { name: string; count: number; revenue: number; cost: number; planned: number; actual: number; timed: number }>()
  const team = new Map<number, { user_id: number; items: number; minutes: number; revenue: number }>()
  for (const i of items) {
    const share = i.subtotal > 0 ? i.price * (i.order_total / i.subtotal) : 0
    // Tempo medido no item; sem medição, rateia o tempo da OS pela duração prevista
    let actual = mins(i.started_at, i.finished_at)
    const orderMin = mins(i.o_start, i.o_end), plannedTotal = plannedByOrder.get(i.order_id) || 0
    if ((actual === null || actual < 1) && orderMin && plannedTotal) actual = orderMin * (i.duration_min / plannedTotal)
    const s = svc.get(i.name) ?? { name: i.name, count: 0, revenue: 0, cost: 0, planned: 0, actual: 0, timed: 0 }
    s.count++; s.revenue += share; s.cost += i.cost; s.planned += i.duration_min
    if (actual !== null) { s.actual += actual; s.timed++ }
    svc.set(i.name, s)
    if (i.done_by) {
      const t = team.get(i.done_by) ?? { user_id: i.done_by, items: 0, minutes: 0, revenue: 0 }
      t.items++; t.minutes += actual ?? 0; t.revenue += share
      team.set(i.done_by, t)
    }
  }
  const users = q.all<{ id: number; name: string; role: string }>('SELECT id, name, role FROM users WHERE active = 1')
  const open = q.all<{ assigned_to: number; n: number }>(`SELECT assigned_to, COUNT(*) AS n FROM orders WHERE status IN ('aguardando', 'em_andamento') AND assigned_to IS NOT NULL GROUP BY assigned_to`)

  // Ocupação por dia
  const occupancy: { date: string; booked: number; capacity: number; pct: number; orders: number; revenue: number }[] = []
  const occupied = occupiedByDay(from, to)
  for (let d = from, n = 0; d <= to && n < 92; d = addDays(d, 1), n++) {
    const cap = capacityMinutes(d), booked = Math.round(occupied.get(d) ?? 0)
    const dayOrders = orders.filter(o => localDate(new Date(o.checkout_at)) === d)
    occupancy.push({ date: d, booked, capacity: cap, pct: cap ? Math.min(100, Math.round((booked / cap) * 100)) : 0, orders: dayOrders.length, revenue: round2(dayOrders.reduce((s, o) => s + o.total, 0)) })
  }
  const stay = orders.map(o => mins(o.checkin_at, o.checkout_at)!).filter(Boolean)
  const exec = orders.map(o => mins(o.started_at, o.finished_at)!).filter(Boolean)
  const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length) : 0)
  const capTotal = occupancy.reduce((s, o) => s + o.capacity, 0)
  return c.json({
    from, to,
    totals: { revenue, orders: orders.length, ticket: orders.length ? round2(revenue / orders.length) : 0, product_cost: productCost, expenses: expensesTotal, profit: round2(revenue - productCost - expensesTotal), purchases: round2(purchases), stock_value: round2(stockValue), discounts: round2(orders.reduce((s, o) => s + o.discount, 0)), avg_stay_min: avg(stay), avg_exec_min: avg(exec), occupancy_pct: capTotal ? Math.round((occupancy.reduce((s, o) => s + Math.min(o.booked, o.capacity), 0) / capTotal) * 100) : 0 },
    expenses,
    services: [...svc.values()].map(s => ({ name: s.name, count: s.count, revenue: round2(s.revenue), cost: round2(s.cost), profit: round2(s.revenue - s.cost), margin_pct: s.revenue > 0 ? Math.round(((s.revenue - s.cost) / s.revenue) * 100) : 0, planned_min: Math.round(s.planned / s.count), actual_min: s.timed ? Math.round(s.actual / s.timed) : null })).sort((x, y) => y.revenue - x.revenue),
    team: users.map(u => { const t = team.get(u.id); return { id: u.id, name: u.name, role: u.role, items: t?.items ?? 0, minutes: Math.round(t?.minutes ?? 0), revenue: round2(t?.revenue ?? 0), open_orders: open.find(o => o.assigned_to === u.id)?.n ?? 0 } }),
    occupancy,
    payments: Object.entries(orders.reduce((m: Record<string, number>, o) => { m[o.payment_method || 'Outro'] = (m[o.payment_method || 'Outro'] ?? 0) + o.total; return m }, {})).map(([method, total]) => ({ method, total: round2(total) })),
  })
})
void db; void serviceCost; void fold
