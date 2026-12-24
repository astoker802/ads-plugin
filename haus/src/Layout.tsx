import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { BarChart3, CalendarDays, ClipboardList, Home, Menu, Moon, Package, Plus, Settings, Sparkles, Sun, Users, Wallet, X } from 'lucide-react'
import { useSession } from './main'
import { DEMO, ROLES } from './lib'
import { useTheme } from './theme'
import { Logo, cx } from './ui'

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

export function ThemeToggle({ className }: { className?: string }) {
  const t = useTheme()
  return (
    <button onClick={t.toggle} className={cx('btn btn-ghost w-11 px-0', className)} aria-label={t.current === 'dark' ? 'Usar tema claro' : 'Usar tema escuro'} title={t.current === 'dark' ? 'Tema claro' : 'Tema escuro'}>
      {t.current === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
    </button>
  )
}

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
        ? cx('flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-semibold', isActive ? 'text-accent-ink' : 'text-ink-3')
        : cx('relative flex min-h-11 items-center gap-3 rounded-lg px-3 text-base font-medium', isActive ? 'bg-sunken font-semibold text-ink' : 'text-ink-2 hover:bg-sunken hover:text-ink')}>
      {({ isActive }) => (<>
        {!compact && isActive && <span className="absolute top-2 bottom-2 left-0 w-1 rounded-full bg-accent" aria-hidden="true" />}
        <n.icon size={compact ? 22 : 19} strokeWidth={isActive ? 2.2 : 1.8} />
        {n.label}
      </>)}
    </NavLink>
  )
  const demoNote = DEMO && <div className="no-print bg-blue px-4 py-1.5 text-center text-xs font-medium text-white">Demonstração: dados de exemplo, nada é salvo.</div>
  return (
    <div className="min-h-full lg:pl-64">
      {/* Computador e tablet deitado: menu lateral */}
      <aside className="no-print fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-line bg-surface lg:flex">
        <div className="flex h-[72px] items-center px-6 text-[22px]"><Logo /></div>
        <div className="px-4 pb-4"><NavLink to="/checkin" className="btn btn-accent w-full"><Plus size={18} strokeWidth={2.4} /> Novo check-in</NavLink></div>
        <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-4">{items.map(n => link(n))}</nav>
        <div className="flex items-center gap-2 border-t border-line py-3 pr-3 pl-6">
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold">{s.user!.name}</div>
            <div className="text-xs text-ink-3">{ROLES[s.user!.role]}</div>
          </div>
          <ThemeToggle />
        </div>
      </aside>

      {/* Celular e tablet em pé: faixa da marca no topo */}
      {!inFlow && (
        <header className="no-print sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur safe-t lg:hidden">
          <div className="flex h-13 items-center justify-between pr-1.5 pl-4 text-lg"><Logo /><ThemeToggle /></div>
        </header>
      )}
      {demoNote}

      <main><Outlet /></main>

      {/* Celular e tablet em pé: barra inferior com o check-in no centro */}
      {!inFlow && (
        <nav className="no-print fixed inset-x-0 bottom-0 z-40 flex items-stretch border-t border-line bg-surface/95 px-1 backdrop-blur safe-b lg:hidden" style={{ paddingTop: 0 }}>
          {link(NAV[0], true)}
          {link(NAV[1], true)}
          <NavLink to="/checkin" aria-label="Novo check-in" className="mx-1 mt-1 grid h-12 w-12 shrink-0 place-items-center rounded-full bg-accent text-on-accent"><Plus size={28} strokeWidth={2.4} /></NavLink>
          {link(NAV[2], true)}
          <button onClick={() => setMore(true)} className="flex min-h-14 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 text-xs font-semibold text-ink-3"><Menu size={22} strokeWidth={1.8} />Mais</button>
        </nav>
      )}
      {more && (
        <div className="fixed inset-0 z-50 bg-scrim/55 lg:hidden" onClick={() => setMore(false)}>
          <div className="sheet absolute inset-x-0 bottom-0 rounded-t-3xl bg-surface p-4 safe-b" onClick={e => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between pl-2">
              <div><div className="font-semibold">{s.user!.name}</div><div className="text-xs text-ink-3">{ROLES[s.user!.role]}</div></div>
              <button className="btn btn-ghost w-11 px-0" onClick={() => setMore(false)} aria-label="Fechar"><X size={20} /></button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {items.slice(3).map(n => (
                <NavLink key={n.to} to={n.to} className={({ isActive }) => cx('flex min-h-20 flex-col items-center justify-center gap-1.5 rounded-xl border text-sm font-medium', isActive ? 'border-accent text-ink' : 'border-line bg-sunken text-ink-2')}>
                  <n.icon size={22} strokeWidth={1.8} />{n.label}
                </NavLink>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
