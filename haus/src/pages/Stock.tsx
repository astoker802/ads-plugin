import { useRef, useState } from 'react'
import { ExternalLink, FileUp, Loader2, Package, Plus, Search, Trash2 } from 'lucide-react'
import { api, costFmt, dateBr, fileToDataUrl, money, qtyFmt, today, useLoad } from '../lib'
import { useSession } from '../main'
import { Badge, Btn, Empty, ErrorBox, Field, Input, NumInput, Page, Sheet, Spinner, Stat, Tabs, cx, useAction, useToast } from '../ui'

type Line = { description: string; product_id: number | null; product_name?: string; quantity: number; pack_size: number; unit: string; total: number }
type Draft = { supplier: string; invoice_number: string; date: string; total: number; items: Line[]; file?: string; source: string }

export default function Stock() {
  const session = useSession()
  const canEdit = session.can('gerente')
  const [tab, setTab] = useState<'produtos' | 'compras'>('produtos')
  const products = useLoad<any[]>('/products')
  const purchases = useLoad<any[]>(canEdit && tab === 'compras' ? '/purchases' : null)
  const [detail, setDetail] = useState<number | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [newProduct, setNewProduct] = useState<any>(null)
  const [reading, setReading] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const toast = useToast()
  const act = useAction()
  const list = products.data || []
  const reloadAll = () => { products.reload(); purchases.reload() }

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setReading(true)
    try {
      const data = await fileToDataUrl(file, 2200, 0.85)
      const d = await api('/purchases/parse', { body: { file: data } })
      setDraft({ ...d, date: d.date || today(), file: data })
    } catch (err: any) {
      toast(err.message, 'erro')
    } finally { setReading(false) }
  }
  const manual = () => setDraft({ supplier: '', invoice_number: '', date: today(), total: 0, source: 'manual', items: [{ description: '', product_id: null, quantity: 1, pack_size: 1000, unit: 'ml', total: 0 }] })

  return (
    <Page title="Estoque" sub="Estoque, custo e consumo de cada produto."
      actions={canEdit && <>
        <input ref={fileRef} type="file" hidden accept=".xml,application/pdf,image/*" onChange={onFile} />
        <Btn onClick={manual}><Plus size={18} /><span className="hidden sm:inline">Compra manual</span></Btn>
        <Btn kind="primary" busy={reading} onClick={() => fileRef.current?.click()}><FileUp size={18} /><span className="hidden sm:inline">Enviar nota</span></Btn>
      </>}>
      {reading && <div className="mb-4 flex items-center gap-3 rounded-xl bg-info-soft p-4 text-sm text-info"><Loader2 size={18} className="animate-spin" /> Lendo a nota. Fotos e PDFs levam alguns segundos.</div>}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Valor em estoque" value={money(list.reduce((a, p) => a + p.stock_value, 0))} />
        <Stat label="Produtos" value={list.length} />
        <Stat label="Estoque baixo" value={list.filter(p => p.low && p.min_stock > 0).length} tone={list.some(p => p.low && p.min_stock > 0) ? 'bad' : undefined} />
        <Stat label="Consumo em 30 dias" value={money(list.reduce((a, p) => a + p.used_30d * p.avg_cost, 0))} />
      </div>
      {canEdit && <Tabs value={tab} onChange={setTab} options={[['produtos', 'Produtos'], ['compras', 'Compras e notas']]} />}

      {tab === 'produtos' && (products.loading ? <Spinner /> : products.error ? <ErrorBox msg={products.error} retry={products.reload} /> : !list.length
        ? <Empty icon={<Package />} title="Nenhum produto no estoque" text="Envie a nota de uma compra (XML da NF-e, PDF ou foto do cupom). O sistema le os itens, cria os produtos e calcula o custo.">{canEdit && <Btn kind="primary" onClick={() => fileRef.current?.click()}><FileUp size={16} /> Enviar nota</Btn>}</Empty>
        : <>
            <div className="card overflow-x-auto">
              <table className="w-full min-w-[680px]">
                <thead><tr><th className="th">Produto</th><th className="th num">Em estoque</th><th className="th num">Custo médio</th><th className="th num">Valor</th><th className="th num">Consumo 30 dias</th><th className="th num">Dura</th></tr></thead>
                <tbody>
                  {list.map(p => (
                    <tr key={p.id} className="cursor-pointer hover:bg-bg" onClick={() => setDetail(p.id)}>
                      <td className="td"><div className="font-medium">{p.name}</div><div className="text-xs text-ink-3">{p.brand || (p.services_count ? `${p.services_count} servico(s)` : 'Não usado em nenhum serviço')}</div></td>
                      <td className="td num"><span className={cx(p.stock_qty < 0 && 'text-danger')}>{qtyFmt(p.stock_qty, p.unit)}</span>{p.low && p.min_stock > 0 && <div><Badge cls="bg-danger-soft text-danger">Baixo</Badge></div>}</td>
                      <td className="td num">{costFmt(p.avg_cost, p.unit)}</td>
                      <td className="td num">{money(p.stock_value)}</td>
                      <td className="td num">{p.used_30d ? qtyFmt(p.used_30d, p.unit) : '-'}</td>
                      <td className="td num">{p.days_left === null ? '-' : `${p.days_left} dias`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {canEdit && <Btn kind="ghost" className="mt-3" onClick={() => setNewProduct({ name: '', brand: '', unit: 'ml', min_stock: 0 })}><Plus size={18} /> Cadastrar produto sem nota</Btn>}
          </>)}

      {tab === 'compras' && (purchases.loading ? <Spinner /> : !purchases.data?.length
        ? <Empty icon={<FileUp />} title="Nenhuma compra registrada" text="Envie uma nota para dar entrada no estoque e medir o custo." />
        : <div className="card divide-y divide-line">
            {purchases.data.map(p => (
              <div key={p.id} className="flex items-center gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{p.supplier || 'Fornecedor não informado'}</div>
                  <div className="text-xs text-ink-3">{dateBr(p.date, { day: '2-digit', month: '2-digit', year: 'numeric' })} - {p.items_count} item(ns){p.invoice_number ? ` - nota ${p.invoice_number}` : ''}</div>
                </div>
                <div className="font-medium tabular-nums">{money(p.total)}</div>
                {p.file_path && <a className="btn btn-sm w-9 px-0" href={`/uploads/${p.file_path}`} target="_blank" rel="noreferrer" aria-label="Ver nota"><ExternalLink size={16} /></a>}
                {session.can('admin') && <button className="btn btn-sm w-9 px-0" aria-label="Excluir compra" onClick={() => confirm('Excluir esta compra e estornar o estoque?') && act.run(async () => { await api(`/purchases/${p.id}`, { method: 'DELETE' }); reloadAll() }, 'Compra excluida')}><Trash2 size={16} /></button>}
              </div>
            ))}
          </div>)}

      {detail && <ProductSheet id={detail} onClose={() => setDetail(null)} onChanged={products.reload} />}
      {draft && <PurchaseSheet draft={draft} products={list} onClose={() => setDraft(null)} onSaved={() => { setDraft(null); reloadAll() }} />}
      <Sheet open={Boolean(newProduct)} onClose={() => setNewProduct(null)} title="Novo produto"
        footer={<Btn kind="primary" className="flex-1" busy={act.busy} disabled={!newProduct?.name.trim()} onClick={() => act.run(async () => { await api('/products', { body: newProduct }); setNewProduct(null); products.reload() }, 'Produto cadastrado')}>Salvar</Btn>}>
        {newProduct && <ProductFields p={newProduct} set={setNewProduct} />}
      </Sheet>
    </Page>
  )
}

const ProductFields = ({ p, set }: { p: any; set: (p: any) => void }) => (
  <div className="space-y-4">
    <Field label="Nome"><Input value={p.name} onChange={e => set({ ...p, name: e.target.value })} /></Field>
    <div className="grid grid-cols-2 gap-3">
      <Field label="Marca (opcional)"><Input value={p.brand || ''} onChange={e => set({ ...p, brand: e.target.value })} /></Field>
      <Field label="Unidade de controle"><select className="input" value={p.unit} onChange={e => set({ ...p, unit: e.target.value })}><option value="ml">Mililitros (liquidos)</option><option value="g">Gramas (pastas e pos)</option><option value="un">Unidades</option></select></Field>
    </div>
    <Field label="Avisar quando o estoque chegar a" hint="Deixe zero para não avisar."><NumInput suffix={p.unit} value={p.min_stock} onChange={n => set({ ...p, min_stock: n ?? 0 })} /></Field>
  </div>
)

function ProductSheet({ id, onClose, onChanged }: { id: number; onClose: () => void; onChanged: () => void }) {
  const session = useSession()
  const canEdit = session.can('gerente')
  const { data: p, loading, reload } = useLoad<any>(`/products/${id}`)
  const [tab, setTab] = useState<'resumo' | 'precos' | 'editar'>('resumo')
  const [count, setCount] = useState<number | null>(null)
  const [edit, setEdit] = useState<any>(null)
  const prices = useLoad<any>(tab === 'precos' ? `/products/${id}/prices` : null)
  const [offers, setOffers] = useState<any[] | null>(null)
  const act = useAction(), ai = useAction()
  const TYPE: Record<string, string> = { compra: 'Compra', consumo: 'Consumo', ajuste: 'Contagem', estorno: 'Estorno' }
  if (loading || !p) return <Sheet open onClose={onClose} title="Produto"><Spinner /></Sheet>
  return (
    <Sheet open onClose={onClose} title={p.name} wide>
      {canEdit && <Tabs value={tab} onChange={t => { setTab(t); if (t === 'editar') setEdit({ ...p }) }} options={[['resumo', 'Estoque'], ['precos', 'Comparar preços'], ['editar', 'Editar']]} />}
      {tab === 'resumo' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3">
            <Stat label="Em estoque" value={qtyFmt(p.stock_qty, p.unit)} tone={p.stock_qty <= p.min_stock && p.min_stock > 0 ? 'bad' : undefined} />
            <Stat label="Custo médio" value={costFmt(p.avg_cost, p.unit)} />
          </div>
          <div className="card p-4">
            <div className="font-semibold">Contagem de estoque</div>
            <p className="mb-3 text-sm text-ink-3">Informe o que há de verdade na prateleira. A diferenca mostra o consumo real e ajusta as sugestões da ficha dos serviços.</p>
            <div className="flex gap-2">
              <NumInput className="flex-1" suffix={p.unit} value={count} onChange={setCount} placeholder={String(Math.round(p.stock_qty))} />
              <Btn kind="primary" busy={act.busy} disabled={count === null} onClick={() => act.run(async () => { await api(`/products/${id}/count`, { body: { qty: count } }); setCount(null); reload(); onChanged() }, 'Contagem registrada')}>Registrar</Btn>
            </div>
          </div>
          {p.services.length > 0 && (
            <div>
              <div className="mb-2 font-semibold">Usado em</div>
              <div className="card divide-y divide-line text-sm">{p.services.map((s: any) => <div key={s.id} className="flex justify-between px-4 py-2.5"><span>{s.name}</span><span className="tabular-nums text-ink-2">{qtyFmt(s.qty, p.unit)} por carro - {money(s.qty * p.avg_cost)}</span></div>)}</div>
            </div>
          )}
          <div>
            <div className="mb-2 font-semibold">Movimentações</div>
            {!p.moves.length ? <p className="text-sm text-ink-3">Nenhuma movimentação ainda.</p> : (
              <div className="card divide-y divide-line text-sm">
                {p.moves.map((m: any) => (
                  <div key={m.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                    <span><span className="font-medium">{TYPE[m.type] || m.type}</span>{m.ref_type === 'os' && ` - OS ${m.ref_id}`}{m.note ? <span className="text-ink-3"> - {m.note}</span> : null}<span className="block text-xs text-ink-3">{dateBr(m.created_at.replace(' ', 'T') + 'Z', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span></span>
                    <span className={cx('font-medium tabular-nums', m.qty < 0 ? 'text-ink-2' : 'text-accent')}>{m.qty > 0 ? '+' : ''}{qtyFmt(m.qty, p.unit)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
      {tab === 'precos' && (prices.loading || !prices.data ? <Spinner /> : (
        <div className="space-y-5">
          <p className="text-sm text-ink-2">Buscando por <b>{prices.data.term}</b>. Você paga hoje {costFmt(p.avg_cost, p.unit)}.</p>
          {session.features.ai && (
            <div>
              <Btn kind="primary" busy={ai.busy} onClick={() => ai.run(async () => setOffers((await api(`/products/${id}/prices?ai=1`)).offers))}><Search size={16} /> Buscar ofertas mais baratas</Btn>
              {ai.busy && <p className="mt-2 text-sm text-ink-3">Pesquisando nas lojas. Pode levar até um minuto.</p>}
              {offers && (offers.length ? (
                <div className="card mt-3 divide-y divide-line">
                  {offers.map((o, i) => (
                    <a key={i} href={o.url} target="_blank" rel="noreferrer" className="flex items-center gap-3 p-3.5 active:bg-sunken">
                      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{o.title}</span><span className="block text-xs text-ink-3">{o.store} - {o.pack}</span></span>
                      <span className="font-semibold tabular-nums">{money(o.price)}</span><ExternalLink size={15} className="shrink-0 text-ink-3" />
                    </a>
                  ))}
                </div>
              ) : <p className="mt-3 text-sm text-ink-3">Nenhuma oferta encontrada. Tente pelos atalhos abaixo.</p>)}
              {offers && offers.length > 0 && <p className="mt-2 text-xs text-ink-3">Preços encontrados na web no momento da busca. Confira frete e embalagem na loja.</p>}
            </div>
          )}
          <div>
            <div className="mb-2 text-sm font-medium">Abrir a busca já ordenada pelo menor preço</div>
            <div className="grid grid-cols-2 gap-2">{prices.data.links.map((l: any) => <a key={l.store} className="btn" href={l.url} target="_blank" rel="noreferrer">{l.store} <ExternalLink size={15} /></a>)}</div>
          </div>
        </div>
      ))}
      {tab === 'editar' && edit && (
        <div className="space-y-4">
          <ProductFields p={edit} set={setEdit} />
          <Field label="Termo para comparar preços" hint="Como você buscaria este produto em uma loja online."><Input value={edit.search_term || ''} onChange={e => setEdit({ ...edit, search_term: e.target.value })} placeholder={[p.name, p.brand].filter(Boolean).join(' ')} /></Field>
          <div className="flex justify-between gap-2">
            <Btn kind="primary" busy={act.busy} onClick={() => act.run(async () => { await api(`/products/${id}`, { method: 'PUT', body: edit }); reload(); onChanged(); setTab('resumo') }, 'Produto salvo')}>Salvar</Btn>
            <Btn kind="danger" onClick={() => confirm('Arquivar este produto?') && act.run(async () => { await api(`/products/${id}`, { method: 'DELETE' }); onChanged(); onClose() })}><Trash2 size={16} /> Arquivar</Btn>
          </div>
        </div>
      )}
    </Sheet>
  )
}

/** Conferência da nota: cada linha vira entrada de estoque de um produto (existente ou novo). */
function PurchaseSheet({ draft, products, onClose, onSaved }: { draft: Draft; products: any[]; onClose: () => void; onSaved: () => void }) {
  const [d, setD] = useState(draft)
  const act = useAction()
  const line = (i: number, patch: Partial<Line>) => setD(x => ({ ...x, items: x.items.map((it, j) => (j === i ? { ...it, ...patch } : it)) }))
  const sum = d.items.reduce((a, i) => a + (i.total || 0), 0)
  const save = () => act.run(async () => { await api('/purchases', { body: { ...d, total: d.total || sum } }); onSaved() }, 'Compra registrada e estoque atualizado')
  return (
    <Sheet open onClose={onClose} title={draft.source === 'manual' ? 'Compra manual' : 'Confira a nota'} wide
      footer={<Btn kind="primary" size="lg" className="flex-1" busy={act.busy} disabled={!d.items.some(i => i.total > 0)} onClick={save}>Confirmar entrada - {money(d.total || sum)}</Btn>}>
      <div className="space-y-5">
        {draft.source !== 'manual' && <div className="rounded-xl bg-info-soft p-3.5 text-sm text-info">{draft.source === 'xml' ? 'Itens lidos do XML da nota.' : 'Itens lidos pela IA.'} Confira o produto, a embalagem e o valor de cada linha antes de confirmar.</div>}
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Fornecedor"><Input value={d.supplier} onChange={e => setD({ ...d, supplier: e.target.value })} /></Field>
          <Field label="Data"><Input type="date" value={d.date} onChange={e => setD({ ...d, date: e.target.value })} /></Field>
          <Field label="Número da nota"><Input value={d.invoice_number} onChange={e => setD({ ...d, invoice_number: e.target.value })} /></Field>
        </div>
        <div className="space-y-3">
          {d.items.map((it, i) => {
            const base = (it.quantity || 0) * (it.pack_size || 0)
            return (
              <div key={i} className="card space-y-3 p-3.5">
                <div className="flex gap-2">
                  <Input placeholder="Descrição do item" value={it.description} onChange={e => line(i, { description: e.target.value })} />
                  <button className="btn w-11 shrink-0 px-0" aria-label="Remover linha" onClick={() => setD(x => ({ ...x, items: x.items.filter((_, j) => j !== i) }))}><Trash2 size={16} /></button>
                </div>
                <Field label="Produto no estoque">
                  <select className="input" value={it.product_id ?? ''} onChange={e => { const p = products.find(p => p.id === Number(e.target.value)); line(i, { product_id: p?.id ?? null, unit: p?.unit ?? it.unit }) }}>
                    <option value="">Criar produto novo com esta descrição</option>
                    {products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </Field>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <Field label="Embalagens"><NumInput value={it.quantity} onChange={n => line(i, { quantity: n ?? 0 })} /></Field>
                  <Field label="Conteúdo de cada"><NumInput value={it.pack_size} onChange={n => line(i, { pack_size: n ?? 0 })} suffix={it.unit} /></Field>
                  <Field label="Unidade"><select className="input" value={it.unit} disabled={Boolean(it.product_id)} onChange={e => line(i, { unit: e.target.value })}><option value="ml">ml</option><option value="g">g</option><option value="un">un</option></select></Field>
                  <Field label="Valor da linha"><NumInput prefix="R$" value={it.total} onChange={n => line(i, { total: n ?? 0 })} /></Field>
                </div>
                {base > 0 && it.total > 0 && <div className="text-xs text-ink-3">Entrada de {qtyFmt(base, it.unit)} a {costFmt(it.total / base, it.unit)}</div>}
              </div>
            )
          })}
          <Btn kind="ghost" onClick={() => setD(x => ({ ...x, items: [...x.items, { description: '', product_id: null, quantity: 1, pack_size: 1000, unit: 'ml', total: 0 }] }))}><Plus size={18} /> Adicionar linha</Btn>
        </div>
      </div>
    </Sheet>
  )
}
