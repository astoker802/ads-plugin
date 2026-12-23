import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Check, Printer } from 'lucide-react'
import { api, dateBr, dateTimeBr, dur, money, plateBr, useLoad, weekdayBr } from '../lib'
import { Badge, Btn, ErrorBox, Field, Input, Lightbox, Spinner, cx } from '../ui'

/** Escolha de dia e horário livres. Usado na agenda interna e no agendamento do cliente. */
export function SlotPicker({ endpoint, services, size, date, time, onChange, ignore }: { endpoint: string; services: number[]; size: string; date: string; time: string; onChange: (date: string, time: string) => void; ignore?: number }) {
  const qs = `services=${services.join(',')}&size=${size}${ignore ? `&ignore=${ignore}` : ''}`
  const days = useLoad<{ duration: number; days: { date: string; slots: number }[] }>(`${endpoint}?${qs}`)
  const slots = useLoad<{ slots: string[] }>(date ? `${endpoint}?${qs}&date=${date}` : null)
  useEffect(() => { if (!date && days.data?.days[0]) onChange(days.data.days[0].date, '') }, [days.data])
  useEffect(() => {
    if (!slots.data) return
    // Dia sem horário (ex.: hoje já encerrado): pula para o próximo dia livre
    if (!slots.data.slots.length && days.data?.days.length && !days.data.days.some(d => d.date === date)) onChange(days.data.days[0].date, '')
    else if (time && !slots.data.slots.includes(time)) onChange(date, '')
  }, [slots.data, days.data])
  if (days.loading) return <Spinner />
  if (!days.data?.days.length) return <div className="rounded-xl bg-sunken p-4 text-sm text-ink-2">Não ha horários livres nos próximos dias.</div>
  return (
    <div>
      <div className="mb-1 text-xs text-ink-3">Duração prevista: {dur(days.data.duration)}</div>
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 py-1.5">
        {days.data.days.map(d => (
          <button key={d.date} type="button" aria-pressed={d.date === date} onClick={() => onChange(d.date, '')} className={cx('flex min-w-[4.25rem] shrink-0 cursor-pointer flex-col items-center rounded-2xl border px-2 py-2.5', d.date === date ? 'border-ink bg-ink text-white' : 'border-line bg-surface')}>
            <span className="text-xs opacity-70">{weekdayBr(d.date, 'short')}</span>
            <span className="text-lg font-semibold tabular-nums">{d.date.slice(8)}</span>
            <span className="text-[11px] opacity-70">{d.slots} livres</span>
          </button>
        ))}
      </div>
      {date && (slots.loading ? <Spinner /> : (
        <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-6">
          {slots.data?.slots.map(h => <button key={h} type="button" aria-pressed={h === time} onClick={() => onChange(date, h)} className={cx('chip justify-center px-0 tabular-nums', h === time && 'chip-on')}>{h}</button>)}
          {!slots.data?.slots.length && <div className="col-span-full text-sm text-ink-3">Sem horários livres neste dia.</div>}
        </div>
      ))}
    </div>
  )
}

const Shell = ({ name, children }: { name?: string; children: React.ReactNode }) => (
  <div className="mx-auto min-h-full max-w-xl px-4 py-6">
    <div className="mb-6 flex items-center gap-2.5"><img src="/icon.svg" alt="" className="h-9 w-9 rounded-xl" /><span className="text-lg font-semibold tracking-tight">{name || 'Haus'}</span></div>
    {children}
  </div>
)
const Done = ({ title, text }: { title: string; text: string }) => (
  <div className="card flex flex-col items-center gap-2 p-8 text-center">
    <span className="mb-2 grid h-14 w-14 place-items-center rounded-full bg-accent-soft text-accent"><Check size={28} /></span>
    <h1 className="text-xl font-semibold">{title}</h1>
    <p className="text-sm text-ink-2">{text}</p>
  </div>
)

export function PublicBooking() {
  const info = useLoad<any>('/public/info')
  const [services, setServices] = useState<number[]>([])
  const [size, setSize] = useState('P')
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const [f, setF] = useState({ name: '', phone: '', plate: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState<any>(null)
  if (info.loading) return <Spinner />
  if (!info.data) return <Shell><ErrorBox msg={info.error || 'Não foi possível carregar.'} retry={info.reload} /></Shell>
  const d = info.data
  if (done) return <Shell name={d.business_name}><Done title="Agendamento confirmado" text={`${weekdayBr(date)}, ${dateBr(date, { day: 'numeric', month: 'long' })} às ${time}. Esperamos você!`} /></Shell>
  const price = (s: any) => (size === 'G' ? s.price_g ?? s.price_m ?? s.price_p : size === 'M' ? s.price_m ?? s.price_p : s.price_p)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setError('')
    try { setDone(await api('/public/booking', { body: { ...f, date, time, service_ids: services, size } })) }
    catch (err: any) { setError(err.message) }
    finally { setBusy(false) }
  }
  return (
    <Shell name={d.business_name}>
      <h1 className="text-2xl font-semibold tracking-tight">Agende seu horário</h1>
      <p className="mt-1 mb-6 text-sm text-ink-3">Escolha o serviço e veja os dias livres. Se ainda não sabe o servico, e só pular para os horários.</p>
      <form onSubmit={submit} className="space-y-7">
        <div>
          <h2 className="mb-2 font-semibold">1. Seu veículo</h2>
          <div className="grid grid-cols-3 gap-2">
            {(['P', 'M', 'G'] as const).map(k => <button key={k} type="button" aria-pressed={size === k} onClick={() => setSize(k)} className={cx('card min-h-14 cursor-pointer p-2 text-center text-xs leading-tight', size === k && 'border-ink bg-ink text-white')}>{d.size_labels[k]}</button>)}
          </div>
        </div>
        <div>
          <h2 className="mb-2 font-semibold">2. Serviço <span className="font-normal text-ink-3">(opcional)</span></h2>
          <div className="space-y-2">
            {d.services.map((s: any) => {
              const on = services.includes(s.id)
              return (
                <button key={s.id} type="button" aria-pressed={on} onClick={() => setServices(on ? services.filter(i => i !== s.id) : [...services, s.id])} className={cx('card flex w-full cursor-pointer items-center gap-3 p-3.5 text-left', on && 'border-accent ring-1 ring-accent')}>
                  <span className={cx('grid h-6 w-6 shrink-0 place-items-center rounded-full border', on ? 'border-accent bg-accent text-white' : 'border-ink-3/40')}>{on && <Check size={14} strokeWidth={3} />}</span>
                  <span className="min-w-0 flex-1"><span className="block font-medium">{s.name}</span>{s.description && <span className="block text-xs text-ink-3">{s.description}</span>}</span>
                  <span className="text-sm font-medium tabular-nums">{s.price_on_request ? 'Sob consulta' : money(price(s))}</span>
                </button>
              )
            })}
          </div>
        </div>
        <div>
          <h2 className="mb-2 font-semibold">3. Dia e horário</h2>
          <SlotPicker endpoint="/public/slots" services={services} size={size} date={date} time={time} onChange={(dt, t) => { setDate(dt); setTime(t) }} />
        </div>
        <div className="space-y-3">
          <h2 className="font-semibold">4. Seus dados</h2>
          <Field label="Nome"><Input required value={f.name} onChange={e => setF({ ...f, name: e.target.value })} autoComplete="name" /></Field>
          <Field label="WhatsApp com DDD"><Input required type="tel" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} autoComplete="tel" placeholder="(11) 99999-9999" /></Field>
          <Field label="Placa (opcional)"><Input value={f.plate} onChange={e => setF({ ...f, plate: e.target.value.toUpperCase() })} maxLength={8} /></Field>
        </div>
        {error && <div role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</div>}
        <Btn kind="accent" size="lg" className="w-full" type="submit" busy={busy} disabled={!time}>{time ? `Confirmar para ${dateBr(date)} às ${time}` : 'Escolha um horário'}</Btn>
      </form>
    </Shell>
  )
}

export function PublicRegister() {
  const info = useLoad<any>('/public/info')
  const [f, setF] = useState({ name: '', phone: '', plate: '', model: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const name = info.data?.business_name
  if (done) return <Shell name={name}><Done title="Cadastro feito" text="Pode avisar o atendente: seu cadastro já apareceu na tela dele." /></Shell>
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setError('')
    try { await api('/public/register', { body: f }); setDone(true) } catch (err: any) { setError(err.message) } finally { setBusy(false) }
  }
  return (
    <Shell name={name}>
      <h1 className="text-2xl font-semibold tracking-tight">Seu cadastro</h1>
      <p className="mt-1 mb-6 text-sm text-ink-3">Leva menos de um minuto.</p>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Nome"><Input required autoFocus value={f.name} onChange={e => setF({ ...f, name: e.target.value })} autoComplete="name" /></Field>
        <Field label="WhatsApp com DDD"><Input required type="tel" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} autoComplete="tel" placeholder="(11) 99999-9999" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Placa"><Input value={f.plate} onChange={e => setF({ ...f, plate: e.target.value.toUpperCase() })} maxLength={8} /></Field>
          <Field label="Modelo (opcional)"><Input value={f.model} onChange={e => setF({ ...f, model: e.target.value })} /></Field>
        </div>
        {error && <div role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</div>}
        <Btn kind="accent" size="lg" className="w-full" type="submit" busy={busy}>Concluir cadastro</Btn>
      </form>
    </Shell>
  )
}

/** Documento da ordem de serviço que o cliente recebe pelo WhatsApp. */
export function PublicOrder() {
  const { token } = useParams()
  const { data: o, loading, error } = useLoad<any>(`/public/os/${token}`)
  const [zoom, setZoom] = useState<string | null>(null)
  useEffect(() => { if (o) document.title = `OS ${o.id} - ${o.business_name}` }, [o])
  if (loading) return <Spinner />
  if (!o) return <Shell><ErrorBox msg={error || 'Ordem não encontrada.'} /></Shell>
  const photos = (k: string) => o.photos.filter((p: any) => p.kind === k)
  const Gallery = ({ kind, title }: { kind: string; title: string }) => photos(kind).length ? (
    <section className="mt-7">
      <h2 className="mb-2.5 font-semibold">{title}</h2>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {photos(kind).map((p: any, i: number) => <img key={i} src={`/uploads/${p.file}`} alt="" loading="lazy" className="aspect-square w-full cursor-zoom-in rounded-xl object-cover" onClick={() => setZoom(`/uploads/${p.file}`)} />)}
      </div>
    </section>
  ) : null
  return (
    <div className="mx-auto max-w-2xl px-4 py-6 print:max-w-none print:p-0">
      <div className="card p-5 sm:p-8 print:border-0">
        <header className="flex items-start justify-between gap-4 border-b border-line pb-5">
          <div className="flex items-center gap-3"><img src="/icon.svg" alt="" className="h-11 w-11 rounded-xl" /><div><div className="text-lg font-semibold tracking-tight">{o.business_name}</div><div className="text-sm text-ink-3">Ordem de serviço {o.id}</div></div></div>
          <Badge status={o.status} />
        </header>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 py-5 text-sm">
          <div><dt className="text-xs text-ink-3">Cliente</dt><dd className="font-medium">{o.client_name}</dd></div>
          <div><dt className="text-xs text-ink-3">Veículo</dt><dd className="font-medium">{[plateBr(o.plate), o.model, o.color].filter(Boolean).join(' - ') || '-'}</dd></div>
          <div><dt className="text-xs text-ink-3">Entrada</dt><dd className="font-medium">{dateTimeBr(o.checkin_at)}</dd></div>
          <div><dt className="text-xs text-ink-3">Entrega</dt><dd className="font-medium">{o.status === 'entregue' ? dateTimeBr(o.checkout_at) : 'Em atendimento'}</dd></div>
        </dl>
        <table className="w-full text-sm">
          <thead><tr><th className="th pl-0">Serviço</th><th className="th num pr-0">Valor</th></tr></thead>
          <tbody>{o.items.map((i: any, n: number) => <tr key={n}><td className="td pl-0">{i.name}</td><td className="td num pr-0">{money(i.price)}</td></tr>)}</tbody>
          <tfoot>
            {(o.discount > 0 || o.surcharge > 0) && <tr><td className="td pl-0 text-ink-2">Subtotal</td><td className="td num pr-0">{money(o.subtotal)}</td></tr>}
            {o.discount > 0 && <tr><td className="td pl-0 text-ink-2">Desconto</td><td className="td num pr-0">- {money(o.discount)}</td></tr>}
            {o.surcharge > 0 && <tr><td className="td pl-0 text-ink-2">Acréscimo</td><td className="td num pr-0">+ {money(o.surcharge)}</td></tr>}
            <tr><td className="td pl-0 text-base font-semibold">Total</td><td className="td num pr-0 text-base font-semibold">{money(o.total)}</td></tr>
            {o.payment_method && <tr><td className="td pl-0 text-ink-2">Pagamento</td><td className="td num pr-0">{o.payment_method}</td></tr>}
          </tfoot>
        </table>
        {photos('avaria').length > 0 && (
          <section className="mt-7">
            <h2 className="mb-2.5 font-semibold">Avarias registradas na entrada</h2>
            <div className="space-y-2.5">
              {photos('avaria').map((p: any, i: number) => (
                <div key={i} className="flex gap-3 break-inside-avoid">
                  <img src={`/uploads/${p.file}`} alt="" loading="lazy" className="h-24 w-24 shrink-0 cursor-zoom-in rounded-xl object-cover" onClick={() => setZoom(`/uploads/${p.file}`)} />
                  <p className="text-sm text-ink-2">{p.description || 'Sem descrição.'}</p>
                </div>
              ))}
            </div>
          </section>
        )}
        <Gallery kind="antes" title="Antes" />
        <Gallery kind="depois" title="Depois" />
        {o.notes && <section className="mt-7"><h2 className="mb-1.5 font-semibold">Observações</h2><p className="text-sm whitespace-pre-wrap text-ink-2">{o.notes}</p></section>}
      </div>
      <div className="no-print mt-4 flex justify-center"><Btn onClick={() => window.print()}><Printer size={18} /> Imprimir ou salvar em PDF</Btn></div>
      <Lightbox src={zoom} onClose={() => setZoom(null)} />
    </div>
  )
}
