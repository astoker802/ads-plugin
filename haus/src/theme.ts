import { useEffect, useState } from 'react'

export type ThemePref = 'auto' | 'light' | 'dark'
const KEY = 'haus:theme'
const read = (): ThemePref => { try { const v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : 'auto' } catch { return 'auto' } }
const system = () => (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
const BAR = { light: '#f2f2f4', dark: '#0a0a0c' }
function apply(pref: ThemePref) {
  const t = pref === 'auto' ? system() : pref
  document.documentElement.dataset.theme = t
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR[t])
}

/** Tema claro, escuro ou automático (segue o aparelho). A escolha fica guardada neste aparelho. */
export function useTheme() {
  const [pref, setPref] = useState<ThemePref>(read)
  useEffect(() => {
    apply(pref)
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const f = () => apply(pref)
    const sync = () => setPref(read())
    mq.addEventListener('change', f); window.addEventListener('haus:theme', sync)
    return () => { mq.removeEventListener('change', f); window.removeEventListener('haus:theme', sync) }
  }, [pref])
  const set = (p: ThemePref) => {
    try { p === 'auto' ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, p) } catch { /* sem armazenamento: vale só nesta visita */ }
    setPref(p); apply(p); window.dispatchEvent(new Event('haus:theme'))
  }
  const current: 'light' | 'dark' = pref === 'auto' ? system() : pref
  return { pref, current, set, toggle: () => set(current === 'dark' ? 'light' : 'dark') }
}

export type TextSize = 'normal' | 'grande' | 'maior'
const TEXT_KEY = 'haus:text'
const readText = (): TextSize => { try { const v = localStorage.getItem(TEXT_KEY); return v === 'grande' || v === 'maior' ? v : 'normal' } catch { return 'normal' } }
/** Tamanho do texto de todo o sistema, guardado neste aparelho. */
export function useTextSize() {
  const [size, setSize] = useState<TextSize>(readText)
  const set = (v: TextSize) => {
    try { v === 'normal' ? localStorage.removeItem(TEXT_KEY) : localStorage.setItem(TEXT_KEY, v) } catch { /* vale só nesta visita */ }
    v === 'normal' ? delete document.documentElement.dataset.text : (document.documentElement.dataset.text = v)
    setSize(v)
  }
  return { size, set }
}
