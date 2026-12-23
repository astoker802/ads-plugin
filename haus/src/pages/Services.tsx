import { useEffect, useState } from 'react'
import { Plus, Sparkles, Trash2 } from 'lucide-react'
import { api, costFmt, dur, money, qtyFmt, useLoad } from '../lib'
import { useSession } from '../main'
import { Badge, Btn, Empty, ErrorBox, Field, Input, NumInput, Page, Sheet, Spinner, cx, useAction } from '../ui'

const blank = { name: '', category: '', description: '', duration_min: 60, price_p: 0, price_m: null, price_g: null, price_on_request: 0, active: 1, recipe: [] as any[] }

export default function Services() {
  const session = useSession()
  const canEdit = session.can('gerente')
  const list = useLoad<any[]>(`/services${canEdit ? '?all=1' : ''}`)
  const [edit, setEdit] = useState<any>(null)
  return (
    <Page title="Serviços" sub="Preços por porte, tempo previsto e consumo de produtos de cada serviço."
      actions={canEdit && <Btn kind="primary" onClick={() => setEdit({ ...blank })}><Plus size={18} /><span className="hidden sm:inline">Novo serviço</span></Btn>}>
      {list.loading ? <Spinner /> : list.error ? <ErrorBox msg={list.error} retry={list.reload} /> : !list.data?.length ? <Empty title="Nenhum serviço cadastrado" /> : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[640px]">
            <thead><tr><th className="th">Serviço</th><th className="th num">Tempo</th><th className="th num">P</th><th className="th num">M</th><th className="th num">G</th>{canEdit && <><th className="th num">Custo de produtos</th><th className="th num">Margem</th></>}</tr></thead>
            <tbody>
              {list.data.map(s => {
                const margin = s.price_p > 0 ? Math.round(((s.price_p - s.cost) / s.price_p) * 100) : null
                return (
                  <tr key={s.id} className={cx(canEdit && 'cursor-pointer hover:bg-bg', !s.active && 'opacity-50')} onClick={() => canEdit && setEdit({ ...s, recipe: s.recipe.map((r: any) => ({ ...r })) })}>
                    <td className="td"><div className="font-medium">{s.name} {!s.active && <Badge>Inativo</Badge>}</div><div className="text-xs text-ink-3">{s.category}</div></td>
                    <td className="td num">{dur(s.duration_min)}</td>
                    {s.price_on_request ? <td className="td num text-ink-3" colSpan={3}>Sob consulta</td> : <><td className="td num">{money(s.price_p)}</td><td className="td num">{money(s.price_m ?? s.price_p)}</td><td className="td num">{money(s.price_g ?? s.price_m ?? s.price_p)}</td></>}
                    {canEdit && <><td className="td num">{s.recipe.length ? money(s.cost) : <span className="text-ink-3">Sem ficha</span>}</td><td className="td num">{s.recipe.length && margin !== null ? `${margin}%` : '-'}</td></>}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {edit && <ServiceSheet value={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); list.reload() }} />}
    </Page>
  )
}

function ServiceSheet({ value, onClose, onSaved }: { value: any; onClose: () => void; onSaved: () => void }) {
  const session = useSession()
  const [s, setS] = useState(value)
  const products = useLoad<any[]>('/products')
  const tips = useLoad<any[]>(value.id ? `/services/${value.id}/suggestions` : null)
  const [aiTips, setAiTips] = useState<any[] | null>(null)
  const act = useAction(), ai = useAction()
  const set = (k: string, v: unknown) => setS((x: any) => ({ ...x, [k]: v }))
  const prod = (id: number) => products.data?.find(p => p.id === id)
  const setQty = (pid: number, qty: number) => setS((x: any) => ({ ...x, recipe: x.recipe.some((r: any) => r.product_id === pid) ? x.recipe.map((r: any) => (r.product_id === pid ? { ...r, qty } : r)) : [...x.recipe, { product_id: pid, qty }] }))
  const cost = s.recipe.reduce((a: number, r: any) => a + (r.qty || 0) * (prod(r.product_id)?.avg_cost ?? 0), 0)
  const free = (products.data || []).filter(p => !s.recipe.some((r: any) => r.product_id === p.id))
  useEffect(() => setAiTips(null), [value.id])
  const save = () => act.run(async () => { await api(value.id ? `/services/${value.id}` : '/services', { method: value.id ? 'PUT' : 'POST', body: s }); onSaved() }, 'Serviço salvo')
  return (
    <Sheet open onClose={onClose} title={value.id ? 'Editar serviço' : 'Novo serviço'} wide
      footer={<>
        {value.id && <Btn onClick={() => set('active', s.active ? 0 : 1)}>{s.active ? 'Desativar' : 'Reativar'}</Btn>}
        <Btn kind="primary" className="flex-1" busy={act.busy} disabled={!s.name.trim()} onClick={save}>Salvar</Btn>
      </>}>
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome"><Input value={s.name} onChange={e => set('name', e.target.value)} /></Field>
          <Field label="Categoria"><Input value={s.category || ''} onChange={e => set('category', e.target.value)} placeholder="Ex.: Lavagem, Pintura, Interior" /></Field>
          <Field label="Descrição para o cliente (opcional)" className="sm:col-span-2"><Input value={s.description || ''} onChange={e => set('description', e.target.value)} /></Field>
          <Field label="Tempo previsto (porte P)" hint="Portes M e G aumentam o tempo pelo fator definido em Ajustes."><NumInput suffix="min" value={s.duration_min} onChange={n => set('duration_min', n ?? 0)} /></Field>
        </div>
        <div>
          <div className="mb-2 flex items-center justify-between"><h3 className="font-semibold">Valores por porte</h3>
            <label className="flex cursor-pointer items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5 accent-ink" checked={Boolean(s.price_on_request)} onChange={e => set('price_on_request', e.target.checked ? 1 : 0)} /> Sob consulta</label></div>
          <div className="grid grid-cols-3 gap-3">
            <Field label="P - Hatch / Sedan"><NumInput prefix="R$" value={s.price_p} onChange={n => set('price_p', n ?? 0)} /></Field>
            <Field label="M - SUV"><NumInput prefix="R$" value={s.price_m} onChange={n => set('price_m', n)} placeholder="igual ao P" /></Field>
            <Field label="G - Pickup / Van"><NumInput prefix="R$" value={s.price_g} onChange={n => set('price_g', n)} placeholder="igual ao M" /></Field>
          </div>
          {Boolean(s.price_on_request) && <p className="mt-2 text-xs text-ink-3">O valor é combinado no check-in; os valores acima servem de referência.</p>}
        </div>
        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <h3 className="font-semibold">Consumo de produtos por execução</h3>
            {session.features.ai && value.id && <Btn size="sm" busy={ai.busy} onClick={() => ai.run(async () => setAiTips(await api(`/services/${value.id}/suggest-recipe`, { body: {} })))}><Sparkles size={15} /> Sugerir com IA</Btn>}
          </div>
          <p className="mb-3 text-sm text-ink-3">Quanto de cada produto um carro de porte P consome. A cada entrega o sistema dá baixa no estoque e calcula o custo.</p>
          {Boolean(tips.data?.length) && (
            <div className="mb-3 rounded-xl bg-warn-soft p-3.5 text-sm text-warn">
              <div className="mb-2 font-medium">As contagens de estoque mostram um consumo diferente do previsto:</div>
              {tips.data!.map(t => (
                <div key={t.product_id} className="flex items-center justify-between gap-3 py-1">
                  <span>{t.name}: previsto {qtyFmt(t.predicted, t.unit)}, real {qtyFmt(t.real, t.unit)} ({t.pct > 0 ? '+' : ''}{t.pct}%)</span>
                  <Btn size="sm" onClick={() => setQty(t.product_id, t.suggested)}>Usar {qtyFmt(t.suggested, t.unit)}</Btn>
                </div>
              ))}
            </div>
          )}
          {aiTips && (
            <div className="mb-3 rounded-xl bg-info-soft p-3.5 text-sm text-info">
              <div className="mb-2 font-medium">{aiTips.length ? 'Sugestão da IA (estimativa inicial, confira antes de salvar):' : 'A IA não encontrou produtos do estoque usados neste serviço.'}</div>
              {aiTips.map(t => (
                <div key={t.product_id} className="flex items-center justify-between gap-3 py-1">
                  <span><b>{t.name}</b>: {qtyFmt(t.qty, t.unit)} - {t.reason}</span>
                  <Btn size="sm" onClick={() => setQty(t.product_id, t.qty)}>Usar</Btn>
                </div>
              ))}
              {aiTips.length > 1 && <Btn size="sm" className="mt-2" onClick={() => aiTips.forEach(t => setQty(t.product_id, t.qty))}>Usar todas</Btn>}
            </div>
          )}
          <div className="space-y-2">
            {s.recipe.map((r: any) => {
              const p = prod(r.product_id)
              return (
                <div key={r.product_id} className="flex items-center gap-2">
                  <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{p?.name ?? r.name}</div><div className="text-xs text-ink-3">{p ? `${costFmt(p.avg_cost, p.unit)} - custo ${money((r.qty || 0) * p.avg_cost)}` : ''}</div></div>
                  <NumInput className="w-32 shrink-0" suffix={p?.unit ?? r.unit} value={r.qty} onChange={n => setQty(r.product_id, n ?? 0)} />
                  <button className="btn w-11 shrink-0 px-0" aria-label="Remover produto" onClick={() => setS((x: any) => ({ ...x, recipe: x.recipe.filter((y: any) => y.product_id !== r.product_id) }))}><Trash2 size={16} /></button>
                </div>
              )
            })}
            {free.length > 0 ? (
              <select className="input" value="" onChange={e => e.target.value && setQty(Number(e.target.value), 0)} aria-label="Adicionar produto">
                <option value="">+ Adicionar produto</option>
                {free.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            ) : !products.data?.length && <p className="rounded-xl bg-sunken p-3.5 text-sm text-ink-2">Nenhum produto no estoque ainda. Envie uma nota de compra em Estoque para comecar.</p>}
          </div>
          {s.recipe.length > 0 && (
            <div className="mt-3 flex justify-between rounded-xl bg-sunken px-4 py-3 text-sm">
              <span>Custo de produtos por execução (P)</span>
              <span className="font-semibold tabular-nums">{money(cost)}{s.price_p > 0 && ` - margem ${Math.round(((s.price_p - cost) / s.price_p) * 100)}%`}</span>
            </div>
          )}
        </div>
      </div>
    </Sheet>
  )
}
