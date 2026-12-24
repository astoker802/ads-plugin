import { useState } from 'react'
import { Plus, Trash2, Wallet } from 'lucide-react'
import { EXPENSE_CATEGORIES, api, dateBr, money, today, useLoad } from '../lib'
import { Btn, Empty, ErrorBox, Field, Input, NumInput, Page, Section, Sheet, Spinner, Stat, cx, useAction } from '../ui'
import { HBars, PeriodPicker, thisMonth } from '../charts'

export default function Finance() {
  const [period, setPeriod] = useState(thisMonth())
  const qs = `from=${period.from}&to=${period.to}`
  const rep = useLoad<any>(`/reports/overview?${qs}`)
  const expenses = useLoad<any[]>(`/expenses?${qs}`)
  const [edit, setEdit] = useState<any>(null)
  const act = useAction()
  const t = rep.data?.totals
  const reload = () => { rep.reload(); expenses.reload() }
  const save = () => act.run(async () => { await api(edit.id ? `/expenses/${edit.id}` : '/expenses', { method: edit.id ? 'PUT' : 'POST', body: edit }); setEdit(null); reload() }, 'Despesa salva')
  return (
    <Page title="Financeiro" sub="Receita das ordens entregues, custo dos produtos consumidos e despesas."
      actions={<Btn kind="primary" onClick={() => setEdit({ date: today(), category: EXPENSE_CATEGORIES[0], description: '', amount: null })}><Plus size={18} /><span className="max-sm:sr-only">Nova despesa</span></Btn>}>
      <PeriodPicker value={period} onChange={setPeriod} />
      {rep.loading ? <Spinner /> : rep.error || !t ? <ErrorBox msg={rep.error || 'Sem dados'} retry={rep.reload} /> : (
        <>
          <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Receita" value={money(t.revenue)} sub={`${t.orders} ordens - ticket médio ${money(t.ticket)}`} />
            <Stat label="Custo de produtos" value={money(t.product_cost)} sub={t.revenue ? `${Math.round((t.product_cost / t.revenue) * 100)}% da receita` : 'Consumo das ordens entregues'} />
            <Stat label="Despesas" value={money(t.expenses)} />
            <Stat label="Lucro" value={money(t.profit)} tone={t.profit < 0 ? 'bad' : 'good'} sub={t.revenue ? `Margem de ${Math.round((t.profit / t.revenue) * 100)}%` : undefined} />
          </div>
          <p className="mb-7 text-xs text-ink-3">Lucro = receita - produtos consumidos - despesas. Compras de produtos no periodo: {money(t.purchases)} (viram custo conforme são consumidas). Descontos concedidos: {money(t.discounts)}.</p>
          <div className="grid gap-x-8 lg:grid-cols-2">
            <Section title="Despesas por categoria">
              {rep.data.expenses.length ? <div className="card p-4"><HBars data={rep.data.expenses.map((e: any) => ({ label: e.category, value: e.total }))} format={money} /></div> : <Empty title="Nenhuma despesa no período" />}
            </Section>
            <Section title="Recebimentos por forma de pagamento">
              {rep.data.payments.length ? <div className="card p-4"><HBars data={rep.data.payments.map((e: any) => ({ label: e.method, value: e.total }))} format={money} /></div> : <Empty title="Nenhuma ordem entregue no período" />}
            </Section>
          </div>
        </>
      )}
      <Section title="Despesas lancadas">
        {expenses.loading ? <Spinner /> : !expenses.data?.length
          ? <Empty icon={<Wallet />} title="Nenhuma despesa lancada no período" text="Lance aluguel, energia, salários e outros gastos para enxergar o lucro real."><Btn onClick={() => setEdit({ date: today(), category: EXPENSE_CATEGORIES[0], description: '', amount: null })}><Plus size={16} /> Nova despesa</Btn></Empty>
          : <div className="card divide-y divide-line">
              {expenses.data.map(e => (
                <button key={e.id} className="flex w-full cursor-pointer items-center gap-3 p-4 text-left active:bg-sunken" onClick={() => setEdit({ ...e, description: e.description || '' })}>
                  <span className="w-12 shrink-0 text-sm text-ink-3 tabular-nums">{dateBr(e.date)}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{e.description || e.category}</span><span className="block text-xs text-ink-3">{e.category}{e.user_name ? ` - ${e.user_name}` : ''}</span></span>
                  <span className="font-medium tabular-nums">{money(e.amount)}</span>
                </button>
              ))}
            </div>}
      </Section>
      <Sheet open={Boolean(edit)} onClose={() => setEdit(null)} title={edit?.id ? 'Editar despesa' : 'Nova despesa'}
        footer={<>
          {edit?.id && <Btn kind="danger" onClick={() => act.run(async () => { await api(`/expenses/${edit.id}`, { method: 'DELETE' }); setEdit(null); reload() }, 'Despesa excluida')}><Trash2 size={16} /></Btn>}
          <Btn kind="primary" className="flex-1" busy={act.busy} disabled={!edit?.amount} onClick={save}>Salvar</Btn>
        </>}>
        {edit && (
          <div className="form">
            <Field label="Valor"><NumInput prefix="R$" autoFocus value={edit.amount} onChange={n => setEdit({ ...edit, amount: n })} /></Field>
            <div className="field field-top"><div className="field-label">Categoria</div><div className="flex flex-wrap gap-2 py-2.5">{EXPENSE_CATEGORIES.map(c => <button key={c} aria-pressed={edit.category === c} onClick={() => setEdit({ ...edit, category: c })} className={cx('chip', edit.category === c && 'chip-on')}>{c}</button>)}</div></div>
            <Field label="Descrição (opcional)"><Input value={edit.description} onChange={e => setEdit({ ...edit, description: e.target.value })} /></Field>
            <Field label="Data"><Input type="date" value={edit.date} onChange={e => setEdit({ ...edit, date: e.target.value })} /></Field>
          </div>
        )}
      </Sheet>
    </Page>
  )
}
