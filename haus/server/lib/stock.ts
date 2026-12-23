import { q, round2, getSettings } from '../db.ts'

/** Entrada de compra: atualiza estoque e custo médio ponderado. */
export function stockIn(productId: number, qty: number, unitCost: number, refType: string, refId: number | null, note?: string) {
  const p = q.get<{ stock_qty: number; avg_cost: number }>('SELECT stock_qty, avg_cost FROM products WHERE id = ?', productId)
  if (!p || qty <= 0) return
  const have = Math.max(p.stock_qty, 0)
  const avg = (have * p.avg_cost + qty * unitCost) / (have + qty)
  q.run('UPDATE products SET stock_qty = stock_qty + ?, avg_cost = ? WHERE id = ?', qty, avg, productId)
  q.run('INSERT INTO stock_moves (product_id, type, qty, unit_cost, ref_type, ref_id, note) VALUES (?, ?, ?, ?, ?, ?, ?)', productId, 'compra', qty, unitCost, refType, refId, note ?? null)
}

/** Contagem de estoque: grava a diferenca como ajuste. */
export function stockCount(productId: number, countedQty: number, note?: string) {
  const p = q.get<{ stock_qty: number; avg_cost: number }>('SELECT stock_qty, avg_cost FROM products WHERE id = ?', productId)
  if (!p) return
  const diff = countedQty - p.stock_qty
  if (Math.abs(diff) < 1e-9) return
  q.run('UPDATE products SET stock_qty = ? WHERE id = ?', countedQty, productId)
  q.run('INSERT INTO stock_moves (product_id, type, qty, unit_cost, note) VALUES (?, ?, ?, ?, ?)', productId, 'ajuste', diff, p.avg_cost, note ?? 'Contagem de estoque')
}

/** Baixa os produtos da ficha técnica de cada serviço da OS. Retorna o custo total. */
export function consumeForOrder(orderId: number): number {
  const order = q.get<{ size: string }>('SELECT size FROM orders WHERE id = ?', orderId)!
  const factor = getSettings().size_factor[order.size] ?? 1
  const items = q.all<{ id: number; service_id: number | null }>('SELECT id, service_id FROM order_items WHERE order_id = ?', orderId)
  let total = 0
  for (const it of items) {
    if (!it.service_id) continue
    const recipe = q.all<{ product_id: number; qty: number; avg_cost: number }>(
      'SELECT sp.product_id, sp.qty, p.avg_cost FROM service_products sp JOIN products p ON p.id = sp.product_id WHERE sp.service_id = ?', it.service_id)
    let cost = 0
    for (const r of recipe) {
      const used = r.qty * factor
      cost += used * r.avg_cost
      q.run('UPDATE products SET stock_qty = stock_qty - ? WHERE id = ?', used, r.product_id)
      q.run('INSERT INTO stock_moves (product_id, type, qty, unit_cost, ref_type, ref_id) VALUES (?, ?, ?, ?, ?, ?)', r.product_id, 'consumo', -used, r.avg_cost, 'os', orderId)
    }
    q.run('UPDATE order_items SET cost = ? WHERE id = ?', round2(cost), it.id)
    total += cost
  }
  return round2(total)
}

/** Custo estimado de produtos de um serviço (porte P). */
export function serviceCost(serviceId: number): number {
  const r = q.get<{ c: number }>('SELECT COALESCE(SUM(sp.qty * p.avg_cost), 0) AS c FROM service_products sp JOIN products p ON p.id = sp.product_id WHERE sp.service_id = ?', serviceId)
  return round2(r?.c ?? 0)
}

/**
 * Compara o consumo previsto pela ficha técnica com o consumo real apontado pelas contagens.
 * Se a contagem mostrou que saiu mais (ou menos) produto do que o previsto, sugere corrigir a ficha.
 */
export function consumptionSuggestions(serviceId: number, days = 90) {
  const since = new Date(Date.now() - days * 864e5).toISOString().slice(0, 19).replace('T', ' ')
  const recipe = q.all<{ product_id: number; qty: number; name: string; unit: string }>(
    'SELECT sp.product_id, sp.qty, p.name, p.unit FROM service_products sp JOIN products p ON p.id = sp.product_id WHERE sp.service_id = ?', serviceId)
  const out: { product_id: number; name: string; unit: string; current: number; suggested: number; predicted: number; real: number; pct: number }[] = []
  for (const r of recipe) {
    const m = q.get<{ predicted: number; adjust: number; counts: number }>(
      `SELECT COALESCE(-SUM(CASE WHEN type = 'consumo' THEN qty END), 0) AS predicted,
              COALESCE(SUM(CASE WHEN type = 'ajuste' THEN qty END), 0) AS adjust,
              COUNT(CASE WHEN type = 'ajuste' THEN 1 END) AS counts
       FROM stock_moves WHERE product_id = ? AND created_at >= ?`, r.product_id, since)!
    if (!m.counts || m.predicted <= 0) continue
    const real = m.predicted - m.adjust
    const ratio = real / m.predicted
    if (ratio <= 0 || Math.abs(ratio - 1) < 0.05) continue
    out.push({ product_id: r.product_id, name: r.name, unit: r.unit, current: r.qty, suggested: Math.round(r.qty * ratio * 10) / 10, predicted: Math.round(m.predicted), real: Math.round(real), pct: Math.round((ratio - 1) * 100) })
  }
  return out
}
