import { XMLParser } from 'fast-xml-parser'
import { q } from '../db.ts'
import { fold } from './util.ts'
import type { InvoiceDraft } from './ai.ts'

/** Tenta descobrir o conteúdo da embalagem pela descrição: "Shampoo 5L" -> 5000 ml. */
export function packFromDescription(desc: string): { pack_size: number; unit: 'ml' | 'g' | 'un' } {
  const m = /(\d+(?:[.,]\d+)?)\s*(ml|lts?|litros?|l|kg|gr?s?)\b/i.exec(desc)
  if (!m) return { pack_size: 1, unit: 'un' }
  const n = parseFloat(m[1].replace(',', '.'))
  const u = m[2].toLowerCase()
  if (u === 'ml') return { pack_size: n, unit: 'ml' }
  if (u.startsWith('l')) return { pack_size: n * 1000, unit: 'ml' }
  if (u === 'kg') return { pack_size: n * 1000, unit: 'g' }
  return { pack_size: n, unit: 'g' }
}

/** Le o XML de uma NF-e (modelo 55/65). */
export function parseNfeXml(xml: string): InvoiceDraft {
  const doc = new XMLParser({ ignoreAttributes: true, parseTagValue: false, removeNSPrefix: true }).parse(xml)
  const inf = doc?.nfeProc?.NFe?.infNFe ?? doc?.NFe?.infNFe
  if (!inf) throw new Error('Este XML não e uma NF-e válida.')
  const dets = Array.isArray(inf.det) ? inf.det : [inf.det]
  return {
    supplier: String(inf.emit?.xFant || inf.emit?.xNome || ''),
    invoice_number: String(inf.ide?.nNF || ''),
    date: String(inf.ide?.dhEmi || inf.ide?.dEmi || '').slice(0, 10),
    total: Number(inf.total?.ICMSTot?.vNF || 0),
    items: dets.filter(Boolean).map((d: any) => {
      const desc = String(d.prod.xProd)
      return { description: desc, quantity: Number(d.prod.qCom), ...packFromDescription(desc), total: Number(d.prod.vProd) }
    }),
  }
}

/** Liga cada linha da nota ao produto mais parecido já cadastrado. */
export function matchProducts(draft: InvoiceDraft) {
  const products = q.all<{ id: number; name: string; brand: string | null; unit: string }>('SELECT id, name, brand, unit FROM products WHERE active = 1')
  const words = (s: string) => new Set(fold(s).split(/[^a-z0-9]+/).filter(w => w.length > 2 && !/^\d+(ml|l|kg|g)?$/.test(w)))
  return {
    ...draft,
    items: draft.items.map(it => {
      const a = words(it.description)
      let best: { id: number; score: number } | null = null
      for (const p of products) {
        const b = words(`${p.name} ${p.brand ?? ''}`)
        if (!b.size) continue
        const hit = [...b].filter(w => a.has(w)).length
        const score = hit / b.size
        if (hit >= 1 && score >= 0.6 && (!best || score > best.score)) best = { id: p.id, score }
      }
      return { ...it, product_id: best?.id ?? null }
    }),
  }
}
