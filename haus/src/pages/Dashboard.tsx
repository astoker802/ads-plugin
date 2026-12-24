import { useState } from 'react'
import { ROLES, dur, money, useLoad } from '../lib'
import { Badge, Empty, ErrorBox, Page, Section, Spinner, Stat, cx } from '../ui'
import { DayBars, PeriodPicker, thisMonth } from '../charts'

export default function Dashboard() {
  const [period, setPeriod] = useState(thisMonth())
  const rep = useLoad<any>(`/reports/overview?from=${period.from}&to=${period.to}`, { every: 120000 })
  const [metric, setMetric] = useState<'pct' | 'revenue'>('pct')
  const d = rep.data, t = d?.totals
  return (
    <Page title="Painel" sub="Ocupação da agenda, tempos, equipe e resultado de cada serviço.">
      <PeriodPicker value={period} onChange={setPeriod} />
      {rep.loading ? <Spinner /> : rep.error || !t ? <ErrorBox msg={rep.error || 'Sem dados'} retry={rep.reload} /> : (
        <>
          <div className="mb-7 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Ocupação da agenda" value={`${t.occupancy_pct}%`} sub="Horas agendadas sobre horas disponíveis" />
            <Stat label="Ordens entregues" value={t.orders} sub={`Ticket médio ${money(t.ticket)}`} />
            <Stat label="Permanência média" value={dur(t.avg_stay_min)} sub="Do check-in à entrega" />
            <Stat label="Execução média" value={dur(t.avg_exec_min)} sub="Do início ao veículo pronto" />
          </div>

          <Section title={metric === 'pct' ? 'Ocupação da agenda por dia' : 'Receita por dia'}
            action={<div className="flex gap-1.5">{([['pct', 'Ocupação'], ['revenue', 'Receita']] as const).map(([k, l]) => <button key={k} aria-pressed={metric === k} onClick={() => setMetric(k)} className={cx('chip min-h-8 px-3 text-xs', metric === k && 'chip-on')}>{l}</button>)}</div>}>
            <div className="card p-4">
              {metric === 'pct'
                ? <DayBars unit="Percentual das horas disponíveis que estão agendadas" max={100} format={n => `${Math.round(n)}%`} data={d.occupancy.map((o: any) => ({ date: o.date, value: o.pct, note: o.capacity ? `${dur(o.booked)} de ${dur(o.capacity)}` : 'fechado' }))} />
                : <DayBars unit="Receita das ordens entregues no dia" format={n => money(n)} data={d.occupancy.map((o: any) => ({ date: o.date, value: o.revenue, note: `${o.orders} ordem(ns)` }))} />}
            </div>
          </Section>

          <Section title="Resultado por serviço">
            {!d.services.length ? <Empty title="Nenhuma ordem entregue no período" /> : (
              <div className="card overflow-x-auto">
                <table className="w-full min-w-[720px]">
                  <thead><tr><th className="th">Serviço</th><th className="th num">Qtd.</th><th className="th num">Receita</th><th className="th num">Custo de produtos</th><th className="th num">Lucro</th><th className="th num">Margem</th><th className="th num">Tempo previsto</th><th className="th num">Tempo real</th></tr></thead>
                  <tbody>
                    {d.services.map((s: any) => {
                      const slow = s.actual_min !== null && s.actual_min > s.planned_min * 1.15
                      return (
                        <tr key={s.name}>
                          <td className="td font-medium">{s.name}</td>
                          <td className="td num">{s.count}</td>
                          <td className="td num">{money(s.revenue)}</td>
                          <td className="td num">{money(s.cost)}</td>
                          <td className="td num font-medium">{money(s.profit)}</td>
                          <td className="td num">{s.margin_pct}%</td>
                          <td className="td num">{dur(s.planned_min)}</td>
                          <td className="td num">{s.actual_min === null ? '-' : <span className="inline-flex items-center gap-1.5">{dur(s.actual_min)}{slow && <Badge cls="bg-warn-soft text-warn">acima</Badge>}</span>}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <p className="mt-2 text-xs text-ink-3">Tempo real: medido quando a equipe inicia e conclui cada serviço na ordem. Sem essa marcação, o tempo da ordem é dividido entre os serviços pelo tempo previsto. O lucro aqui desconta apenas os produtos; as despesas fixas estão em Financeiro.</p>
          </Section>

          <Section title="Equipe">
            <div className="card overflow-x-auto">
              <table className="w-full min-w-[520px]">
                <thead><tr><th className="th">Pessoa</th><th className="th num">Agora</th><th className="th num">Serviços feitos</th><th className="th num">Tempo em serviço</th><th className="th num">Receita gerada</th></tr></thead>
                <tbody>
                  {d.team.map((u: any) => (
                    <tr key={u.id}>
                      <td className="td"><div className="font-medium">{u.name}</div><div className="text-xs text-ink-3">{ROLES[u.role]}</div></td>
                      <td className="td num">{u.open_orders ? <Badge status="em_andamento">{u.open_orders} em atendimento</Badge> : <Badge status="pronto">Livre</Badge>}</td>
                      <td className="td num">{u.items}</td>
                      <td className="td num">{dur(u.minutes)}</td>
                      <td className="td num">{money(u.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        </>
      )}
    </Page>
  )
}
