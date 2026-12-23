import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Check, ClipboardList, ExternalLink, MessageCircle, Play, Plus, RotateCcw, Search, Trash2 } from 'lucide-react'
import { PAYMENTS, api, dateTimeBr, dur, minutesSince, money, phoneBr, plateBr, timeBr, useDebounced, useLoad, useTick, waLink } from '../lib'
import { useSession } from '../main'
import { Badge, Btn, Empty, ErrorBox, Field, Lightbox, NumInput, Page, PhotoButton, PhotoThumb, Section, Sheet, Spinner, Tabs, cx, useAction } from '../ui'
import { OrderCard } from './Home'
import { priceFor } from './Checkin'

export function OrdersPage() {
  const [tab, setTab] = useState<'abertas' | 'entregue' | ''>('abertas')
  const [term, setTerm] = useState('')
  const q = useDebounced(term.trim())
  const list = useLoad<any[]>(`/orders?status=${tab}${q ? `&q=${encodeURIComponent(q)}` : ''}`, { every: 30000 })
  return (
    <Page title="Ordens de serviço" actions={<Link to="/checkin" className="btn btn-primary hidden lg:inline-flex"><Plus size={18} /> Novo check-in</Link>}>
      <Tabs value={tab} onChange={setTab} options={[['abertas', 'No pátio'], ['entregue', 'Entregues'], ['', 'Todas']]} />
      <div className="relative mb-4">
        <Search size={18} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-3" />
        <input className="input pl-10" placeholder="Buscar por placa, cliente ou número" value={term} onChange={e => setTerm(e.target.value)} aria-label="Buscar ordem" />
      </div>
      {list.loading ? <Spinner /> : list.error ? <ErrorBox msg={list.error} retry={list.reload} /> : !list.data?.length
        ? <Empty icon={<ClipboardList />} title="Nenhuma ordem por aqui" text={tab === 'abertas' ? 'Faca um check-in para abrir a primeira ordem de serviço.' : undefined} />
        : <div className="grid gap-2.5 lg:grid-cols-2">{list.data.map(o => <OrderCard key={o.id} o={o} />)}</div>}
    </Page>
  )
}

const shareText = (o: any, name: string) => `Olá, ${o.client_name.split(' ')[0]}! Aqui é a ${name}. ${o.status === 'entregue' ? 'Obrigado pela preferência!' : 'Recebemos o seu veículo.'} Sua ordem de serviço${o.plate ? ` (${plateBr(o.plate)})` : ''}, com fotos e valores, está aqui: ${location.origin}/os/${o.token}`

export function OrderPage() {
  const { id } = useParams()
  const nav = useNavigate()
  const session = useSession()
  const { data: o, loading, error, reload } = useLoad<any>(`/orders/${id}`, { every: 30000 })
  const users = useLoad<any[]>('/users')
  const act = useAction()
  const [zoom, setZoom] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [checkout, setCheckout] = useState(false)
  useTick(15000)
  if (loading) return <Spinner />
  if (error || !o) return <Page title="Ordem de serviço" back="/ordens"><ErrorBox msg={error || 'Não encontrada'} retry={reload} /></Page>

  const open = !['entregue', 'cancelado'].includes(o.status)
  const call = (fn: () => Promise<unknown>, ok?: string) => act.run(async () => { await fn(); await reload() }, ok)
  const item = (iid: number, body: object) => call(() => api(`/orders/${o.id}/items/${iid}`, { method: 'PUT', body }))
  const status = (s: string, ok?: string) => call(() => api(`/orders/${o.id}/status`, { body: { status: s } }), ok)
  const photos = (kind: string) => o.photos.filter((p: any) => p.kind === kind)
  const addPhotos = (kind: string) => (data: string[]) => call(() => api(`/orders/${o.id}/photos`, { body: { photos: data.map(d => ({ kind, data: d })) } }))
  const planned = o.items.reduce((a: number, i: any) => a + i.duration_min, 0)
  const elapsed = minutesSince(o.checkin_at, o.checkout_at)

  return (
    <Page narrow back="/ordens" title={<span className="flex items-center gap-2.5">OS {o.id} <Badge status={o.status} /></span>} sub={`Check-in ${dateTimeBr(o.checkin_at)}${o.checkin_by_name ? ` por ${o.checkin_by_name}` : ''}`}>
      <div className="card mb-5 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <Link to={`/clientes/${o.client_id}`} className="font-semibold underline-offset-2 hover:underline">{o.client_name}</Link>
            <div className="text-sm text-ink-2">{[plateBr(o.plate), o.model, o.color].filter(Boolean).join(' - ') || 'Veículo não informado'} - porte {o.size}</div>
            {o.client_phone && <div className="text-sm text-ink-3">{phoneBr(o.client_phone)}</div>}
          </div>
          {o.client_phone && <a className="btn btn-sm shrink-0" href={waLink(o.client_phone)} target="_blank" rel="noreferrer"><MessageCircle size={16} /> WhatsApp</a>}
        </div>
        <div className="mt-4 grid grid-cols-4 gap-1 text-center">
          {[['Check-in', o.checkin_at], ['Início', o.started_at], ['Pronto', o.finished_at], ['Entrega', o.status === 'entregue' ? o.checkout_at : null]].map(([label, at], i) => (
            <div key={label}>
              <div className={cx('mx-auto mb-1.5 h-1.5 rounded-full', at ? 'bg-accent' : 'bg-line', i === 0 && 'rounded-l-full')} />
              <div className="text-xs text-ink-3">{label}</div>
              <div className="text-sm font-medium tabular-nums">{at ? timeBr(at) : '-'}</div>
            </div>
          ))}
        </div>
        <div className="mt-3 flex justify-between border-t border-line pt-3 text-sm">
          <span className="text-ink-3">{open ? 'No pátio ha' : 'Tempo total'}</span>
          <span className={cx('font-medium tabular-nums', open && planned && elapsed > planned + 15 && o.status !== 'pronto' && 'text-danger')}>{dur(elapsed)} <span className="font-normal text-ink-3">(previsto {dur(planned)})</span></span>
        </div>
      </div>

      <Section title="Serviços" action={open && <Btn size="sm" onClick={() => setAdding(true)}><Plus size={16} /> Adicionar</Btn>}>
        <div className="card divide-y divide-line">
          {o.items.map((i: any) => {
            const running = i.started_at && !i.finished_at
            return (
              <div key={i.id} className="flex items-center gap-3 p-3.5">
                {open && (!i.started_at
                  ? <button aria-label={`Iniciar ${i.name}`} onClick={() => item(i.id, { action: 'start' })} className="grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-full border border-line active:bg-sunken"><Play size={18} /></button>
                  : running
                    ? <button aria-label={`Concluir ${i.name}`} onClick={() => item(i.id, { action: 'finish' })} className="grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-full bg-info text-white"><Check size={20} /></button>
                    : <button aria-label={`Reabrir ${i.name}`} onClick={() => item(i.id, { action: 'reopen' })} className="grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-full bg-accent-soft text-accent"><Check size={20} /></button>)}
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{i.name}</div>
                  <div className="text-xs text-ink-3">
                    {i.finished_at && i.started_at ? `Feito em ${dur(minutesSince(i.started_at, i.finished_at))}${i.done_by_name ? ` por ${i.done_by_name}` : ''}`
                      : running ? <span className="font-medium text-info">Em andamento há {dur(minutesSince(i.started_at))}</span>
                      : `Previsto ${dur(i.duration_min)}`}
                  </div>
                </div>
                <div className="font-medium tabular-nums">{money(i.price)}</div>
                {open && o.items.length > 1 && !i.started_at && <button aria-label={`Remover ${i.name}`} className="btn btn-ghost w-9 px-0" onClick={() => call(() => api(`/orders/${o.id}/items/${i.id}`, { method: 'DELETE' }))}><Trash2 size={16} /></button>}
              </div>
            )
          })}
          <div className="space-y-1 p-3.5 text-sm">
            {(o.discount > 0 || o.surcharge > 0) && <div className="flex justify-between text-ink-2"><span>Subtotal</span><span className="tabular-nums">{money(o.subtotal)}</span></div>}
            {o.discount > 0 && <div className="flex justify-between text-ink-2"><span>Desconto</span><span className="tabular-nums">- {money(o.discount)}</span></div>}
            {o.surcharge > 0 && <div className="flex justify-between text-ink-2"><span>Acréscimo</span><span className="tabular-nums">+ {money(o.surcharge)}</span></div>}
            <div className="flex justify-between text-base font-semibold"><span>Total</span><span className="tabular-nums">{money(o.total)}</span></div>
            {o.payment_method && <div className="flex justify-between text-ink-3"><span>Pagamento</span><span>{o.payment_method}</span></div>}
            {o.adjust_reason && <div className="text-ink-3">Motivo do ajuste: {o.adjust_reason}</div>}
          </div>
        </div>
      </Section>

      {open && (
        <Section title="Responsável">
          <select className="input" value={o.assigned_to || ''} onChange={e => call(() => api(`/orders/${o.id}`, { method: 'PUT', body: { notes: o.notes, assigned_to: e.target.value || null } }))}>
            <option value="">Sem responsável</option>
            {(users.data || []).filter(u => u.active).map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </Section>
      )}

      {(['antes', 'avaria', 'depois'] as const).map(kind => {
        const list = photos(kind)
        if (!list.length && (!open || kind === 'depois')) return null
        return (
          <Section key={kind} title={{ antes: 'Fotos do antes', avaria: 'Avarias na entrada', depois: 'Fotos do depois' }[kind]}>
            {kind === 'avaria' ? (
              <div className="space-y-2.5">
                {list.map((p: any) => (
                  <div key={p.id} className="card flex gap-3 p-3">
                    <div className="w-24 shrink-0"><PhotoThumb src={`/uploads/${p.file}`} onClick={() => setZoom(`/uploads/${p.file}`)} /></div>
                    <div className="min-w-0 flex-1 text-sm">
                      {open ? <textarea className="input text-[15px]" rows={3} defaultValue={p.description || ''} placeholder="Descreva a avaria" onBlur={e => e.target.value !== (p.description || '') && call(() => api(`/photos/${p.id}`, { method: 'PUT', body: { description: e.target.value } }), 'Descrição salva')} /> : (p.description || 'Sem descrição')}
                    </div>
                  </div>
                ))}
                {open && <PhotoButton onPhotos={addPhotos(kind)} label="Fotografar avaria" wide />}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
                {list.map((p: any) => <PhotoThumb key={p.id} src={`/uploads/${p.file}`} onClick={() => setZoom(`/uploads/${p.file}`)} onRemove={open ? () => call(() => api(`/photos/${p.id}`, { method: 'DELETE' })) : undefined} />)}
                {open && <PhotoButton onPhotos={addPhotos(kind)} />}
              </div>
            )}
          </Section>
        )
      })}

      {o.notes && <Section title="Observações"><div className="card p-4 text-sm whitespace-pre-wrap text-ink-2">{o.notes}</div></Section>}

      {!open && o.status === 'entregue' && (
        <div className="space-y-2.5">
          {o.client_phone && <a className="btn btn-accent btn-lg w-full" href={waLink(o.client_phone, shareText(o, session.business_name))} target="_blank" rel="noreferrer"><MessageCircle size={20} /> Enviar ordem ao cliente no WhatsApp</a>}
          <a className="btn w-full" href={`/os/${o.token}`} target="_blank" rel="noreferrer"><ExternalLink size={18} /> Abrir o documento da ordem</a>
        </div>
      )}
      {open && (
        <>
          <div className="flex flex-wrap gap-2">
            <a className="btn btn-sm" href={`/os/${o.token}`} target="_blank" rel="noreferrer"><ExternalLink size={16} /> Documento</a>
            {o.client_phone && <a className="btn btn-sm" href={waLink(o.client_phone, shareText(o, session.business_name))} target="_blank" rel="noreferrer"><MessageCircle size={16} /> Enviar ao cliente</a>}
            {o.status === 'pronto' && <Btn size="sm" onClick={() => status('em_andamento')}><RotateCcw size={16} /> Voltar para em andamento</Btn>}
            {session.can('gerente') && <Btn size="sm" kind="danger" onClick={() => confirm('Cancelar esta ordem de serviço?') && status('cancelado', 'Ordem cancelada')}>Cancelar ordem</Btn>}
          </div>
          <div className="no-print fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-30 border-t border-line bg-surface/95 backdrop-blur lg:bottom-0 lg:left-60">
            <div className="mx-auto flex max-w-2xl gap-2 px-4 py-3">
              {o.status === 'aguardando' && <Btn kind="primary" size="lg" className="flex-1" busy={act.busy} onClick={() => status('em_andamento')}><Play size={18} /> Iniciar serviço</Btn>}
              {o.status === 'em_andamento' && <Btn kind="primary" size="lg" className="flex-1" busy={act.busy} onClick={() => status('pronto', 'Veículo pronto')}><Check size={18} /> Marcar como pronto</Btn>}
              <Btn kind={o.status === 'pronto' ? 'accent' : undefined} size="lg" className={o.status === 'pronto' ? 'flex-1' : ''} onClick={() => setCheckout(true)}>{o.status === 'pronto' ? 'Entregar ao cliente' : 'Entregar'}</Btn>
            </div>
          </div>
          <div className="h-24" />
        </>
      )}

      {adding && <AddItems order={o} onClose={() => setAdding(false)} onDone={() => { setAdding(false); reload() }} />}
      {checkout && <Checkout order={o} onClose={() => setCheckout(false)} onDone={() => { setCheckout(false); reload(); nav(`/ordens/${o.id}`, { replace: true }) }} />}
      <Lightbox src={zoom} onClose={() => setZoom(null)} />
    </Page>
  )
}

function AddItems({ order, onClose, onDone }: { order: any; onClose: () => void; onDone: () => void }) {
  const services = useLoad<any[]>('/services')
  const [picked, setPicked] = useState<number[]>([])
  const [extra, setExtra] = useState({ name: '', price: 0 })
  const act = useAction()
  const has = picked.length > 0 || extra.name.trim()
  return (
    <Sheet open onClose={onClose} title="Adicionar serviço"
      footer={<Btn kind="primary" size="lg" className="flex-1" disabled={!has} busy={act.busy} onClick={() => act.run(async () => { await api(`/orders/${order.id}/items`, { body: { service_ids: picked, extras: extra.name.trim() ? [extra] : [] } }); onDone() }, 'Serviço adicionado')}>Adicionar à ordem</Btn>}>
      {services.loading ? <Spinner /> : (
        <div className="space-y-2">
          {services.data!.map(s => {
            const on = picked.includes(s.id)
            return (
              <button key={s.id} aria-pressed={on} onClick={() => setPicked(on ? picked.filter(i => i !== s.id) : [...picked, s.id])} className={cx('card flex w-full cursor-pointer items-center gap-3 p-3.5 text-left', on && 'border-accent ring-1 ring-accent')}>
                <span className={cx('grid h-6 w-6 shrink-0 place-items-center rounded-full border', on ? 'border-accent bg-accent text-white' : 'border-ink-3/40')}>{on && <Check size={14} strokeWidth={3} />}</span>
                <span className="flex-1 font-medium">{s.name}</span>
                <span className="tabular-nums">{s.price_on_request ? 'Sob consulta' : money(priceFor(s, order.size))}</span>
              </button>
            )
          })}
          <div className="pt-3 text-xs font-medium text-ink-3">Ou um item avulso</div>
          <div className="flex gap-2">
            <input className="input" placeholder="Descrição" value={extra.name} onChange={e => setExtra({ ...extra, name: e.target.value })} />
            <NumInput className="w-36 shrink-0" prefix="R$" value={extra.price} onChange={n => setExtra({ ...extra, price: n ?? 0 })} />
          </div>
        </div>
      )}
    </Sheet>
  )
}

function Checkout({ order: o, onClose, onDone }: { order: any; onClose: () => void; onDone: () => void }) {
  const session = useSession()
  const settings = useLoad<any>('/settings')
  const [after, setAfter] = useState<string[]>([])
  const [discount, setDiscount] = useState<number | null>(null)
  const [surcharge, setSurcharge] = useState<number | null>(null)
  const [reason, setReason] = useState('')
  const [payment, setPayment] = useState('')
  const act = useAction()
  const maxPct = settings.data?.max_discount_pct_usuario ?? 0
  const canAdjust = session.can('gerente')
  const total = Math.max(0, o.subtotal - (discount || 0) + (surcharge || 0))
  const submit = () => act.run(async () => {
    await api(`/orders/${o.id}/checkout`, { body: { discount: discount || 0, surcharge: surcharge || 0, adjust_reason: reason, payment_method: payment, photos: after.map(data => ({ kind: 'depois', data })) } })
    onDone()
  }, 'Entrega concluida')
  return (
    <Sheet open onClose={onClose} title={`Entrega - OS ${o.id}`}
      footer={<Btn kind="accent" size="lg" className="flex-1" disabled={!payment} busy={act.busy} onClick={submit}><Check size={20} /> Concluir e entregar - {money(total)}</Btn>}>
      <div className="space-y-6">
        <div>
          <h3 className="mb-2 font-semibold">Revise o pedido</h3>
          <div className="card divide-y divide-line text-sm">
            {o.items.map((i: any) => <div key={i.id} className="flex justify-between gap-3 px-4 py-2.5"><span>{i.name}</span><span className="tabular-nums">{money(i.price)}</span></div>)}
            <div className="flex justify-between px-4 py-2.5 font-medium"><span>Subtotal</span><span className="tabular-nums">{money(o.subtotal)}</span></div>
          </div>
        </div>
        <div>
          <h3 className="font-semibold">Fotos do depois</h3>
          <p className="mb-2 text-sm text-ink-3">Elas vão para o documento que o cliente recebe.</p>
          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
            {after.map((src, i) => <PhotoThumb key={i} src={src} onRemove={() => setAfter(after.filter((_, j) => j !== i))} />)}
            <PhotoButton onPhotos={p => setAfter(a => [...a, ...p])} />
          </div>
        </div>
        <div>
          <h3 className="mb-2 font-semibold">Desconto ou acréscimo</h3>
          {canAdjust || maxPct > 0 ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Desconto" hint={!canAdjust ? `Até ${maxPct}% (${money(o.subtotal * maxPct / 100)})` : undefined}><NumInput prefix="R$" value={discount} onChange={setDiscount} /></Field>
                <Field label="Acréscimo"><NumInput prefix="R$" value={surcharge} onChange={setSurcharge} disabled={!canAdjust} /></Field>
              </div>
              {(discount || surcharge) ? <Field label="Motivo"><input className="input" value={reason} onChange={e => setReason(e.target.value)} placeholder="Ex.: cliente fidelidade, sujeira pesada" /></Field> : null}
            </div>
          ) : <div className="rounded-xl bg-sunken p-3.5 text-sm text-ink-2">Seu perfil não aplica desconto nem acréscimo. Se precisar, chame um gerente para fazer a entrega.</div>}
        </div>
        <div>
          <h3 className="mb-2 font-semibold">Forma de pagamento</h3>
          <div className="flex flex-wrap gap-2">{PAYMENTS.map(p => <button key={p} aria-pressed={payment === p} onClick={() => setPayment(p)} className={cx('chip', payment === p && 'chip-on')}>{p}</button>)}</div>
        </div>
      </div>
    </Sheet>
  )
}
