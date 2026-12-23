import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CalendarDays, Check, ChevronLeft, ChevronRight, Globe, Link2, MessageCircle, Plus, Search } from 'lucide-react'
import { addDays, api, dateBr, phoneBr, plateBr, today, useDebounced, useLoad, waLink, weekdayBr, appUrl } from '../lib'
import { Badge, Btn, Empty, Field, Input, Page, Plate, Sheet, Spinner, cx, useAction, useToast } from '../ui'
import { SlotPicker } from './Public'

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
const weekStart = (d: string) => addDays(d, -new Date(d + 'T12:00').getDay())

export default function Agenda() {
  const nav = useNavigate()
  const toast = useToast()
  const [day, setDay] = useState(today())
  const start = weekStart(day)
  const week = Array.from({ length: 7 }, (_, i) => addDays(start, i))
  const settings = useLoad<any>('/settings')
  const appts = useLoad<any[]>(`/appointments?from=${start}&to=${week[6]}`, { every: 60000 })
  const [sel, setSel] = useState<any>(null)
  const [creating, setCreating] = useState(false)
  const act = useAction()
  const active = (a: any) => !['cancelado', 'faltou'].includes(a.status)
  const occupancy = useMemo(() => Object.fromEntries(week.map(d => {
    const h = settings.data?.hours?.[new Date(d + 'T12:00').getDay()]
    const cap = h ? (toMin(h[1]) - toMin(h[0])) * settings.data.capacity : 0
    const booked = (appts.data || []).filter(a => a.start_at.startsWith(d) && active(a)).reduce((s, a) => s + toMin(a.end_at.slice(11)) - toMin(a.start_at.slice(11)), 0)
    return [d, { cap, cars: (appts.data || []).filter(a => a.start_at.startsWith(d) && active(a)).length, pct: cap ? Math.min(100, Math.round((booked / cap) * 100)) : 0 }]
  })), [appts.data, settings.data, start])
  const list = (appts.data || []).filter(a => a.start_at.startsWith(day))
  const setStatus = (status: string, ok: string) => act.run(async () => { await api(`/appointments/${sel.id}`, { method: 'PUT', body: { status } }); setSel(null); appts.reload() }, ok)
  const copyLink = async () => { await navigator.clipboard.writeText(appUrl(`/agendar`)); toast('Link de agendamento copiado') }

  return (
    <Page title="Agenda" sub={`${weekdayBr(day)}, ${dateBr(day, { day: 'numeric', month: 'long' })}`}
      actions={<><Btn onClick={copyLink} aria-label="Copiar link de agendamento online"><Link2 size={18} /><span className="max-sm:sr-only">Link para o cliente</span></Btn><Btn kind="primary" aria-label="Novo agendamento" onClick={() => setCreating(true)}><Plus size={18} /><span className="max-sm:sr-only">Agendar</span></Btn></>}>
      <div className="mb-5 flex items-stretch gap-1.5">
        <button className="btn w-10 shrink-0 px-0" aria-label="Semana anterior" onClick={() => setDay(addDays(day, -7))}><ChevronLeft size={18} /></button>
        <div className="grid flex-1 grid-cols-7 gap-1.5">
          {week.map(d => {
            const o = occupancy[d]
            return (
              <button key={d} onClick={() => setDay(d)} aria-pressed={d === day} className={cx('flex min-w-0 cursor-pointer flex-col items-center rounded-xl border px-0.5 py-2', d === day ? 'border-ink bg-ink text-on-ink' : 'border-line bg-surface', !o?.cap && d !== day && 'opacity-50')}>
                <span className="text-xs opacity-70">{weekdayBr(d, 'short')}</span>
                <span className={cx('font-semibold tabular-nums', d === today() && d !== day && 'text-accent-ink')}>{d.slice(8)}</span>
                <span className="mt-1.5 h-1 w-full max-w-10 overflow-hidden rounded-full bg-ink-3/25" title={`${o?.pct ?? 0}% ocupado`}><span className={cx('block h-full rounded-full', d === day ? 'bg-on-ink' : 'bg-accent')} style={{ width: `${o?.pct ?? 0}%` }} /></span>
                <span className="mt-0.5 text-xs whitespace-nowrap tabular-nums opacity-70">{o?.cap ? (o.cars ? <>{o.cars}<span className="max-sm:sr-only"> {o.cars === 1 ? 'carro' : 'carros'}</span></> : <><span className="sm:hidden">0</span><span className="max-sm:sr-only">livre</span></>) : <><span aria-hidden="true" className="sm:hidden">–</span><span className="max-sm:sr-only">fechado</span></>}</span>
              </button>
            )
          })}
        </div>
        <button className="btn w-10 shrink-0 px-0" aria-label="Próxima semana" onClick={() => setDay(addDays(day, 7))}><ChevronRight size={18} /></button>
      </div>
      {day !== today() && <button className="btn btn-sm btn-ghost mb-3" onClick={() => setDay(today())}>Voltar para hoje</button>}

      {appts.loading ? <Spinner /> : !list.length
        ? <Empty icon={<CalendarDays />} title="Nenhum agendamento neste dia" text={occupancy[day]?.cap ? 'Todos os horários estão livres.' : 'A loja está fechada neste dia.'}><Btn onClick={() => setCreating(true)}><Plus size={16} /> Agendar</Btn></Empty>
        : <div className="space-y-2.5">
            <p className="text-sm text-ink-3"><b className="font-semibold text-ink">{list.filter(active).length} {list.filter(active).length === 1 ? 'veículo agendado' : 'veículos agendados'}</b> · {occupancy[day]?.pct ?? 0}% da capacidade do dia</p>
            {list.map(a => (
              <button key={a.id} onClick={() => setSel(a)} className={cx('card flex w-full cursor-pointer items-center gap-4 p-4 text-left hover:bg-sunken active:bg-sunken', !active(a) && 'opacity-55')}>
                <div className="w-14 shrink-0 text-center"><div className="text-lg font-bold tabular-nums">{a.start_at.slice(11)}</div><div className="text-sm text-ink-3">até {a.end_at.slice(11)}</div></div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><Plate value={a.plate} /><span className="font-semibold">{[a.model, a.color].filter(Boolean).join(' · ') || (a.plate ? '' : 'Veículo a definir')}</span><span className="text-sm text-ink-3">porte {a.size}</span></div>
                  <div className="mt-1 flex items-center gap-1.5 truncate text-ink-2">{a.name || 'Cliente'}{a.source === 'whatsapp' && <MessageCircle size={14} className="shrink-0 text-ok" aria-label="Agendado pelo WhatsApp" />}{a.source === 'web' && <Globe size={14} className="shrink-0 text-info" aria-label="Agendado pelo link" />}</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-3"><span>{a.services.join(', ') || 'Serviço a definir'}</span><Badge status={a.order_id && a.status === 'confirmado' ? 'em_andamento' : a.status}>{a.order_id && a.status === 'confirmado' ? 'No pátio' : undefined}</Badge></div>
                </div>
                <ChevronRight size={20} className="shrink-0 text-ink-3" aria-hidden="true" />
              </button>
            ))}
          </div>}

      <Sheet open={Boolean(sel)} onClose={() => setSel(null)} title="Agendamento">
        {sel && (
          <div className="space-y-4">
            <div>
              <div className="text-lg font-semibold">{sel.name || 'Cliente'}</div>
              <div className="text-sm text-ink-2">{weekdayBr(sel.start_at.slice(0, 10))}, {dateBr(sel.start_at.slice(0, 10))} - {sel.start_at.slice(11)} às {sel.end_at.slice(11)}</div>
              <div className="mt-2 flex items-center gap-2 text-sm"><Plate value={sel.plate} /><span className="font-medium">{[sel.model, sel.color].filter(Boolean).join(' · ') || (sel.plate ? '' : 'Veículo a definir')}</span><span className="text-ink-3">porte {sel.size}</span></div>
              <div className="mt-1 text-sm text-ink-3">{sel.services.join(', ') || 'Serviço a definir'}</div>
              {sel.client_phone && <div className="text-sm text-ink-3">{phoneBr(sel.client_phone)}</div>}
              {sel.notes && <div className="mt-2 rounded-xl bg-sunken p-3 text-sm">{sel.notes}</div>}
            </div>
            <div className="grid gap-2">
              {sel.order_id
                ? <Btn kind="primary" size="lg" onClick={() => nav(`/ordens/${sel.order_id}`)}>Abrir ordem de serviço</Btn>
                : active(sel) && sel.status !== 'concluido' && <Btn kind="accent" size="lg" onClick={() => nav(`/checkin?agendamento=${sel.id}`)}>Fazer check-in</Btn>}
              {sel.client_phone && <a className="btn" href={waLink(sel.client_phone, `Olá, ${(sel.name || '').split(' ')[0]}! Passando para confirmar seu horário de ${dateBr(sel.start_at.slice(0, 10))} às ${sel.start_at.slice(11)}.`)} target="_blank" rel="noreferrer"><MessageCircle size={18} /> Confirmar pelo WhatsApp</a>}
              {!sel.order_id && sel.status === 'agendado' && <Btn busy={act.busy} onClick={() => setStatus('confirmado', 'Agendamento confirmado')}><Check size={18} /> Marcar como confirmado</Btn>}
              {!sel.order_id && active(sel) && (
                <div className="grid grid-cols-2 gap-2">
                  <Btn onClick={() => setStatus('faltou', 'Marcado como não veio')}>Não veio</Btn>
                  <Btn kind="danger" onClick={() => setStatus('cancelado', 'Agendamento cancelado')}>Cancelar</Btn>
                </div>
              )}
              {!active(sel) && <Btn onClick={() => setStatus('agendado', 'Agendamento reativado')}>Reativar agendamento</Btn>}
            </div>
          </div>
        )}
      </Sheet>
      {creating && <NewAppointment day={day} onClose={() => setCreating(false)} onDone={d => { setCreating(false); setDay(d); appts.reload() }} />}
    </Page>
  )
}

function NewAppointment({ day, onClose, onDone }: { day: string; onClose: () => void; onDone: (date: string) => void }) {
  const services = useLoad<any[]>('/services')
  const [term, setTerm] = useState('')
  const q = useDebounced(term.trim())
  const found = useLoad<any[]>(q.length >= 2 ? `/clients?q=${encodeURIComponent(q)}` : null)
  const [client, setClient] = useState<any>(null)
  const [vehicleId, setVehicleId] = useState<number | null>(null)
  const [phone, setPhone] = useState('')
  const [picked, setPicked] = useState<number[]>([])
  const [size, setSize] = useState('P')
  const [date, setDate] = useState(day >= today() ? day : '')
  const [time, setTime] = useState('')
  const [notes, setNotes] = useState('')
  const act = useAction()
  const save = () => act.run(async () => {
    await api('/appointments', { body: { client_id: client?.id, vehicle_id: client ? vehicleId : null, client_name: client ? null : term.trim(), phone: client ? null : phone, date, time, service_ids: picked, size, notes } })
    onDone(date)
  }, 'Agendado')
  return (
    <Sheet open onClose={onClose} title="Novo agendamento" wide
      footer={<Btn kind="primary" size="lg" className="flex-1" busy={act.busy} disabled={!time || (!client && term.trim().length < 2)} onClick={save}>{time ? `Agendar ${dateBr(date)} às ${time}` : 'Escolha um horário'}</Btn>}>
      <div className="space-y-6">
        <div>
          <div className="label">Cliente</div>
          {client ? (<>
            <div className="card flex items-center justify-between gap-3 p-3.5"><div><div className="font-medium">{client.name}</div><div className="text-sm text-ink-3">{phoneBr(client.phone)}</div></div><Btn size="sm" onClick={() => setClient(null)}>Trocar</Btn></div>
            {client.vehicles?.length > 0 && (
              <div className="mt-3"><div className="label">Veículo</div>
                <div className="flex flex-wrap gap-2">{client.vehicles.map((v: any) => <button key={v.id} type="button" aria-pressed={vehicleId === v.id} onClick={() => { setVehicleId(v.id); setSize(v.size) }} className={cx('chip', vehicleId === v.id && 'chip-on')}>{[plateBr(v.plate), v.model].filter(Boolean).join(' · ') || 'Sem placa'}</button>)}</div>
              </div>
            )}
          </>) : (
            <>
              <div className="relative"><Search size={18} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-3" /><input autoFocus className="input pl-10" placeholder="Buscar ou digitar o nome" value={term} onChange={e => setTerm(e.target.value)} /></div>
              {Boolean(found.data?.length) && (
                <div className="card mt-2 divide-y divide-line">
                  {found.data!.slice(0, 5).map(c => <button key={c.id} className="flex w-full cursor-pointer justify-between gap-3 p-3 text-left text-sm active:bg-sunken" onClick={() => { setClient(c); setVehicleId(c.vehicles[0]?.id ?? null); if (c.vehicles[0]) setSize(c.vehicles[0].size) }}><span className="font-medium">{c.name}</span><span className="text-ink-3">{phoneBr(c.phone) || plateBr(c.vehicles[0]?.plate)}</span></button>)}
                </div>
              )}
              {q.length >= 2 && !found.loading && <div className="form mt-3"><Field label="Telefone" hint="Para cadastrar o cliente novo."><Input type="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="(41) 99999-9999" /></Field></div>}
            </>
          )}
        </div>
        <div>
          <div className="label">Serviços (opcional)</div>
          <div className="flex flex-wrap gap-2">
            {(services.data || []).map(s => { const on = picked.includes(s.id); return <button key={s.id} aria-pressed={on} onClick={() => setPicked(on ? picked.filter(i => i !== s.id) : [...picked, s.id])} className={cx('chip', on && 'chip-on')}>{s.name}</button> })}
          </div>
        </div>
        <div>
          <div className="label">Porte</div>
          <div className="flex gap-2">{['P', 'M', 'G'].map(k => <button key={k} aria-pressed={size === k} onClick={() => setSize(k)} className={cx('chip w-14 justify-center', size === k && 'chip-on')}>{k}</button>)}</div>
        </div>
        <div>
          <div className="label">Dia e horário</div>
          <SlotPicker endpoint="/availability" services={picked} size={size} date={date} time={time} onChange={(d, t) => { setDate(d); setTime(t) }} />
        </div>
        <div className="form"><Field label="Observações (opcional)"><Input value={notes} onChange={e => setNotes(e.target.value)} /></Field></div>
      </div>
    </Sheet>
  )
}
