// Dados de demonstração: npm run seed (use em um banco vazio, nunca em produção)
export {}
process.env.TZ ||= 'America/Sao_Paulo'
const { q, tx, round2 } = await import('./db.ts')
const { hashPassword } = await import('./lib/auth.ts')
const { stockIn, stockCount, consumeForOrder } = await import('./lib/stock.ts')
const { createAppointment, slotsFor, durationFor } = await import('./lib/agenda.ts')
const { addDays, localDate, token } = await import('./lib/util.ts')

if (q.get('SELECT 1 FROM orders')) { console.log('O banco já tem ordens. Nada foi alterado.'); process.exit(0) }
const ins = (sql: string, ...p: unknown[]) => Number(q.run(sql, ...p).lastInsertRowid)
const rnd = (a: number, b: number) => a + Math.random() * (b - a)
const pick = <T>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)]

tx(() => {
  if (!q.get('SELECT 1 FROM users')) ins('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)', 'Administrador', 'admin@haus.local', hashPassword('haus1234'), 'admin')
  const gerente = ins('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)', 'Marina Gerente', 'gerente@haus.local', hashPassword('haus1234'), 'gerente')
  const team = [gerente, ins('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)', 'João Lavador', 'joao@haus.local', hashPassword('haus1234'), 'usuario'), ins('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)', 'Rafa Polidor', 'rafa@haus.local', hashPassword('haus1234'), 'usuario')]
  if (!q.get('SELECT 1 FROM services')) {
    for (const s of [['Lavagem simples', 'Lavagem', 40, 50, 60, 70], ['Lavagem completa', 'Lavagem', 75, 80, 100, 120], ['Higienização interna', 'Interior', 180, 280, 330, 380], ['Enceramento', 'Pintura', 60, 120, 150, 180], ['Polimento técnico', 'Pintura', 360, 600, 750, 900]])
      ins('INSERT INTO services (name, category, duration_min, price_p, price_m, price_g) VALUES (?, ?, ?, ?, ?, ?)', ...s)
  }
  const svc = (name: string) => q.get<any>('SELECT * FROM services WHERE name = ?', name)

  // Produtos, compras e fichas tecnicas
  const P = (name: string, brand: string, unit: string, min: number) => ins('INSERT INTO products (name, brand, unit, min_stock) VALUES (?, ?, ?, ?)', name, brand, unit, min)
  const shampoo = P('Shampoo automotivo V-Floc', 'Vonixx', 'ml', 1500), apc = P('Limpador multiuso APC Sintra', 'Vonixx', 'ml', 1000), cera = P('Cera de carnauba', 'Vonixx', 'g', 100)
  const pretinho = P('Pretinho para pneus Shiny', 'Vonixx', 'ml', 1000), composto = P('Composto polidor V10', 'Vonixx', 'ml', 300), pano = P('Pano de microfibra 40x40', 'Autoamerica', 'un', 10)
  const day0 = addDays(localDate(new Date()), -26)
  const compra = ins('INSERT INTO purchases (supplier, date, total, invoice_number, source) VALUES (?, ?, ?, ?, ?)', 'Distribuidora Brilho Car', day0, 1038, '4821', 'xml')
  for (const [pid, desc, qty, total] of [[shampoo, 'SHAMPOO V-FLOC 5L', 10000, 260], [apc, 'APC SINTRA FAST 5L', 5000, 110], [cera, 'CERA CARNAUBA 200G', 400, 150], [pretinho, 'PRETINHO SHINY 5L', 5000, 98], [composto, 'COMPOSTO V10 1L', 1000, 180], [pano, 'PANO MICROFIBRA 40X40 C/ 10', 40, 240]] as [number, string, number, number][]) {
    ins('INSERT INTO purchase_items (purchase_id, product_id, description, qty, unit_cost, total) VALUES (?, ?, ?, ?, ?, ?)', compra, pid, desc, qty, total / qty, total)
    stockIn(pid, qty, total / qty, 'compra', compra, 'Distribuidora Brilho Car')
  }
  q.run(`UPDATE stock_moves SET created_at = ? WHERE ref_id = ?`, day0 + ' 12:00:00', compra)
  const recipe = (s: string, items: [number, number][]) => items.forEach(([pid, qty]) => q.run('INSERT OR REPLACE INTO service_products (service_id, product_id, qty) VALUES (?, ?, ?)', svc(s).id, pid, qty))
  recipe('Lavagem simples', [[shampoo, 40], [pretinho, 30]])
  recipe('Lavagem completa', [[shampoo, 60], [pretinho, 40], [apc, 50], [pano, 0.05]])
  recipe('Higienização interna', [[apc, 250], [pano, 0.2]])
  recipe('Enceramento', [[cera, 15], [pano, 0.1]])
  recipe('Polimento técnico', [[composto, 80], [cera, 15], [pano, 0.3]])

  // Clientes
  const people: [string, string, string, string, string][] = [['Carla Mendes', '41987651001', 'FRT4A21', 'Onix', 'P'], ['Bruno Tavares', '41987651002', 'GHK2B33', 'Compass', 'M'], ['Patricia Lima', '41987651003', 'EZX9C10', 'HB20', 'P'], ['Diego Santos', '41987651004', 'QWE7D45', 'Hilux', 'G'], ['Fernanda Rocha', '41987651005', 'JKL1E88', 'Corolla', 'P'], ['Gustavo Alves', '41987651006', 'MNB3F56', 'T-Cross', 'M'], ['Helena Costa', '41987651007', 'RTY5G12', 'Civic', 'P'], ['Igor Martins', '41987651008', 'UIO8H90', 'Ranger', 'G'], ['Julia Ferreira', '41987651009', 'PAS6J34', 'Kicks', 'M'], ['Leandro Dias', '41987651010', 'DFG0K67', 'Polo', 'P']]
  const clients = people.map(([name, phone, plate, model, size]) => {
    const cid = ins('INSERT INTO clients (name, phone, wa_id) VALUES (?, ?, ?)', name, '55' + phone, '55' + phone)
    return { cid, vid: ins('INSERT INTO vehicles (client_id, plate, model, size) VALUES (?, ?, ?, ?)', cid, plate, model, size), size }
  })

  // Histórico de ordens entregues nas últimas semanas
  const combos = [['Lavagem simples'], ['Lavagem completa'], ['Lavagem completa'], ['Lavagem completa', 'Enceramento'], ['Higienização interna'], ['Lavagem simples'], ['Polimento técnico'], ['Lavagem completa', 'Higienização interna']]
  const factor: Record<string, number> = { P: 1, M: 1.2, G: 1.4 }
  for (let d = 24; d >= 1; d--) {
    const date = addDays(localDate(new Date()), -d)
    if (new Date(date + 'T12:00').getDay() === 0) continue
    let clock = new Date(`${date}T08:${String(Math.floor(rnd(5, 40))).padStart(2, '0')}`).getTime()
    for (let n = 0; n < Math.floor(rnd(2, 5)); n++) {
      const c = pick(clients), names = pick(combos), who = pick(team)
      const checkin = clock, start = checkin + rnd(3, 20) * 60e3
      const oid = ins('INSERT INTO orders (token, client_id, vehicle_id, size, checkin_at, checkin_by, assigned_to) VALUES (?, ?, ?, ?, ?, ?, ?)', token(), c.cid, c.vid, c.size, new Date(checkin).toISOString(), gerente, who)
      let t = start, sub = 0
      for (const name of names) {
        const s = svc(name), price = c.size === 'G' ? s.price_g : c.size === 'M' ? s.price_m : s.price_p
        const planned = Math.round(s.duration_min * factor[c.size]), real = planned * rnd(0.85, 1.3)
        ins('INSERT INTO order_items (order_id, service_id, name, price, duration_min, started_at, finished_at, done_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', oid, s.id, name, price, planned, new Date(t).toISOString(), new Date(t + real * 60e3).toISOString(), who)
        t += real * 60e3; sub += price
      }
      const discount = Math.random() < 0.15 ? round2(sub * 0.1) : 0
      const cost = consumeForOrder(oid)
      const out = t + rnd(5, 45) * 60e3
      q.run(`UPDATE orders SET status = 'entregue', started_at = ?, finished_at = ?, checkout_at = ?, checkout_by = ?, subtotal = ?, discount = ?, adjust_reason = ?, total = ?, cost_products = ?, payment_method = ? WHERE id = ?`,
        new Date(start).toISOString(), new Date(t).toISOString(), new Date(out).toISOString(), gerente, sub, discount, discount ? 'Cliente fidelidade' : null, sub - discount, cost, pick(['Pix', 'Pix', 'Cartão de crédito', 'Cartão de débito', 'Dinheiro']), oid)
      q.run(`UPDATE stock_moves SET created_at = ? WHERE ref_type = 'os' AND ref_id = ?`, new Date(out).toISOString().slice(0, 19).replace('T', ' '), oid)
      clock += rnd(50, 110) * 60e3
    }
  }
  // Veículos no pátio agora: um aguardando, um em andamento e um pronto para entrega
  const openNow: [number, string[], 'aguardando' | 'em_andamento' | 'pronto', number][] = [[1, ['Lavagem completa', 'Enceramento'], 'em_andamento', 55], [3, ['Polimento técnico'], 'aguardando', 12], [4, ['Lavagem simples'], 'pronto', 70]]
  for (const [ci, names, status, ago] of openNow) {
    const c = clients[ci], who = pick(team), checkin = Date.now() - ago * 60e3
    const oid = ins('INSERT INTO orders (token, client_id, vehicle_id, size, checkin_at, checkin_by, assigned_to, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', token(), c.cid, c.vid, c.size, new Date(checkin).toISOString(), gerente, who, status)
    let sub = 0
    names.forEach((name, i) => {
      const s = svc(name), price = c.size === 'G' ? s.price_g : c.size === 'M' ? s.price_m : s.price_p
      const started = status !== 'aguardando' && (status === 'pronto' || i === 0) ? new Date(checkin + 8 * 60e3).toISOString() : null
      const finished = status === 'pronto' ? new Date(Date.now() - 6 * 60e3).toISOString() : null
      ins('INSERT INTO order_items (order_id, service_id, name, price, duration_min, started_at, finished_at, done_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', oid, s.id, name, price, Math.round(s.duration_min * factor[c.size]), started, finished, started ? who : null)
      sub += price
    })
    q.run('UPDATE orders SET subtotal = ?, total = ?, started_at = ?, finished_at = ? WHERE id = ?', sub, sub, status === 'aguardando' ? null : new Date(checkin + 8 * 60e3).toISOString(), status === 'pronto' ? new Date(Date.now() - 6 * 60e3).toISOString() : null, oid)
  }

  // Contagem mostra que o shampoo sai mais do que a ficha preve
  const sh = q.get<any>('SELECT stock_qty FROM products WHERE id = ?', shampoo)
  stockCount(shampoo, Math.round(sh.stock_qty - (10000 - sh.stock_qty) * 0.25), 'Contagem de estoque')

  // Despesas do mês
  const m = localDate(new Date()).slice(0, 8)
  for (const [day, cat, desc, val] of [['05', 'Aluguel', 'Aluguel do galpão', 3200], ['10', 'Água e energia', 'Conta de água', 640], ['10', 'Água e energia', 'Conta de luz', 480], ['05', 'Salários', 'Folha da equipe', 5400], ['12', 'Marketing', 'Anúncios Instagram', 300], ['15', 'Manutenção', 'Conserto da lavadora', 220]] as [string, string, string, number][])
    if (m + day <= localDate(new Date())) ins('INSERT INTO expenses (date, category, description, amount, created_by) VALUES (?, ?, ?, ?, ?)', m + day, cat, desc, val, gerente)

  // Agenda de hoje e dos próximos dias
  for (let d = 0; d <= 4; d++) {
    const date = addDays(localDate(new Date()), d)
    for (let n = 0; n < 3; n++) {
      const c = pick(clients), ids = pick(combos).map(nm => svc(nm).id)
      const slots = slotsFor(date, durationFor(ids, c.size as any))
      if (!slots.length) continue
      try { createAppointment({ client_id: c.cid, vehicle_id: c.vid, date, time: pick(slots), service_ids: ids, size: c.size as any, source: pick(['app', 'whatsapp', 'web']) }) } catch { /* horário ocupado */ }
    }
  }
})
console.log('Dados de demonstração criados. Entre com admin@haus.local / haus1234 (ou gerente@ e joao@, mesma senha).')
