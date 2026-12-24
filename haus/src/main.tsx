import { StrictMode, createContext, lazy, Suspense, useContext, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import '@fontsource/goldman/700.css'
import './index.css'
import { DEMO, api } from './lib'

const Router = DEMO ? HashRouter : BrowserRouter
import { Spinner, ToastProvider } from './ui'
import Layout from './Layout'
import Login from './pages/Login'
import Home from './pages/Home'
import Checkin from './pages/Checkin'
import { OrderPage, OrdersPage } from './pages/Orders'
import Agenda from './pages/Agenda'
import { ClientPage, ClientsPage } from './pages/Clients'
import { PublicBooking, PublicOrder, PublicRegister } from './pages/Public'

const Services = lazy(() => import('./pages/Services'))
const Stock = lazy(() => import('./pages/Stock'))
const Finance = lazy(() => import('./pages/Finance'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Settings = lazy(() => import('./pages/Settings'))

export type Role = 'usuario' | 'gerente' | 'admin'
export type Me = { user: { id: number; name: string; email: string; role: Role } | null; business_name: string; features: { ai: boolean; whatsapp: boolean } }
const RANK = { usuario: 1, gerente: 2, admin: 3 }
type Session = Me & { can: (role: Role) => boolean; refresh: () => Promise<void> }
const SessionCtx = createContext<Session>(null as any)
export const useSession = () => useContext(SessionCtx)

function App() {
  const [me, setMe] = useState<Me | null>(null)
  const refresh = async () => { try { setMe(await api<Me>('/me')) } catch { setMe(m => m ?? { user: null, business_name: 'Haus', features: { ai: false, whatsapp: false } }) } }
  useEffect(() => {
    refresh()
    const out = () => setMe(m => (m ? { ...m, user: null } : m))
    window.addEventListener('haus:logout', out)
    return () => window.removeEventListener('haus:logout', out)
  }, [])
  if (!me) return <Spinner />
  const session: Session = { ...me, refresh, can: role => Boolean(me.user && RANK[me.user.role] >= RANK[role]) }
  const guard = (role: Role, el: React.ReactNode) => (session.can(role) ? el : <Navigate to="/" replace />)
  return (
    <SessionCtx.Provider value={session}>
      <Suspense fallback={<Spinner />}>
        <Routes>
          <Route path="/os/:token" element={<PublicOrder />} />
          <Route path="/agendar" element={<PublicBooking />} />
          <Route path="/cadastro" element={<PublicRegister />} />
          {!me.user ? <Route path="*" element={<Login />} /> : (
            <Route element={<Layout />}>
              <Route path="/" element={<Home />} />
              <Route path="/checkin" element={<Checkin />} />
              <Route path="/ordens" element={<OrdersPage />} />
              <Route path="/ordens/:id" element={<OrderPage />} />
              <Route path="/agenda" element={<Agenda />} />
              <Route path="/clientes" element={<ClientsPage />} />
              <Route path="/clientes/:id" element={<ClientPage />} />
              <Route path="/servicos" element={<Services />} />
              <Route path="/estoque" element={<Stock />} />
              <Route path="/financeiro" element={guard('gerente', <Finance />)} />
              <Route path="/painel" element={guard('gerente', <Dashboard />)} />
              <Route path="/config" element={<Settings />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          )}
        </Routes>
      </Suspense>
    </SessionCtx.Provider>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Router>
      <ToastProvider>
        <App />
      </ToastProvider>
    </Router>
  </StrictMode>,
)
