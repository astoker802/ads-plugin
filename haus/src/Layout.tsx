import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { BarChart3, CalendarDays, ClipboardList, Home, Menu, Package, Plus, Settings, Sparkles, Users, Wallet, X } from 'lucide-react'
import { useSession } from './main'
import { ROLES } from './lib'
import { cx } from './ui'

const NAV = [
  { to: '/', label: 'Hoje', icon: Home, role: 'usuario' },
  { to: '/ordens', label: 'Ordens', icon: ClipboardList, role: 'usuario' },
  { to: '/agenda', label: 'Agenda', icon: CalendarDays, role: 'usuario' },
  { to: '/clientes', label: 'Clientes', icon: Users, role: 'usuario' },
  { to: '/servicos', label: 'Serviços', icon: Sparkles, role: 'usuario' },
  { to: '/estoque', label: 'Estoque', icon: Package, role: 'usuario' },
  { to: '/financeiro', label: 'Financeiro', icon: Wallet, role: 'gerente' },
  { to: '/painel', label: 'Painel', icon: BarChart3, role: 'gerente' },
  { to: '/config', label: 'Ajustes', icon: Settings, role: 'usuario' },
] as const

export default function Layout() {
  const s = useSession()
  const loc = useLocation()
  const [more, setMore] = useState(false)
  useEffect(() => setMore(false), [loc.pathname])
  const items = NAV.filter(n => s.can(n.role))
  const inFlow = loc.pathname === '/checkin'
  const link = (n: (typeof NAV)[number], compact = false) => (
    <NavLink key={n.to} to={n.to} end={n.to === '/'}
      className={({ isActive }) => compact
        ? cx('flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium', isActive ? 'text-ink' : 'text-ink-3')
        : cx('flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-medium', isActive ? 'bg-ink text-white' : 'text-ink-2 hover:bg-sunken')}>
      <n.icon size={compact ? 22 : 19} strokeWidth={1.9} />
      {n.label}
    </NavLink>
  )
  return (
    <div className="min-h-full lg:pl-60">
      {/* Computador e tablet deitado: menu lateral */}
      <aside className="no-print fixed inset-y-0 left-0 hidden w-60 flex-col border-r border-line bg-surface p-4 lg:flex">
        <div className="mb-6 flex items-center gap-2.5 px-2 pt-2">
          <img src="/icon.svg" alt="" className="h-8 w-8 rounded-lg" />
          <span className="text-lg font-semibold tracking-tight">{s.business_name}</span>
        </div>
        <NavLink to="/checkin" className="btn btn-accent mb-4"><Plus size={18} /> Novo check-in</NavLink>
        <nav className="flex flex-1 flex-col gap-1">{items.map(n => link(n))}</nav>
        <div className="border-t border-line px-2 pt-3">
          <div className="truncate text-sm font-medium">{s.user!.name}</div>
          <div className="text-xs text-ink-3">{ROLES[s.user!.role]}</div>
        </div>
      </aside>

      <main><Outlet /></main>

      {/* Celular e tablet em pé: barra inferior com o check-in no centro */}
      {!inFlow && (
        <nav className="no-print fixed inset-x-0 bottom-0 z-40 flex items-stretch border-t border-line bg-surface/95 px-1 backdrop-blur safe-b lg:hidden" style={{ paddingTop: 0 }}>
          {link(NAV[0], true)}
          {link(NAV[1], true)}
          <NavLink to="/checkin" aria-label="Novo check-in" className="mx-1 -mt-5 grid h-14 w-14 shrink-0 place-items-center self-start rounded-full bg-accent text-white shadow-lg shadow-accent/30"><Plus size={26} /></NavLink>
          {link(NAV[2], true)}
          <button onClick={() => setMore(true)} className="flex min-h-14 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-ink-3"><Menu size={22} strokeWidth={1.9} />Mais</button>
        </nav>
      )}
      {more && (
        <div className="fixed inset-0 z-50 bg-ink/40 lg:hidden" onClick={() => setMore(false)}>
          <div className="sheet absolute inset-x-0 bottom-0 rounded-t-3xl bg-surface p-4 safe-b" onClick={e => e.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between pl-2">
              <div><div className="font-semibold">{s.user!.name}</div><div className="text-xs text-ink-3">{ROLES[s.user!.role]}</div></div>
              <button className="btn btn-ghost w-11 px-0" onClick={() => setMore(false)} aria-label="Fechar"><X size={20} /></button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {items.slice(3).map(n => (
                <NavLink key={n.to} to={n.to} className="flex min-h-20 flex-col items-center justify-center gap-1.5 rounded-2xl bg-sunken text-sm font-medium text-ink-2">
                  <n.icon size={22} strokeWidth={1.9} />{n.label}
                </NavLink>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
