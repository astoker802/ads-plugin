import { Link, useNavigate } from 'react-router-dom'
import { CalendarDays, Car, ChevronRight, Plus } from 'lucide-react'
import { dur, minutesSince, money, plateBr, timeBr, today, useLoad, useTick, weekdayBr, dateBr } from '../lib'
import { useSession } from '../main'
import { Badge, Empty, Page, Plate, Section, Spinner, Stat, cx } from '../ui'

export function OrderCard({ o }: { o: any }) {
  useTick()
  const elapsed = minutesSince(o.checkin_at, o.checkout_at)
  const late = !o.checkout_at && o.planned_min > 0 && elapsed > o.planned_min + 15 && o.status !== 'pronto'
  return (
    <Link to={`/ordens/${o.id}`} className="card flex items-center gap-3 p-4 active:bg-sunken">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          {o.plate ? <Plate value={o.plate} /> : <span className="truncate font-semibold">{o.model || 'Sem placa'}</span>}
          <Badge status={o.status} />
        </div>
        <div className="mt-1 truncate text-sm text-ink-2">{o.plate && o.model ? <b className="font-semibold text-ink">{o.model} · </b> : null}{o.client_name}</div>
        <div className="mt-1 truncate text-xs text-ink-3">{o.services}</div>
      </div>
      <div className="shrink-0 text-right">
        <div className={cx('text-sm font-medium tabular-nums', late && 'text-danger')}>{o.checkout_at ? money(o.total) : dur(elapsed)}</div>
        <div className="text-xs text-ink-3">{o.checkout_at ? dateBr(o.checkout_at) : `desde ${timeBr(o.checkin_at)}`}</div>
      </div>
      <ChevronRight size={18} className="shrink-0 text-ink-3" />
    </Link>
  )
}

export default function Home() {
  const s = useSession()
  const nav = useNavigate()
  const orders = useLoad<any[]>('/orders?status=abertas', { every: 30000 })
  const appts = useLoad<any[]>(`/appointments?from=${today()}`, { every: 60000 })
  const home = useLoad<any>('/home', { every: 60000 })
  const pending = (appts.data || []).filter(a => ['agendado', 'confirmado'].includes(a.status) && !a.order_id)
  return (
    <Page title={`Olá, ${s.user!.name.split(' ')[0]}`} sub={`${weekdayBr(today())}, ${dateBr(today(), { day: 'numeric', month: 'long' })}`}>
      <Link to="/checkin" className="btn btn-accent btn-lg mb-5 w-full lg:hidden"><Plus size={20} /> Novo check-in</Link>
      <div className="mb-7 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="No pátio agora" value={orders.data?.length ?? '-'} sub={`${orders.data?.filter(o => o.status === 'pronto').length ?? 0} prontos para entrega`} />
        <Stat label="Entregues hoje" value={home.data?.delivered_today ?? '-'} sub={home.data?.revenue_today != null ? money(home.data.revenue_today) : undefined} />
        <Stat label="Ocupação da agenda hoje" value={home.data ? `${home.data.occupancy}%` : '-'} sub={`${pending.length} a chegar`} />
        <Stat label="Produtos com estoque baixo" value={home.data?.low_stock ?? '-'} tone={home.data?.low_stock ? 'bad' : undefined} sub={<Link to="/estoque" className="underline">Ver estoque</Link>} />
      </div>
      <div className="grid gap-x-8 lg:grid-cols-2">
        <Section title="No pátio" action={<Link to="/ordens" className="btn btn-ghost btn-sm">Ver todas</Link>}>
          {orders.loading ? <Spinner /> : !orders.data?.length
            ? <Empty icon={<Car />} title="Nenhum veículo no pátio" text="Quando um cliente chegar, faca o check-in para abrir a ordem de serviço." />
            : <div className="space-y-2.5">{orders.data.map(o => <OrderCard key={o.id} o={o} />)}</div>}
        </Section>
        <Section title="Agenda de hoje" action={<Link to="/agenda" className="btn btn-ghost btn-sm">Abrir agenda</Link>}>
          {appts.loading ? <Spinner /> : !pending.length
            ? <Empty icon={<CalendarDays />} title="Ninguém mais agendado para hoje" />
            : <div className="space-y-2.5">{pending.map(a => (
                <div key={a.id} className="card flex items-center gap-3 p-4">
                  <div className="w-12 shrink-0 text-center"><div className="font-semibold tabular-nums">{a.start_at.slice(11)}</div><div className="text-xs text-ink-3">{a.end_at.slice(11)}</div></div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2"><Plate value={a.plate} /><span className="truncate font-semibold">{a.model || (a.plate ? '' : a.name || 'Cliente')}</span></div>
                    <div className="mt-0.5 truncate text-xs text-ink-3">{a.plate || a.model ? `${a.name || 'Cliente'} · ` : ''}{a.services.join(', ') || 'Serviço a definir'}</div>
                  </div>
                  <button className="btn btn-sm btn-primary" onClick={() => nav(`/checkin?agendamento=${a.id}`)}>Check-in</button>
                </div>
              ))}</div>}
        </Section>
      </div>
    </Page>
  )
}
