process.env.DATA_DIR = '/tmp/claude-0/s/133599298617/scratchpad/haus-test-' + process.pid
process.env.TZ = 'America/Sao_Paulo'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { q, setSetting } = await import('../db.ts')
const { slotsFor, durationFor, createAppointment, freeDays } = await import('../lib/agenda.ts')
const { stockIn, stockCount, consumeForOrder, consumptionSuggestions } = await import('../lib/stock.ts')
const { parseNfeXml, packFromDescription } = await import('../lib/nfe.ts')
const { handleMessage } = await import('../lib/whatsapp.ts')
const { normPhone, normPlate, addDays, localDate } = await import('../lib/util.ts')

const nextWeekday = (dow: number) => { let d = addDays(localDate(new Date()), 1); while (new Date(d + 'T12:00').getDay() !== dow) d = addDays(d, 1); return d }
setSetting('capacity', 1)
const wash = Number(q.run(`INSERT INTO services (name, duration_min, price_p, price_m) VALUES ('Lavagem', 60, 80, 100)`).lastInsertRowid)

test('normaliza telefone e placa', () => {
  assert.equal(normPhone('(11) 98888-7777'), '5511988887777')
  assert.equal(normPhone('+55 11 98888-7777'), '5511988887777')
  assert.equal(normPlate('abc-1d23'), 'ABC1D23')
})

test('duração considera porte e arredonda para o intervalo', () => {
  assert.equal(durationFor([wash], 'P'), 60)
  assert.equal(durationFor([wash], 'M'), 90) // 72 min -> 90
  assert.equal(durationFor([], 'P'), 60)
})

test('agenda respeita horário, capacidade e domingo fechado', () => {
  const mon = nextWeekday(1)
  const all = slotsFor(mon, 60)
  assert.equal(all[0], '08:00')
  assert.equal(all.at(-1), '17:00')
  createAppointment({ client_name: 'Ana', date: mon, time: '10:00', service_ids: [wash] })
  const after = slotsFor(mon, 60)
  assert.ok(!after.includes('10:00') && !after.includes('09:30') && !after.includes('10:30'))
  assert.ok(after.includes('09:00') && after.includes('11:00'))
  assert.throws(() => createAppointment({ client_name: 'Bia', date: mon, time: '10:30', service_ids: [wash] }))
  assert.deepEqual(slotsFor(nextWeekday(0), 60), [])
  assert.ok(freeDays(60, 3).length === 3)
})

test('estoque: custo medio, baixa por OS e sugestão de consumo', () => {
  const p = Number(q.run(`INSERT INTO products (name, unit) VALUES ('Shampoo', 'ml')`).lastInsertRowid)
  stockIn(p, 5000, 0.02, 'compra', null)
  stockIn(p, 5000, 0.04, 'compra', null)
  let row = q.get<any>('SELECT * FROM products WHERE id = ?', p)
  assert.equal(row.stock_qty, 10000)
  assert.ok(Math.abs(row.avg_cost - 0.03) < 1e-9)
  q.run('INSERT INTO service_products (service_id, product_id, qty) VALUES (?, ?, 100)', wash, p)
  const cl = Number(q.run(`INSERT INTO clients (name) VALUES ('Teste')`).lastInsertRowid)
  const o = Number(q.run(`INSERT INTO orders (token, client_id, size, checkin_at) VALUES ('t1', ?, 'M', ?)`, cl, new Date().toISOString()).lastInsertRowid)
  q.run(`INSERT INTO order_items (order_id, service_id, name, price) VALUES (?, ?, 'Lavagem', 100)`, o, wash)
  assert.equal(consumeForOrder(o), 3.6) // 100 ml x 1,2 (SUV) x R$ 0,03
  row = q.get<any>('SELECT * FROM products WHERE id = ?', p)
  assert.equal(row.stock_qty, 9880)
  stockCount(p, 9820) // contagem mostra 60 ml a mais de consumo: real 180 x previsto 120
  const s = consumptionSuggestions(wash)
  assert.equal(s.length, 1)
  assert.equal(s[0].suggested, 150)
  assert.equal(s[0].pct, 50)
})

test('le XML de NF-e e converte embalagem', () => {
  assert.deepEqual(packFromDescription('SHAMPOO AUTOMOTIVO V-FLOC 5L'), { pack_size: 5000, unit: 'ml' })
  assert.deepEqual(packFromDescription('CERA PASTA 200G'), { pack_size: 200, unit: 'g' })
  assert.deepEqual(packFromDescription('PANO MICROFIBRA'), { pack_size: 1, unit: 'un' })
  const xml = `<?xml version="1.0"?><nfeProc><NFe><infNFe><ide><nNF>123</nNF><dhEmi>2026-12-01T10:00:00-03:00</dhEmi></ide><emit><xNome>Distribuidora X</xNome></emit>
    <det nItem="1"><prod><xProd>SHAMPOO V-FLOC 1,5L</xProd><qCom>2.0000</qCom><vUnCom>45.00</vUnCom><vProd>90.00</vProd></prod></det>
    <total><ICMSTot><vNF>90.00</vNF></ICMSTot></total></infNFe></NFe></nfeProc>`
  const d = parseNfeXml(xml)
  assert.equal(d.supplier, 'Distribuidora X')
  assert.equal(d.date, '2026-12-01')
  assert.deepEqual(d.items[0], { description: 'SHAMPOO V-FLOC 1,5L', quantity: 2, pack_size: 1500, unit: 'ml', total: 90 })
})

test('assistente do WhatsApp agenda de ponta a ponta', () => {
  const from = '5511977776666'
  assert.match(handleMessage(from, 'Carlos', 'Oi')[0], /1 - Agendar/)
  assert.match(handleMessage(from, 'Carlos', '1')[0], /1 - Lavagem/)
  assert.match(handleMessage(from, 'Carlos', '1')[0], /porte/)
  assert.match(handleMessage(from, 'Carlos', '2')[0], /próximos dias/)
  assert.match(handleMessage(from, 'Carlos', '1')[0], /Horários livres/)
  assert.match(handleMessage(from, 'Carlos', '1')[0], /Agendado!/)
  const cl = q.get<any>('SELECT * FROM clients WHERE phone = ?', from)
  assert.equal(cl.name, 'Carlos')
  const ap = q.get<any>('SELECT * FROM appointments WHERE client_id = ?', cl.id)
  assert.equal(ap.source, 'whatsapp')
  assert.equal(ap.size, 'M')
  assert.match(handleMessage(from, 'Carlos', '3')[0], /equipe/)
  assert.deepEqual(handleMessage(from, 'Carlos', 'tudo bem?'), [])
})
