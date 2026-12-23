import { useState } from 'react'
import { addDays, dateBr, today } from './lib'
import { cx } from './ui'

export type Period = { from: string; to: string; key: string }
const month = (offset: number): Period => {
  const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + offset)
  const from = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`
  const end = new Date(d.getFullYear(), d.getMonth() + 1, 0)
  const to = offset === 0 ? today() : `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(end.getDate()).padStart(2, '0')}`
  return { from, to, key: offset === 0 ? 'mes' : 'mes_passado' }
}
export const thisMonth = () => month(0)

/** Filtro de período: uma linha acima dos numeros, igual em Financeiro e Painel. */
export function PeriodPicker({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  const presets: [string, string, () => Period][] = [
    ['hoje', 'Hoje', () => ({ from: today(), to: today(), key: 'hoje' })],
    ['7d', '7 dias', () => ({ from: addDays(today(), -6), to: today(), key: '7d' })],
    ['mes', 'Este mês', () => month(0)],
    ['mes_passado', 'Mês passado', () => month(-1)],
  ]
  return (
    <div className="mb-5 flex flex-wrap items-center gap-2">
      {presets.map(([k, label, fn]) => <button key={k} aria-pressed={value.key === k} onClick={() => onChange(fn())} className={cx('chip', value.key === k && 'chip-on')}>{label}</button>)}
      <div className="flex items-center gap-1.5 text-sm text-ink-3">
        <input type="date" aria-label="De" className="input min-h-10 w-auto px-2 text-sm" value={value.from} max={value.to} onChange={e => e.target.value && onChange({ ...value, from: e.target.value, key: 'custom' })} />
        a
        <input type="date" aria-label="Até" className="input min-h-10 w-auto px-2 text-sm" value={value.to} min={value.from} onChange={e => e.target.value && onChange({ ...value, to: e.target.value, key: 'custom' })} />
      </div>
    </div>
  )
}

/** Colunas de uma única serie, com dica ao passar o dedo ou o mouse e tabela alternativa. */
export function DayBars({ data, max, unit, format }: { data: { date: string; value: number; note?: string }[]; max?: number; unit: string; format: (n: number) => string }) {
  const [hover, setHover] = useState<number | null>(null)
  const [table, setTable] = useState(false)
  const top = max ?? Math.max(1, ...data.map(d => d.value))
  const every = Math.ceil(data.length / 8)
  const h = hover !== null ? data[hover] : null
  return (
    <div>
      <div className="mb-2 flex h-5 items-center justify-between text-xs text-ink-3">
        <span>{h ? <><b className="text-ink">{format(h.value)}</b> em {dateBr(h.date, { weekday: 'short', day: '2-digit', month: '2-digit' })}{h.note ? ` - ${h.note}` : ''}</> : unit}</span>
        <button className="cursor-pointer underline" onClick={() => setTable(!table)}>{table ? 'Ver gráfico' : 'Ver tabela'}</button>
      </div>
      {table ? (
        <div className="max-h-64 overflow-y-auto">
          <table className="w-full"><tbody>{data.map(d => <tr key={d.date}><td className="td py-2">{dateBr(d.date, { weekday: 'short', day: '2-digit', month: '2-digit' })}</td><td className="td num py-2">{format(d.value)}</td><td className="td num py-2 text-ink-3">{d.note}</td></tr>)}</tbody></table>
        </div>
      ) : (
        <>
          <div className="relative h-40 border-b border-line" onMouseLeave={() => setHover(null)}>
            {[0.5, 1].map(g => <div key={g} className="absolute inset-x-0 border-t border-dashed border-line" style={{ bottom: `${g * 100}%` }}><span className="absolute -top-2 right-0 bg-surface pl-1 text-[10px] text-ink-3">{format(top * g)}</span></div>)}
            <div className="absolute inset-0 flex items-end gap-0.5 pr-9">
              {data.map((d, i) => (
                <div key={d.date} className="flex h-full flex-1 cursor-default items-end justify-center" onMouseEnter={() => setHover(i)} onTouchStart={() => setHover(i)}>
                  <div className={cx('w-full max-w-7 rounded-t bg-accent', hover !== null && hover !== i && 'opacity-45')} style={{ height: `${Math.min(100, (d.value / top) * 100)}%`, minHeight: d.value > 0 ? 2 : 0 }} />
                </div>
              ))}
            </div>
          </div>
          <div className="mt-1 flex gap-0.5 pr-9 text-[10px] text-ink-3">
            {data.map((d, i) => <div key={d.date} className="flex-1 overflow-visible text-center whitespace-nowrap">{i % every === 0 ? d.date.slice(8) + '/' + d.date.slice(5, 7) : ''}</div>)}
          </div>
        </>
      )}
    </div>
  )
}

/** Barras horizontais com o valor escrito ao lado: para comparar poucas categorias. */
export function HBars({ data, format }: { data: { label: string; value: number }[]; format: (n: number) => string }) {
  const top = Math.max(1, ...data.map(d => d.value))
  return (
    <div className="space-y-2.5">
      {data.map(d => (
        <div key={d.label}>
          <div className="mb-1 flex justify-between gap-3 text-sm"><span className="truncate">{d.label}</span><span className="tabular-nums text-ink-2">{format(d.value)}</span></div>
          <div className="h-2 rounded-full bg-sunken"><div className="h-full rounded-full bg-accent" style={{ width: `${(d.value / top) * 100}%`, minWidth: d.value > 0 ? 4 : 0 }} /></div>
        </div>
      ))}
    </div>
  )
}
