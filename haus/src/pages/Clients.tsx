import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ChevronRight, MessageCircle, Plus, Search, Trash2, Users } from 'lucide-react'
import { api, dateBr, money, phoneBr, plateBr, useDebounced, useLoad, waLink } from '../lib'
import { useSession } from '../main'
import { Badge, Btn, Empty, ErrorBox, Field, Input, Page, Section, Sheet, Spinner, useAction } from '../ui'
import { NewClientSheet } from './Checkin'

export function ClientsPage() {
  const nav = useNavigate()
  const [term, setTerm] = useState('')
  const q = useDebounced(term.trim())
  const list = useLoad<any[]>(`/clients${q ? `?q=${encodeURIComponent(q)}` : ''}`)
  const [form, setForm] = useState<any>(null)
  return (
    <Page title="Clientes" actions={<Btn kind="primary" onClick={() => setForm({ name: '', phone: '', plate: '', model: '' })}><Plus size={18} /> <span className="hidden sm:inline">Novo cliente</span></Btn>}>
      <div className="relative mb-4">
        <Search size={18} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-3" />
        <input className="input pl-10" placeholder="Buscar por nome, telefone ou placa" value={term} onChange={e => setTerm(e.target.value)} aria-label="Buscar cliente" />
      </div>
      {list.loading ? <Spinner /> : list.error ? <ErrorBox msg={list.error} retry={list.reload} /> : !list.data?.length
        ? <Empty icon={<Users />} title={q ? 'Nenhum cliente encontrado' : 'Nenhum cliente ainda'} text="Os clientes entram pelo check-in, pelo QR Code ou pelo WhatsApp." />
        : <div className="card divide-y divide-line">
            {list.data.map(c => (
              <Link key={c.id} to={`/clientes/${c.id}`} className="flex items-center gap-3 p-4 active:bg-sunken">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-sunken font-semibold text-ink-2">{c.name[0]?.toUpperCase()}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{c.name}</span>
                  <span className="block truncate text-sm text-ink-3">{[phoneBr(c.phone), ...c.vehicles.map((v: any) => plateBr(v.plate) || v.model)].filter(Boolean).join(' - ') || 'Sem telefone'}</span>
                </span>
                <ChevronRight size={18} className="text-ink-3" />
              </Link>
            ))}
          </div>}
      <NewClientSheet form={form} setForm={setForm} onPick={c => nav(`/clientes/${c.id}`)} />
    </Page>
  )
}

export function ClientPage() {
  const { id } = useParams()
  const nav = useNavigate()
  const session = useSession()
  const { data: c, loading, error, reload } = useLoad<any>(`/clients/${id}`)
  const [f, setF] = useState({ name: '', phone: '', notes: '' })
  const [veh, setVeh] = useState<any>(null)
  const act = useAction()
  useEffect(() => { if (c) setF({ name: c.name, phone: phoneBr(c.phone), notes: c.notes || '' }) }, [c])
  if (loading) return <Spinner />
  if (error || !c) return <Page title="Cliente" back="/clientes"><ErrorBox msg={error || 'Não encontrado'} /></Page>
  const dirty = f.name !== c.name || f.phone !== phoneBr(c.phone) || f.notes !== (c.notes || '')
  const saveVeh = () => act.run(async () => {
    await api(veh.id ? `/vehicles/${veh.id}` : `/clients/${c.id}/vehicles`, { method: veh.id ? 'PUT' : 'POST', body: veh })
    setVeh(null); reload()
  }, 'Veículo salvo')
  return (
    <Page narrow title={c.name} back="/clientes" sub={`Cliente desde ${dateBr(c.created_at.replace(' ', 'T') + 'Z', { month: 'long', year: 'numeric' })}`}
      actions={<Link to={`/checkin?cliente=${c.id}`} className="btn btn-accent">Check-in</Link>}>
      <div className="card mb-7 space-y-4 p-4">
        <Field label="Nome"><Input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Telefone (WhatsApp)">
          <div className="flex gap-2">
            <Input type="tel" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} />
            {c.phone && <a className="btn shrink-0" href={waLink(c.phone)} target="_blank" rel="noreferrer" aria-label="Abrir WhatsApp"><MessageCircle size={18} /></a>}
          </div>
        </Field>
        <Field label="Observações"><textarea className="input" rows={2} value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} /></Field>
        <div className="flex justify-between gap-2">
          <Btn kind="primary" disabled={!dirty || !f.name.trim()} busy={act.busy} onClick={() => act.run(async () => { await api(`/clients/${c.id}`, { method: 'PUT', body: f }); reload() }, 'Cliente salvo')}>Salvar</Btn>
          {session.can('gerente') && !c.orders.length && <Btn kind="danger" onClick={() => confirm('Excluir este cliente?') && act.run(async () => { await api(`/clients/${c.id}`, { method: 'DELETE' }); nav('/clientes') })}><Trash2 size={16} /> Excluir</Btn>}
        </div>
      </div>
      <Section title="Veículos" action={<Btn size="sm" onClick={() => setVeh({ plate: '', model: '', color: '', size: 'P' })}><Plus size={16} /> Adicionar</Btn>}>
        {!c.vehicles.length ? <Empty title="Nenhum veículo cadastrado" /> : (
          <div className="card divide-y divide-line">
            {c.vehicles.map((v: any) => (
              <button key={v.id} className="flex w-full cursor-pointer items-center gap-3 p-4 text-left active:bg-sunken" onClick={() => setVeh({ ...v, plate: v.plate || '', model: v.model || '', color: v.color || '' })}>
                <span className="font-semibold">{plateBr(v.plate) || 'Sem placa'}</span>
                <span className="flex-1 text-sm text-ink-2">{[v.model, v.color].filter(Boolean).join(' - ')}</span>
                <Badge>Porte {v.size}</Badge>
              </button>
            ))}
          </div>
        )}
      </Section>
      <Section title="Histórico">
        {!c.orders.length ? <Empty title="Nenhuma ordem de serviço ainda" /> : (
          <div className="card divide-y divide-line">
            {c.orders.map((o: any) => (
              <Link key={o.id} to={`/ordens/${o.id}`} className="flex items-center gap-3 p-4 active:bg-sunken">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{o.services}</span>
                  <span className="block text-xs text-ink-3">{dateBr(o.checkin_at, { day: '2-digit', month: '2-digit', year: 'numeric' })} - {plateBr(o.plate) || o.model || 'sem veículo'}</span>
                </span>
                <Badge status={o.status} />
                <span className="w-24 text-right text-sm font-medium tabular-nums">{money(o.total)}</span>
              </Link>
            ))}
          </div>
        )}
      </Section>
      <Sheet open={Boolean(veh)} onClose={() => setVeh(null)} title={veh?.id ? 'Editar veículo' : 'Novo veículo'}
        footer={<>
          {veh?.id && <Btn kind="danger" onClick={() => act.run(async () => { await api(`/vehicles/${veh.id}`, { method: 'DELETE' }); setVeh(null); reload() })}><Trash2 size={16} /></Btn>}
          <Btn kind="primary" className="flex-1" busy={act.busy} disabled={!veh?.plate.trim() && !veh?.model.trim()} onClick={saveVeh}>Salvar</Btn>
        </>}>
        {veh && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Placa"><Input value={veh.plate} onChange={e => setVeh({ ...veh, plate: e.target.value.toUpperCase() })} maxLength={8} /></Field>
              <Field label="Modelo"><Input value={veh.model} onChange={e => setVeh({ ...veh, model: e.target.value })} /></Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Cor"><Input value={veh.color} onChange={e => setVeh({ ...veh, color: e.target.value })} /></Field>
              <Field label="Porte"><select className="input" value={veh.size} onChange={e => setVeh({ ...veh, size: e.target.value })}><option value="P">P - Hatch / Sedan</option><option value="M">M - SUV</option><option value="G">G - Pickup / Van</option></select></Field>
            </div>
          </div>
        )}
      </Sheet>
    </Page>
  )
}
