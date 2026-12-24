import { useCallback, useEffect, useRef, useState } from 'react'

/** Versão de demonstração: o servidor roda dentro do navegador, com dados de exemplo. */
declare const __DEMO__: boolean
export const DEMO = __DEMO__
const demoServer = __DEMO__ ? import('../demo/adapter.ts') : null
/** Endereço de uma foto ou nota enviada. */
export const fileUrl = (name: string) => (DEMO && (globalThis as any).__hausFiles?.get(name)) || `/uploads/${name}`
/** Endereço completo de uma página do sistema, para copiar ou colocar em QR Code. */
export const appUrl = (path: string) => (DEMO ? `${location.href.split('#')[0]}#${path}` : location.origin + path)

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response
  try {
    res = await (demoServer ? (await demoServer).request : (p: string, i: RequestInit) => fetch('/api' + p, i))(path, {
      method: opts.method || (opts.body !== undefined ? 'POST' : 'GET'),
      headers: opts.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      credentials: 'same-origin',
    })
  } catch {
    throw new Error('Sem conexão. Verifique a internet e tente de novo.')
  }
  const data = await res.json().catch(() => ({}))
  if (res.status === 401 && !path.startsWith('/login') && !path.startsWith('/public')) window.dispatchEvent(new Event('haus:logout'))
  if (!res.ok) throw Object.assign(new Error(data.error || 'Algo deu errado. Tente de novo.'), { status: res.status, data })
  return data as T
}

/** Carrega um recurso da API e recarrega quando o caminho muda. */
export function useLoad<T = any>(path: string | null, opts: { every?: number } = {}) {
  const [data, setData] = useState<T | undefined>()
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(Boolean(path))
  const seq = useRef(0)
  const reload = useCallback(async () => {
    if (!path) return
    const n = ++seq.current
    try {
      const d = await api<T>(path)
      if (n === seq.current) { setData(d); setError(null) }
    } catch (e: any) {
      if (n === seq.current) setError(e.message)
    } finally {
      if (n === seq.current) setLoading(false)
    }
  }, [path])
  useEffect(() => {
    setLoading(Boolean(path))
    reload()
    if (!opts.every) return
    const t = setInterval(() => document.visibilityState === 'visible' && reload(), opts.every)
    return () => clearInterval(t)
  }, [reload, opts.every])
  return { data, error, loading, reload, setData }
}

export function useDebounced<T>(value: T, ms = 250) {
  const [v, setV] = useState(value)
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t) }, [value, ms])
  return v
}
/** Relogio que atualiza a tela a cada 30 s, para os cronômetros. */
export function useTick(ms = 30000) {
  const [, set] = useState(0)
  useEffect(() => { const t = setInterval(() => set(n => n + 1), ms); return () => clearInterval(t) }, [ms])
}
export function useIsMobile() {
  const mq = '(max-width: 1023px)'
  const [m, setM] = useState(() => window.matchMedia(mq).matches)
  useEffect(() => { const l = window.matchMedia(mq); const f = () => setM(l.matches); l.addEventListener('change', f); return () => l.removeEventListener('change', f) }, [])
  return m
}
export const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true

// ---------- Formatação ----------
const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
export const money = (n?: number | null) => BRL.format(n || 0)
export const nfmt = (n: number, d = 0) => n.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d })
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
export const addDays = (date: string, n: number) => { const d = new Date(date + 'T12:00'); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
export const dateBr = (iso?: string | null, opts: Intl.DateTimeFormatOptions = { day: '2-digit', month: '2-digit' }) => (iso ? new Date(iso.length === 10 ? iso + 'T12:00' : iso).toLocaleDateString('pt-BR', opts) : '')
export const timeBr = (iso?: string | null) => (iso ? new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '')
export const dateTimeBr = (iso?: string | null) => (iso ? `${dateBr(iso)} ${timeBr(iso)}` : '')
export const weekdayBr = (date: string, style: 'short' | 'long' = 'long') => new Date(date + 'T12:00').toLocaleDateString('pt-BR', { weekday: style }).replace('.', '')
export function dur(min?: number | null) {
  if (min === null || min === undefined) return '-'
  const m = Math.round(min)
  if (m < 60) return `${m} min`
  return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.floor(m / 60)} h`
}
export const minutesSince = (iso?: string | null, until?: string | null) => (iso ? Math.max(0, ((until ? new Date(until) : new Date()).getTime() - new Date(iso).getTime()) / 60000) : 0)
export function phoneBr(p?: string | null) {
  if (!p) return ''
  const d = p.startsWith('55') && p.length >= 12 ? p.slice(2) : p
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return p
}
export const plateBr = (p?: string | null) => (p && p.length === 7 ? `${p.slice(0, 3)}-${p.slice(3)}` : p || '')
/** Quantidade na unidade de leitura: 1500 ml -> 1,5 L */
export function qtyFmt(q: number, unit: string) {
  if (unit === 'un') return `${nfmt(q, q % 1 ? 1 : 0)} un`
  const big = unit === 'ml' ? 'L' : 'kg'
  return Math.abs(q) >= 1000 ? `${nfmt(q / 1000, 2).replace(/,00$/, '').replace(/(,\d)0$/, '$1')} ${big}` : `${nfmt(q, q % 1 ? 1 : 0)} ${unit}`
}
/** Custo por unidade de leitura: R$/L, R$/kg ou R$/un */
export const costFmt = (avg: number, unit: string) => (unit === 'un' ? `${money(avg)}/un` : `${money(avg * 1000)}/${unit === 'ml' ? 'L' : 'kg'}`)
export const waLink = (phone: string, text?: string) => `https://wa.me/${phone}${text ? `?text=${encodeURIComponent(text)}` : ''}`
export const num = (v: string | number) => { const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0 }

export const STATUS: Record<string, { label: string; cls: string }> = {
  aguardando: { label: 'Aguardando', cls: 'bg-warn-soft text-warn' },
  em_andamento: { label: 'Em andamento', cls: 'bg-info-soft text-info' },
  pronto: { label: 'Pronto', cls: 'bg-ok-soft text-ok' },
  entregue: { label: 'Entregue', cls: 'bg-sunken text-ink-2' },
  cancelado: { label: 'Cancelado', cls: 'bg-danger-soft text-danger' },
  agendado: { label: 'Agendado', cls: 'bg-warn-soft text-warn' },
  confirmado: { label: 'Confirmado', cls: 'bg-info-soft text-info' },
  concluido: { label: 'Concluído', cls: 'bg-sunken text-ink-2' },
  faltou: { label: 'Não veio', cls: 'bg-danger-soft text-danger' },
}
export const ROLES: Record<string, string> = { admin: 'Administrador', gerente: 'Gerente', usuario: 'Usuário' }
export const PAYMENTS = ['Pix', 'Cartão de crédito', 'Cartão de débito', 'Dinheiro']
export const EXPENSE_CATEGORIES = ['Aluguel', 'Água e energia', 'Salários', 'Impostos e taxas', 'Manutenção', 'Marketing', 'Equipamentos', 'Outras']

/** Reduz a foto antes de enviar: mais rápido no 4G e ocupa menos espaco. */
export async function fileToDataUrl(file: File, max = 1600, quality = 0.8): Promise<string> {
  if (!file.type.startsWith('image/')) {
    return new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = no; r.readAsDataURL(file) })
  }
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions)
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale)
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', quality)
}
