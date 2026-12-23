import { useState } from 'react'
import { api } from '../lib'
import { useSession } from '../main'
import { Btn, Field, Input } from '../ui'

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
        <img src="/icon.svg" alt="" className="mb-6 h-14 w-14 rounded-2xl" />
        <h1 className="text-2xl font-semibold tracking-tight">Entrar na {s.business_name}</h1>
        <p className="mt-1 mb-6 text-sm text-ink-3">Use o e-mail e a senha que o administrador criou para você.</p>
        <div className="space-y-4">
          <Field label="E-mail"><Input type="email" autoComplete="username" autoFocus required value={email} onChange={e => setEmail(e.target.value)} /></Field>
          <Field label="Senha"><Input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} /></Field>
          {error && <div role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</div>}
          <Btn kind="primary" size="lg" className="w-full" busy={busy} type="submit">Entrar</Btn>
        </div>
      </form>
    </div>
  )
}
