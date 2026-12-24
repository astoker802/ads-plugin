import { useState } from 'react'
import { api } from '../lib'
import { useSession } from '../main'
import { DEMO } from '../lib'
import { ThemeToggle } from '../Layout'
import { Btn, Field, Input, Logo } from '../ui'

export default function Login() {
  const s = useSession()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setError('')
    try { await api('/login', { body: { email, password } }); await s.refresh() }
    catch (err: any) { setError(err.message) }
    finally { setBusy(false) }
  }
  return (
    <div className="grid min-h-full place-items-center p-6">
      <form onSubmit={submit} className="w-full max-w-sm">
        <div className="mb-8 flex items-center justify-between text-3xl"><Logo /><ThemeToggle /></div>
        <h1 className="display text-2xl">Entrar</h1>
        <p className="mt-1.5 mb-6 text-sm text-ink-3">{DEMO ? 'Demonstração: use admin@haus.local, gerente@haus.local ou joao@haus.local, com qualquer senha.' : 'Use o e-mail e a senha que o administrador criou para você.'}</p>
        <div className="space-y-4">
          <div className="form">
          <Field label="E-mail"><Input type="email" autoComplete="username" autoFocus required value={email} onChange={e => setEmail(e.target.value)} /></Field>
          <Field label="Senha"><Input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} /></Field>
          </div>
          {error && <div role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</div>}
          <Btn kind="primary" size="lg" className="w-full" busy={busy} type="submit">Entrar</Btn>
        </div>
      </form>
    </div>
  )
}
