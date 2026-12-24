import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Camera, Check, Loader2, X } from 'lucide-react'
import { STATUS, fileToDataUrl, num } from './lib'

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

// ---------- Avisos rapidos ----------
type Toast = { id: number; text: string; kind: 'ok' | 'erro' }
const ToastCtx = createContext<(text: string, kind?: Toast['kind']) => void>(() => {})
export const useToast = () => useContext(ToastCtx)
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([])
  const push = (text: string, kind: Toast['kind'] = 'ok') => {
    const id = Date.now() + Math.random()
    setItems(x => [...x, { id, text, kind }])
    setTimeout(() => setItems(x => x.filter(t => t.id !== id)), kind === 'erro' ? 5000 : 2600)
  }
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex flex-col items-center gap-2 px-4 safe-t" aria-live="polite">
        {items.map(t => (
          <div key={t.id} className={cx('sheet pointer-events-auto flex max-w-md items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium shadow-lg', t.kind === 'erro' ? 'bg-danger text-surface' : 'bg-ink text-on-ink')}>
            {t.kind === 'ok' && <Check size={16} />} {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

/** Executa uma ação mostrando carregamento e avisando em caso de erro. */
export function useAction() {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const run = async <T,>(fn: () => Promise<T>, okMsg?: string): Promise<T | undefined> => {
    if (busy) return
    setBusy(true)
    try { const r = await fn(); if (okMsg) toast(okMsg); return r }
    catch (e: any) { toast(e.message || 'Algo deu errado.', 'erro') }
    finally { setBusy(false) }
  }
  return { busy, run }
}

// ---------- Básicos ----------
export function Btn({ kind, size, busy, className, children, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'primary' | 'accent' | 'ghost' | 'danger'; size?: 'sm' | 'lg'; busy?: boolean }) {
  return (
    <button type="button" {...p} disabled={p.disabled || busy} className={cx('btn', kind && `btn-${kind}`, size && `btn-${size}`, className)}>
      {busy ? <Loader2 size={18} className="animate-spin" /> : children}
    </button>
  )
}
/** Campo em linha: rótulo à esquerda e controle à direita. Agrupe vários dentro de um elemento com a classe "form". */
export function Field({ label, hint, children, className }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  const optional = label.endsWith(' (opcional)')
  return (
    <label className={cx('field', className)}>
      <span className="field-label">{optional ? label.slice(0, -11) : label}{optional && <em>opcional</em>}</span>
      <span className="field-body block">
        {children}
        {hint && <span className="field-hint">{hint}</span>}
      </span>
    </label>
  )
}
/** Marca da Haus: três barras inclinadas e o nome. O tamanho acompanha o font-size do elemento. */
export const Logo = ({ className, name = true }: { className?: string; name?: boolean }) => (
  <span className={cx('logo', className)} role="img" aria-label="HAUS DETAIL"><span className="bars" aria-hidden="true"><i /><i /><i /></span>{name && <><b aria-hidden="true">HAUS</b><small aria-hidden="true">DETAIL</small></>}</span>
)
export const Plate = ({ value }: { value?: string | null }) => (value ? <span className="plate">{value.length === 7 ? `${value.slice(0, 3)}-${value.slice(3)}` : value}</span> : null)
export const Input = (p: React.InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx('input', p.className)} />
/** Campo de valor em reais ou quantidade, aceita vírgula. */
export function NumInput({ value, onChange, prefix, suffix, className, ...p }: Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { value: number | null; onChange: (n: number | null) => void; prefix?: string; suffix?: string }) {
  const [text, setText] = useState(value === null || value === undefined ? '' : String(value).replace('.', ','))
  const last = useRef(value)
  useEffect(() => { if (value !== last.current) { last.current = value; setText(value === null || value === undefined ? '' : String(value).replace('.', ',')) } }, [value])
  return (
    <div className={cx('input flex items-center gap-2', p.disabled && 'opacity-50', className)}>
      {prefix && <span className="text-sm text-ink-3">{prefix}</span>}
      <input {...p} inputMode="decimal" className="num w-full min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-ink-3" value={text}
        onChange={e => { const t = e.target.value.replace(/[^\d.,]/g, ''); setText(t); const n = t === '' ? null : num(t); last.current = n; onChange(n) }} />
      {suffix && <span className="text-sm text-ink-3">{suffix}</span>}
    </div>
  )
}
export const Badge = ({ status, children, cls }: { status?: string; children?: ReactNode; cls?: string }) => (
  <span className={cx('inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap', cls ?? STATUS[status || '']?.cls ?? 'bg-sunken text-ink-2')}>{children ?? STATUS[status || '']?.label ?? status}</span>
)
export const Spinner = () => <div className="grid place-items-center py-16 text-ink-3"><Loader2 className="animate-spin" /></div>
export const ErrorBox = ({ msg, retry }: { msg: string; retry?: () => void }) => (
  <div className="card flex flex-col items-center gap-3 p-8 text-center text-sm text-ink-2">{msg}{retry && <Btn size="sm" onClick={retry}>Tentar de novo</Btn>}</div>
)
export const Empty = ({ icon, title, text, children }: { icon?: ReactNode; title: string; text?: string; children?: ReactNode }) => (
  <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-line px-6 py-10 text-center">
    {icon && <div className="mb-1 text-ink-3">{icon}</div>}
    <div className="font-medium">{title}</div>
    {text && <div className="max-w-sm text-sm text-ink-3">{text}</div>}
    {children && <div className="mt-3">{children}</div>}
  </div>
)

export function Page({ title, sub, back, actions, children, narrow }: { title: ReactNode; sub?: ReactNode; back?: string | (() => void); actions?: ReactNode; children: ReactNode; narrow?: boolean }) {
  return (
    <div className={cx('mx-auto w-full px-4 pt-4 pb-28 lg:px-8 lg:pt-8 lg:pb-12', narrow ? 'max-w-2xl' : 'max-w-6xl')}>
      <header className="mb-6 flex items-start gap-2">
        {back && (typeof back === 'string'
          ? <Link to={back} className="btn btn-ghost -ml-2 w-11 px-0" aria-label="Voltar"><ArrowLeft size={20} /></Link>
          : <button className="btn btn-ghost -ml-2 w-11 px-0" onClick={back} aria-label="Voltar"><ArrowLeft size={20} /></button>)}
        <div className="min-w-0 flex-1 py-1.5">
          <h1 className="display line-clamp-2 py-0.5 text-[1.7rem] break-words lg:text-[2rem]">{title}</h1>
          {sub && <div className="mt-0.5 text-sm text-ink-3">{sub}</div>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </header>
      {children}
    </div>
  )
}
export const Section = ({ title, action, children, className }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={cx('mb-7', className)}>
    <div className="mb-2.5 flex min-h-9 items-center justify-between gap-2">
      <h2 className="text-lg font-bold tracking-tight">{title}</h2>
      {action}
    </div>
    {children}
  </section>
)
export const Stat = ({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'good' | 'bad' }) => (
  <div className="card p-4">
    <div className="text-xs font-medium text-ink-3">{label}</div>
    <div className={cx('display mt-1 text-3xl tabular-nums', tone === 'good' && 'text-ok', tone === 'bad' && 'text-danger')}>{value}</div>
    {sub && <div className="mt-0.5 text-xs text-ink-3">{sub}</div>}
  </div>
)

/** Painel sobreposto: sobe de baixo no celular, centralizado no computador. */
export function Sheet({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return
    const f = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', f)
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', f); document.body.style.overflow = '' }
  }, [open])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-scrim/55 lg:items-center lg:p-6" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className={cx('sheet flex max-h-[92dvh] w-full flex-col rounded-t-3xl bg-surface lg:rounded-3xl', wide ? 'lg:max-w-3xl' : 'lg:max-w-lg')}>
        <div className="flex items-center justify-between gap-2 border-b border-line py-2 pr-2 pl-5">
          <h2 className="display truncate text-xl">{title}</h2>
          <button className="btn btn-ghost w-11 px-0" onClick={onClose} aria-label="Fechar"><X size={20} /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
        {footer && <div className="flex gap-2 border-t border-line px-5 pt-3 safe-b">{footer}</div>}
      </div>
    </div>
  )
}

export function Tabs<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <div className="mb-5 flex gap-1 overflow-x-auto rounded-xl bg-sunken p-1" role="tablist">
      {options.map(([v, label]) => (
        <button key={v} role="tab" aria-selected={v === value} onClick={() => onChange(v)} className={cx('min-h-9 flex-1 cursor-pointer rounded-lg px-4 text-sm font-semibold whitespace-nowrap', v === value ? 'bg-surface text-ink shadow-sm' : 'text-ink-3 hover:text-ink')}>{label}</button>
      ))}
    </div>
  )
}

/** Botao que abre a câmera no celular (ou o seletor de arquivos no computador). */
export function PhotoButton({ onPhotos, label = 'Tirar foto', wide }: { onPhotos: (dataUrls: string[]) => void; label?: string; wide?: boolean }) {
  const ref = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  return (
    <>
      <input ref={ref} type="file" accept="image/*" capture="environment" multiple hidden
        onChange={async e => {
          const files = [...(e.target.files || [])]
          e.target.value = ''
          if (!files.length) return
          setBusy(true)
          try { onPhotos(await Promise.all(files.map(f => fileToDataUrl(f)))) } finally { setBusy(false) }
        }} />
      <button type="button" onClick={() => ref.current?.click()} className={cx('flex cursor-pointer items-center justify-center rounded-2xl border border-dashed border-ink-3/50 bg-surface text-sm font-medium text-ink-2 active:bg-sunken', wide ? 'min-h-16 w-full gap-2.5' : 'aspect-square flex-col gap-1.5')}>
        {busy ? <Loader2 className="animate-spin" /> : <Camera />}
        {label}
      </button>
    </>
  )
}
export const PhotoThumb = ({ src, onRemove, onClick }: { src: string; onRemove?: () => void; onClick?: () => void }) => (
  <div className="relative aspect-square overflow-hidden rounded-2xl bg-sunken">
    <img src={src} alt="" className="h-full w-full object-cover" onClick={onClick} loading="lazy" />
    {onRemove && <button type="button" onClick={onRemove} aria-label="Remover foto" className="absolute top-1.5 right-1.5 grid h-8 w-8 cursor-pointer place-items-center rounded-full bg-scrim/70 text-white"><X size={16} /></button>}
  </div>
)
export function Lightbox({ src, onClose }: { src: string | null; onClose: () => void }) {
  if (!src) return null
  return <div className="fixed inset-0 z-[70] grid place-items-center bg-scrim/90 p-4" onClick={onClose}><img src={src} alt="" className="max-h-full max-w-full rounded-xl" /></div>
}
