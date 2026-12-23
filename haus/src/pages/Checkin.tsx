import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import QRCode from 'qrcode'
import { Check, ChevronRight, MessageCircle, Plus, QrCode, Search, Sparkles, Trash2, UserPlus, X } from 'lucide-react'
import { api, dur, money, phoneBr, plateBr, timeBr, useDebounced, useLoad, appUrl } from '../lib'
import { useSession } from '../main'
import { Btn, Field, Input, Lightbox, NumInput, PhotoButton, PhotoThumb, Sheet, Spinner, cx, useAction, useToast } from '../ui'

type Vehicle = { id: number; plate: string | null; model: string | null; color: string | null; size: 'P' | 'M' | 'G' }
type Client = { id: number; name: string; phone: string | null; vehicles: Vehicle[] }
type Damage = { data: string; description: string; busy?: boolean }
const STEPS = ['Cliente', 'Veículo', 'Serviços', 'Fotos e conferência']
export const priceFor = (s: any, size: string) => (size === 'G' ? s.price_g ?? s.price_m ?? s.price_p : size === 'M' ? s.price_m ?? s.price_p : s.price_p)

export default function Checkin() {
  const nav = useNavigate()
  const toast = useToast()
  const session = useSession()
  const [params] = useSearchParams()
  const settings = useLoad<any>('/settings')
  const services = useLoad<any[]>('/services')
  const users = useLoad<any[]>('/users')
  const [step, setStep] = useState(0)
  const [client, setClient] = useState<Client | null>(null)
  const [vehicleId, setVehicleId] = useState<number | null>(null)
  const [size, setSize] = useState<'P' | 'M' | 'G'>('P')
  const [picked, setPicked] = useState<number[]>([])
  const [overrides, setOverrides] = useState<Record<number, number>>({})
  const [extras, setExtras] = useState<{ name: string; price: number }[]>([])
  const [before, setBefore] = useState<string[]>([])
  const [damages, setDamages] = useState<Damage[]>([])
  const [notes, setNotes] = useState('')
  const [assigned, setAssigned] = useState<number | ''>('')
  const [appointmentId, setAppointmentId] = useState<number | null>(null)
  const save = useAction()

  const chooseClient = (c: Client, v?: Vehicle | null) => {
    setClient(c)
    const veh = v ?? (c.vehicles.length === 1 ? c.vehicles[0] : null)
    setVehicleId(veh?.id ?? null)
    if (veh) setSize(veh.size)
    setStep(1)
  }
  // Veio de um agendamento ou da ficha do cliente: já entra preenchido
  useEffect(() => {
    const ag = params.get('agendamento'), cl = params.get('cliente')
    ;(async () => {
      try {
        if (ag) {
          const a = await api(`/appointments/${ag}`)
          setAppointmentId(a.id); setPicked(a.service_ids); setSize(a.size)
          if (a.client_id) { const c = await api<Client>(`/clients/${a.client_id}`); const veh = c.vehicles.find(v => v.id === a.vehicle_id); chooseClient(c, veh); setSize(a.size); if (veh && a.service_ids.length) setStep(3) /* tudo veio do agendamento: direto para fotos e conferência */ }
        } else if (cl) chooseClient(await api<Client>(`/clients/${cl}`))
      } catch { /* segue o fluxo normal */ }
    })()
  }, [])

  const svc = services.data || []
  const chosen = svc.filter(s => picked.includes(s.id))
  const factor = settings.data?.size_factor?.[size] ?? 1
  const total = chosen.reduce((a, s) => a + (overrides[s.id] ?? priceFor(s, size)), 0) + extras.reduce((a, e) => a + e.price, 0)
  const minutes = chosen.reduce((a, s) => a + s.duration_min * factor, 0)
  const vehicle = client?.vehicles.find(v => v.id === vehicleId) || null
  const canNext = [Boolean(client), true, picked.length + extras.filter(e => e.name).length > 0, true][step]

  const confirm = () => save.run(async () => {
    const r = await api('/orders', { body: {
      client_id: client!.id, vehicle_id: vehicleId, size, service_ids: picked, price_overrides: overrides,
      extras: extras.filter(e => e.name.trim()), notes, assigned_to: assigned || null, appointment_id: appointmentId,
      photos: [...before.map(data => ({ kind: 'antes', data })), ...damages.map(d => ({ kind: 'avaria', data: d.data, description: d.description }))],
    } })
    toast('Check-in feito')
    nav(`/ordens/${r.id}`, { replace: true })
  })

  if (settings.loading || services.loading) return <Spinner />
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col px-4 pt-3 lg:pt-8">
      <header className="mb-4">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-semibold tracking-tight">Check-in</h1>
          <button className="btn btn-ghost w-11 px-0" aria-label="Sair do check-in" onClick={() => nav(-1)}><X size={20} /></button>
        </div>
        <ol className="mt-2 flex gap-1.5">
          {STEPS.map((label, i) => (
            <li key={label} className="flex-1">
              <button disabled={i > step} onClick={() => setStep(i)} className="w-full cursor-pointer text-left disabled:cursor-default">
                <div className={cx('h-1.5 rounded-full', i <= step ? 'bg-accent' : 'bg-line')} />
                <div className={cx('mt-1.5 truncate text-xs', i === step ? 'font-semibold text-ink' : 'text-ink-3')}>{label}</div>
              </button>
            </li>
          ))}
        </ol>
      </header>

      <div className="flex-1 pb-32">
        {step === 0 && <ClientStep onPick={chooseClient} current={client} />}
        {step === 1 && client && <VehicleStep client={client} setClient={setClient} vehicleId={vehicleId} setVehicleId={setVehicleId} size={size} setSize={setSize} labels={settings.data.size_labels} />}
        {step === 2 && (
          <div>
            {Object.entries(Object.groupBy(svc, (s: any) => s.category || 'Serviços')).map(([cat, list]) => (
              <div key={cat} className="mb-5">
                <div className="mb-2 text-xs font-medium text-ink-3">{cat}</div>
                <div className="space-y-2">
                  {list!.map((s: any) => {
                    const on = picked.includes(s.id)
                    return (
                      <div key={s.id} className={cx('card overflow-hidden', on && 'border-accent ring-1 ring-accent')}>
                        <button onClick={() => setPicked(on ? picked.filter(i => i !== s.id) : [...picked, s.id])} aria-pressed={on} className="flex w-full cursor-pointer items-center gap-3 p-4 text-left">
                          <span className={cx('grid h-6 w-6 shrink-0 place-items-center rounded-full border', on ? 'border-accent bg-accent text-on-accent' : 'border-ink-3/40')}>{on && <Check size={14} strokeWidth={3} />}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block font-medium">{s.name}</span>
                            <span className="block text-xs text-ink-3">{dur(s.duration_min * factor)}</span>
                          </span>
                          <span className="font-semibold tabular-nums">{s.price_on_request && overrides[s.id] === undefined ? 'Sob consulta' : money(overrides[s.id] ?? priceFor(s, size))}</span>
                        </button>
                        {on && (s.price_on_request || session.can('gerente')) && (
                          <div className="flex items-center gap-3 border-t border-line bg-bg px-4 py-2.5">
                            <span className="flex-1 text-sm text-ink-2">{s.price_on_request ? 'Valor combinado' : 'Ajustar valor desta ordem'}</span>
                            <NumInput className="w-36" prefix="R$" value={overrides[s.id] ?? priceFor(s, size)} onChange={n => setOverrides({ ...overrides, [s.id]: n ?? 0 })} />
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
            {extras.map((e, i) => (
              <div key={i} className="mb-2 flex gap-2">
                <Input placeholder="Item avulso (ex.: remoção de piche)" value={e.name} onChange={ev => setExtras(extras.map((x, j) => (j === i ? { ...x, name: ev.target.value } : x)))} />
                <NumInput className="w-36 shrink-0" prefix="R$" value={e.price} onChange={n => setExtras(extras.map((x, j) => (j === i ? { ...x, price: n ?? 0 } : x)))} />
                <button className="btn w-11 shrink-0 px-0" aria-label="Remover item" onClick={() => setExtras(extras.filter((_, j) => j !== i))}><Trash2 size={18} /></button>
              </div>
            ))}
            <Btn kind="ghost" onClick={() => setExtras([...extras, { name: '', price: 0 }])}><Plus size={18} /> Adicionar item avulso</Btn>
          </div>
        )}
        {step === 3 && client && (
          <div className="space-y-7">
            <div>
              <h2 className="font-semibold">Fotos do antes</h2>
              <p className="mb-3 text-sm text-ink-3">Fotografe o veículo como chegou: frente, traseira, laterais e interior.</p>
              <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
                {before.map((src, i) => <PhotoThumb key={i} src={src} onRemove={() => setBefore(before.filter((_, j) => j !== i))} />)}
                <PhotoButton onPhotos={p => setBefore(b => [...b, ...p])} />
              </div>
            </div>
            <DamageList damages={damages} setDamages={setDamages} />
            <div className="form">
            <Field label="Observações (opcional)"><textarea className="input" rows={2} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Pertences no veiculo, pedidos do cliente..." /></Field>
            <Field label="Responsável (opcional)">
              <select className="input" value={assigned} onChange={e => setAssigned(e.target.value ? Number(e.target.value) : '')}>
                <option value="">Definir depois</option>
                {(users.data || []).filter(u => u.active).map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </Field>
            </div>
            <div className="card divide-y divide-line">
              <div className="p-4">
                <div className="font-semibold">{client.name}</div>
                <div className="text-sm text-ink-2">{[vehicle && (plateBr(vehicle.plate) || vehicle.model), vehicle?.plate && vehicle.model, settings.data.size_labels[size]].filter(Boolean).join(' - ')}</div>
              </div>
              <div className="space-y-1.5 p-4 text-sm">
                {chosen.map(s => <div key={s.id} className="flex justify-between gap-3"><span>{s.name}</span><span className="tabular-nums">{money(overrides[s.id] ?? priceFor(s, size))}</span></div>)}
                {extras.filter(e => e.name).map((e, i) => <div key={i} className="flex justify-between gap-3"><span>{e.name}</span><span className="tabular-nums">{money(e.price)}</span></div>)}
              </div>
              <div className="flex justify-between p-4 font-semibold"><span>Total previsto</span><span className="tabular-nums">{money(total)}</span></div>
            </div>
          </div>
        )}
      </div>

      <footer className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 backdrop-blur lg:left-64">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 pt-3 safe-b">
          {step > 0 && <Btn onClick={() => setStep(step - 1)}>Voltar</Btn>}
          <div className={cx('min-w-0', step < 3 && 'flex-1')}>
            {step === 2 && <><div className="font-semibold tabular-nums">{money(total)}</div><div className="truncate text-xs text-ink-3">{picked.length ? `Previsto ${dur(minutes)}` : 'Escolha os serviços'}</div></>}
            {step < 2 && client && <div className="truncate text-sm font-medium">{client.name}</div>}
          </div>
          {step < 3
            ? step > 0 && <Btn kind="primary" disabled={!canNext} onClick={() => setStep(step + 1)}>Continuar <ChevronRight size={18} /></Btn>
            : <Btn kind="accent" size="lg" className="flex-[3]" busy={save.busy} onClick={confirm}><Check size={20} /> Confirmar check-in</Btn>}
        </div>
      </footer>
    </div>
  )
}

// ---------- Etapa 1: quem e o cliente ----------
function ClientStep({ onPick, current }: { onPick: (c: Client, v?: Vehicle | null) => void; current: Client | null }) {
  const [term, setTerm] = useState('')
  const debounced = useDebounced(term.trim())
  const results = useLoad<Client[]>(debounced.length >= 2 ? `/clients?q=${encodeURIComponent(debounced)}` : null)
  const recent = useLoad<{ fresh: Client[]; whatsapp: any[] }>('/clients/recent')
  const [form, setForm] = useState<null | { name: string; phone: string; plate: string; model: string; wa_id?: string }>(null)
  const [qr, setQr] = useState(false)
  const prefill = () => {
    const t = term.trim(), digits = t.replace(/\D/g, '')
    if (/^[a-z]{3}-?\d[a-z\d]\d{2}$/i.test(t)) return { name: '', phone: '', plate: t.toUpperCase(), model: '' }
    if (digits.length >= 8 && digits.length === t.replace(/[\s()+-]/g, '').length) return { name: '', phone: t, plate: '', model: '' }
    return { name: t, phone: '', plate: '', model: '' }
  }
  const searching = debounced.length >= 2
  return (
    <div>
      <div className="relative mb-4">
        <Search size={20} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-ink-3" />
        <input autoFocus className="input min-h-14 pl-12 text-lg" placeholder="Nome, telefone ou placa" value={term} onChange={e => setTerm(e.target.value)} enterKeyHint="search" aria-label="Buscar cliente" />
      </div>
      {searching && (results.loading ? <Spinner /> : (
        <div className="space-y-2.5">
          {results.data?.map(c => <ClientResult key={c.id} c={c} onPick={onPick} highlight={debounced} />)}
          {!results.data?.length && <div className="rounded-2xl bg-sunken p-5 text-center text-sm text-ink-2">Nenhum cliente com "{debounced}".</div>}
          <Btn kind={results.data?.length ? undefined : 'primary'} size="lg" className="w-full" onClick={() => setForm(prefill())}><UserPlus size={20} /> Cadastrar novo cliente</Btn>
        </div>
      ))}
      {!searching && (
        <>
          <div className="grid grid-cols-2 gap-2.5">
            <button className="card flex min-h-24 cursor-pointer flex-col items-start justify-between p-4 text-left active:bg-sunken" onClick={() => setForm({ name: '', phone: '', plate: '', model: '' })}>
              <UserPlus size={22} /><span className="font-medium">Novo cliente</span>
            </button>
            <button className="card flex min-h-24 cursor-pointer flex-col items-start justify-between p-4 text-left active:bg-sunken" onClick={() => setQr(true)}>
              <QrCode size={22} /><span className="font-medium">Cadastro por QR Code</span>
            </button>
          </div>
          {current && <div className="mt-5"><div className="mb-2 text-xs font-medium text-ink-3">Selecionado</div><ClientResult c={current} onPick={onPick} /></div>}
          {Boolean(recent.data?.fresh.length) && (
            <div className="mt-5">
              <div className="mb-2 text-xs font-medium text-ink-3">Acabaram de se cadastrar</div>
              <div className="space-y-2.5">{recent.data!.fresh.map(c => <ClientResult key={c.id} c={c} onPick={onPick} />)}</div>
            </div>
          )}
          {Boolean(recent.data?.whatsapp.length) && (
            <div className="mt-5">
              <div className="mb-2 text-xs font-medium text-ink-3">Conversas recentes no WhatsApp</div>
              <div className="card divide-y divide-line">
                {recent.data!.whatsapp.map(w => (
                  <button key={w.wa_id} className="flex w-full cursor-pointer items-center gap-3 p-3.5 text-left active:bg-sunken"
                    onClick={async () => (w.client_id ? onPick(await api<Client>(`/clients/${w.client_id}`)) : setForm({ name: w.name || '', phone: w.wa_id, plate: '', model: '', wa_id: w.wa_id }))}>
                    <MessageCircle size={20} className="shrink-0 text-ok" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{w.name || phoneBr(w.wa_id)}</span>
                      <span className="block truncate text-xs text-ink-3">{phoneBr(w.wa_id)} - {timeBr(w.last_at)} - {w.last_message}</span>
                    </span>
                    <span className="shrink-0 text-xs font-medium text-ink-2">{w.client_id ? 'Selecionar' : 'Cadastrar'}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}
      <NewClientSheet form={form} setForm={setForm} onPick={onPick} />
      {qr && <QrSheet onClose={() => setQr(false)} onPick={c => { setQr(false); onPick(c) }} known={recent.data?.fresh.map(c => c.id) || []} />}
    </div>
  )
}

function ClientResult({ c, onPick, highlight }: { c: Client; onPick: (c: Client, v?: Vehicle | null) => void; highlight?: string }) {
  const hl = (highlight || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  return (
    <div className="card overflow-hidden">
      <button className="flex w-full cursor-pointer items-center gap-3 p-4 text-left active:bg-sunken" onClick={() => onPick(c)}>
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-sunken font-semibold text-ink-2">{c.name[0]?.toUpperCase()}</span>
        <span className="min-w-0 flex-1"><span className="block truncate font-medium">{c.name}</span><span className="block text-sm text-ink-3">{phoneBr(c.phone) || 'Sem telefone'}</span></span>
        <ChevronRight size={18} className="text-ink-3" />
      </button>
      {c.vehicles.length > 0 && (
        <div className="flex flex-wrap gap-2 border-t border-line bg-bg px-4 py-2.5">
          {c.vehicles.map(v => (
            <button key={v.id} onClick={() => onPick(c, v)} className={cx('chip', hl.length >= 3 && v.plate?.startsWith(hl) && 'chip-on')}>
              {plateBr(v.plate) || v.model}{v.plate && v.model ? <span className="font-normal opacity-70">{v.model}</span> : null}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function NewClientSheet({ form, setForm, onPick }: { form: null | { name: string; phone: string; plate: string; model: string; wa_id?: string }; setForm: (f: any) => void; onPick: (c: Client, v?: Vehicle | null) => void }) {
  const act = useAction()
  const [existing, setExisting] = useState<{ id: number; msg: string } | null>(null)
  useEffect(() => setExisting(null), [form === null])
  if (!form) return null
  const set = (k: string, v: string) => setForm({ ...form, [k]: v })
  const submit = (e?: React.FormEvent) => {
    e?.preventDefault()
    act.run(async () => {
      try {
        const r = await api('/clients', { body: { name: form.name, phone: form.phone, wa_id: form.wa_id, vehicle: { plate: form.plate, model: form.model } } })
        const c = await api<Client>(`/clients/${r.id}`)
        setForm(null)
        onPick(c, c.vehicles.find(v => v.id === r.vehicle_id))
      } catch (err: any) {
        if (err.status === 409 && err.data?.existing_id) setExisting({ id: err.data.existing_id, msg: err.message })
        else throw err
      }
    })
  }
  return (
    <Sheet open onClose={() => setForm(null)} title="Novo cliente"
      footer={<Btn kind="primary" size="lg" className="flex-1" busy={act.busy} disabled={!form.name.trim()} onClick={() => submit()}>Cadastrar e continuar</Btn>}>
      <form onSubmit={submit} className="space-y-4">
        <div className="form">
        <Field label="Nome"><Input autoFocus={!form.name} value={form.name} onChange={e => set('name', e.target.value)} autoComplete="off" autoCapitalize="words" /></Field>
        <Field label="WhatsApp"><Input type="tel" inputMode="tel" value={form.wa_id ? phoneBr(form.phone) : form.phone} disabled={Boolean(form.wa_id)} onChange={e => set('phone', e.target.value)} placeholder="(11) 99999-9999" /></Field>
        <div className="contents">
          <Field label="Placa"><Input value={form.plate} onChange={e => set('plate', e.target.value.toUpperCase())} placeholder="ABC1D23" maxLength={8} autoCapitalize="characters" autoComplete="off" /></Field>
          <Field label="Modelo (opcional)"><Input value={form.model} onChange={e => set('model', e.target.value)} placeholder="Ex.: Corolla" /></Field>
        </div>
        </div>
        {existing && (
          <div className="rounded-xl bg-warn-soft p-4 text-sm text-warn">
            {existing.msg}
            <Btn size="sm" className="mt-2" onClick={async () => { const c = await api<Client>(`/clients/${existing.id}`); setForm(null); onPick(c) }}>Usar o cadastro existente</Btn>
          </div>
        )}
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}

/** O cliente aponta a câmera para o QR e se cadastra sozinho; o cadastro aparece aqui em segundos. */
function QrSheet({ onClose, onPick, known }: { onClose: () => void; onPick: (c: Client) => void; known: number[] }) {
  const session = useSession()
  const settings = useLoad<any>('/settings')
  const canvas = useRef<HTMLCanvasElement>(null)
  const start = useRef(known)
  const recent = useLoad<{ fresh: Client[] }>('/clients/recent', { every: 3000 })
  const useWa = session.features.whatsapp && settings.data?.business_phone
  const url = useMemo(() => (useWa ? `https://wa.me/${String(settings.data.business_phone).replace(/\D/g, '')}?text=${encodeURIComponent('Oi! Quero fazer meu cadastro.')}` : appUrl(`/cadastro`)), [useWa, settings.data])
  useEffect(() => { if (canvas.current && settings.data) QRCode.toCanvas(canvas.current, url, { width: 260, margin: 1, color: { dark: '#16181d', light: '#ffffff' } }) }, [url, settings.data])
  useEffect(() => {
    const novo = recent.data?.fresh.find(c => !start.current.includes(c.id))
    if (novo) onPick(novo)
  }, [recent.data])
  return (
    <Sheet open onClose={onClose} title="Cadastro por QR Code">
      <div className="flex flex-col items-center text-center">
        <canvas ref={canvas} className="rounded-2xl border border-line" />
        <p className="mt-4 max-w-xs text-sm text-ink-2">{useWa ? 'Peca para o cliente apontar a câmera e enviar a mensagem no WhatsApp.' : 'Peca para o cliente apontar a câmera e preencher nome, telefone e placa.'}</p>
        <p className="mt-3 flex items-center gap-2 text-sm text-ink-3"><span className="h-2 w-2 animate-pulse rounded-full bg-accent" /> Aguardando o cadastro chegar...</p>
      </div>
    </Sheet>
  )
}

// ---------- Etapa 2: veículo e porte ----------
function VehicleStep({ client, setClient, vehicleId, setVehicleId, size, setSize, labels }: { client: Client; setClient: (c: Client) => void; vehicleId: number | null; setVehicleId: (n: number | null) => void; size: string; setSize: (s: any) => void; labels: Record<string, string> }) {
  const [adding, setAdding] = useState(client.vehicles.length === 0)
  const [v, setV] = useState({ plate: '', model: '', color: '' })
  const act = useAction()
  const add = () => act.run(async () => {
    const r = await api(`/clients/${client.id}/vehicles`, { body: { ...v, size } })
    const c = await api<Client>(`/clients/${client.id}`)
    setClient(c); setVehicleId(r.id); setAdding(false); setV({ plate: '', model: '', color: '' })
  })
  return (
    <div className="space-y-7">
      <div>
        <h2 className="mb-3 font-semibold">Qual veículo?</h2>
        <div className="space-y-2">
          {client.vehicles.map(x => (
            <button key={x.id} onClick={() => { setVehicleId(x.id); setSize(x.size); setAdding(false) }} aria-pressed={vehicleId === x.id}
              className={cx('card flex w-full cursor-pointer items-center gap-3 p-4 text-left', vehicleId === x.id && 'border-accent ring-1 ring-accent')}>
              <span className={cx('grid h-6 w-6 shrink-0 place-items-center rounded-full border', vehicleId === x.id ? 'border-accent bg-accent text-on-accent' : 'border-ink-3/40')}>{vehicleId === x.id && <Check size={14} strokeWidth={3} />}</span>
              <span className="font-semibold">{plateBr(x.plate) || 'Sem placa'}</span>
              <span className="text-sm text-ink-2">{[x.model, x.color].filter(Boolean).join(' - ')}</span>
            </button>
          ))}
          {adding ? (
            <div className="form">
              <div className="contents">
                <Field label="Placa"><Input autoFocus value={v.plate} onChange={e => setV({ ...v, plate: e.target.value.toUpperCase() })} placeholder="ABC1D23" maxLength={8} autoCapitalize="characters" /></Field>
                <Field label="Modelo"><Input value={v.model} onChange={e => setV({ ...v, model: e.target.value })} placeholder="Ex.: Corolla" /></Field>
              </div>
              <Field label="Cor (opcional)"><Input value={v.color} onChange={e => setV({ ...v, color: e.target.value })} /></Field>
              <div className="flex gap-2 p-3">
                <Btn kind="primary" busy={act.busy} disabled={!v.plate.trim() && !v.model.trim()} onClick={add}>Salvar veículo</Btn>
                {client.vehicles.length > 0 && <Btn kind="ghost" onClick={() => setAdding(false)}>Cancelar</Btn>}
              </div>
              <p className="text-xs text-ink-3">O veículo e opcional. Você pode continuar sem cadastrar.</p>
            </div>
          ) : <Btn kind="ghost" onClick={() => { setAdding(true); setVehicleId(null) }}><Plus size={18} /> Outro veículo</Btn>}
        </div>
      </div>
      <div>
        <h2 className="mb-1 font-semibold">Porte do veículo</h2>
        <p className="mb-3 text-sm text-ink-3">O porte ajusta o valor e o tempo dos serviços.</p>
        <div className="grid grid-cols-3 gap-2">
          {(['P', 'M', 'G'] as const).map(k => (
            <button key={k} onClick={() => setSize(k)} aria-pressed={size === k} className={cx('card flex min-h-20 cursor-pointer flex-col items-center justify-center gap-1 p-2 text-center', size === k && 'border-ink bg-ink text-on-ink')}>
              <span className="text-lg font-semibold">{k}</span>
              <span className="text-xs leading-tight opacity-80">{labels[k]}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

// ---------- Avarias com descrição por IA ----------
export function DamageList({ damages, setDamages }: { damages: Damage[]; setDamages: React.Dispatch<React.SetStateAction<Damage[]>> }) {
  const session = useSession()
  const toast = useToast()
  const [zoom, setZoom] = useState<string | null>(null)
  const describe = async (data: string) => {
    setDamages(ds => ds.map(d => (d.data === data ? { ...d, busy: true } : d)))
    try {
      const r = await api('/ai/describe-damage', { body: { image: data } })
      setDamages(ds => ds.map(d => (d.data === data ? { ...d, description: r.description, busy: false } : d)))
    } catch (e: any) {
      toast(e.message, 'erro')
      setDamages(ds => ds.map(d => (d.data === data ? { ...d, busy: false } : d)))
    }
  }
  const add = (photos: string[]) => {
    setDamages(ds => [...ds, ...photos.map(data => ({ data, description: '' }))])
    if (session.features.ai) photos.forEach(describe)
  }
  return (
    <div>
      <h2 className="font-semibold">Avarias na entrada</h2>
      <p className="mb-3 text-sm text-ink-3">Fotografe cada risco, amassado ou mancha que já veio com o veículo.{session.features.ai ? ' A descrição e sugerida pela IA e você pode editar.' : ''}</p>
      <div className="space-y-2.5">
        {damages.map((d, i) => (
          <div key={i} className="card flex gap-3 p-3">
            <div className="w-24 shrink-0"><PhotoThumb src={d.data} onClick={() => setZoom(d.data)} /></div>
            <div className="min-w-0 flex-1">
              <textarea className="input text-base" rows={3} placeholder={d.busy ? 'Analisando a foto...' : 'Descreva a avaria'} value={d.description} disabled={d.busy}
                onChange={e => setDamages(ds => ds.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))} />
              <div className="mt-1.5 flex justify-between">
                {session.features.ai ? <Btn size="sm" kind="ghost" busy={d.busy} onClick={() => describe(d.data)}><Sparkles size={15} /> Descrever com IA</Btn> : <span />}
                <Btn size="sm" kind="ghost" onClick={() => setDamages(ds => ds.filter((_, j) => j !== i))}><Trash2 size={15} /> Remover</Btn>
              </div>
            </div>
          </div>
        ))}
        <PhotoButton onPhotos={add} label="Fotografar avaria" wide />
      </div>
      <Lightbox src={zoom} onClose={() => setZoom(null)} />
    </div>
  )
}
