import { useEffect, useState } from 'react'
import { Copy, LogOut, Plus, Send } from 'lucide-react'
import { ROLES, api, isStandalone, useLoad, appUrl } from '../lib'
import { useSession } from '../main'
import { Badge, Btn, Field, Input, NumInput, Page, Section, Sheet, Spinner, cx, useAction, useToast } from '../ui'
import { useTextSize, useTheme } from '../theme'

const DAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']

export default function Settings() {
  const session = useSession()
  const toast = useToast()
  const admin = session.can('admin')
  const theme = useTheme()
  const text = useTextSize()
  const settings = useLoad<any>('/settings')
  const users = useLoad<any[]>(admin ? '/users' : null)
  const [s, setS] = useState<any>(null)
  const [user, setUser] = useState<any>(null)
  const [pw, setPw] = useState({ current: '', password: '' })
  const [sim, setSim] = useState({ from: '11999990000', text: 'Oi', log: [] as { me: boolean; text: string }[] })
  const act = useAction()
  useEffect(() => { if (settings.data) setS(structuredClone(settings.data)) }, [settings.data])
  if (!s) return <Spinner />
  const copy = async (text: string) => { await navigator.clipboard.writeText(text); toast('Copiado') }
  const logout = async () => { await api('/logout', { body: {} }); await session.refresh() }
  const LinkRow = ({ label, url, hint }: { label: string; url: string; hint: string }) => (
    <div className="flex items-center gap-3 p-4">
      <div className="min-w-0 flex-1"><div className="font-medium">{label}</div><div className="truncate text-xs text-ink-3">{url}</div><div className="mt-0.5 text-xs text-ink-3">{hint}</div></div>
      <Btn size="sm" onClick={() => copy(url)}><Copy size={15} /> Copiar</Btn>
    </div>
  )
  const sendSim = () => act.run(async () => {
    const r = await api('/whatsapp/simulate', { body: { from: sim.from, text: sim.text, name: 'Cliente de teste' } })
    setSim(x => ({ ...x, text: '', log: [...x.log, { me: true, text: x.text }, ...r.replies.map((t: string) => ({ me: false, text: t }))] }))
  })
  return (
    <Page narrow title="Ajustes">
      <Section title="Minha conta">
        <div className="card p-4">
          <div className="flex items-center justify-between gap-3">
            <div><div className="font-medium">{session.user!.name}</div><div className="text-sm text-ink-3">{session.user!.email} - {ROLES[session.user!.role]}</div></div>
            <Btn onClick={logout}><LogOut size={16} /> Sair</Btn>
          </div>
          <div className="form mt-4">
            <Field label="Senha atual"><Input type="password" autoComplete="current-password" value={pw.current} onChange={e => setPw({ ...pw, current: e.target.value })} /></Field>
            <Field label="Nova senha"><Input type="password" autoComplete="new-password" value={pw.password} onChange={e => setPw({ ...pw, password: e.target.value })} /></Field>
            <div className="flex justify-end p-3"><Btn disabled={!pw.current || pw.password.length < 6} busy={act.busy} onClick={() => act.run(async () => { await api('/me/password', { method: 'PUT', body: pw }); setPw({ current: '', password: '' }) }, 'Senha alterada')}>Trocar senha</Btn></div>
          </div>
        </div>
        <div className="form mt-3">
          <div className="field"><span className="field-label">Aparência</span><div className="flex gap-2 py-2">{([['auto', 'Automático'], ['light', 'Claro'], ['dark', 'Escuro']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={theme.pref === k} onClick={() => theme.set(k)} className={cx('chip min-h-9 px-3', theme.pref === k && 'chip-on')}>{l}</button>)}</div></div>
          <div className="field"><span className="field-label">Tamanho do texto</span><div className="flex gap-2 py-2">{([['normal', 'Normal'], ['grande', 'Grande'], ['maior', 'Maior']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={text.size === k} onClick={() => text.set(k)} className={cx('chip min-h-9 px-3', text.size === k && 'chip-on')}>{l}</button>)}</div></div>
        </div>
        {!isStandalone() && <p className="mt-2 text-xs text-ink-3">Dica: no celular, use "Adicionar à tela inicial" no menu do navegador para abrir a {session.business_name} como aplicativo.</p>}
      </Section>

      {admin && (
        <>
          <Section title="Equipe e permissões" action={<Btn size="sm" onClick={() => setUser({ name: '', email: '', password: '', role: 'usuario', active: 1 })}><Plus size={16} /> Novo usuário</Btn>}>
            <div className="card divide-y divide-line">
              {(users.data || []).map(u => (
                <button key={u.id} className="flex w-full cursor-pointer items-center gap-3 p-4 text-left active:bg-sunken" onClick={() => setUser({ ...u, password: '' })}>
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{u.name}</span><span className="block truncate text-sm text-ink-3">{u.email}</span></span>
                  {!u.active && <Badge cls="bg-danger-soft text-danger">Inativo</Badge>}
                  <Badge>{ROLES[u.role]}</Badge>
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-ink-3">Usuário: check-in, ordens, agenda e clientes. Gerente: também precos, descontos, estoque, compras, financeiro e painel. Administrador: tudo, mais equipe e ajustes.</p>
          </Section>

          <Section title="Loja">
            <div className="form">
              <div className="contents">
                <Field label="Nome"><Input value={s.business_name} onChange={e => setS({ ...s, business_name: e.target.value })} /></Field>
                <Field label="WhatsApp da loja" hint="Com DDD. Usado nos links e no QR Code."><Input type="tel" value={s.business_phone} onChange={e => setS({ ...s, business_phone: e.target.value })} /></Field>
              </div>
            </div>
          </Section>

          <Section title="Agenda e atendimento">
            <div className="card divide-y divide-line">
              {DAYS.map((name, i) => {
                const h = s.hours[i]
                return (
                  <div key={i} className="flex items-center gap-3 px-4 py-2.5">
                    <label className="flex flex-1 cursor-pointer items-center gap-3"><input type="checkbox" className="h-5 w-5 accent-accent" checked={Boolean(h)} onChange={e => setS({ ...s, hours: { ...s.hours, [i]: e.target.checked ? ['08:00', '18:00'] : null } })} /> <span className={h ? 'font-medium' : 'text-ink-3'}>{name}</span></label>
                    {h ? <>
                      <input type="time" aria-label={`${name} abre`} className="input min-h-10 w-28 px-2" value={h[0]} onChange={e => setS({ ...s, hours: { ...s.hours, [i]: [e.target.value, h[1]] } })} />
                      <input type="time" aria-label={`${name} fecha`} className="input min-h-10 w-28 px-2" value={h[1]} onChange={e => setS({ ...s, hours: { ...s.hours, [i]: [h[0], e.target.value] } })} />
                    </> : <span className="text-sm text-ink-3">Fechado</span>}
                  </div>
                )
              })}
              <div className="form form-flat">
                <Field label="Veículos ao mesmo tempo" hint="Vagas ou equipes de trabalho."><NumInput value={s.capacity} onChange={n => setS({ ...s, capacity: Math.max(1, Math.round(n ?? 1)) })} /></Field>
                <Field label="Intervalo da agenda"><select className="input" value={s.slot_min} onChange={e => setS({ ...s, slot_min: Number(e.target.value) })}><option value={15}>15 min</option><option value={30}>30 min</option><option value={60}>1 hora</option></select></Field>
                <Field label="Agendar até"><NumInput suffix="dias" value={s.booking_days_ahead} onChange={n => setS({ ...s, booking_days_ahead: Math.max(1, Math.round(n ?? 14)) })} /></Field>
              </div>
            </div>
          </Section>

          <Section title="Portes de veículo">
            <div className="card divide-y divide-line">
              {(['P', 'M', 'G'] as const).map(k => (
                <div key={k} className="grid grid-cols-[2rem_1fr_7rem] items-center gap-3 px-4 py-2.5">
                  <span className="font-semibold">{k}</span>
                  <Input aria-label={`Nome do porte ${k}`} value={s.size_labels[k]} onChange={e => setS({ ...s, size_labels: { ...s.size_labels, [k]: e.target.value } })} />
                  <NumInput aria-label={`Fator do porte ${k}`} suffix="x" value={s.size_factor[k]} onChange={n => setS({ ...s, size_factor: { ...s.size_factor, [k]: n || 1 } })} />
                </div>
              ))}
            </div>
            <p className="mt-2 text-xs text-ink-3">O fator multiplica o tempo previsto e o consumo de produtos. Os preços por porte ficam em cada serviço.</p>
          </Section>

          <Section title="Descontos">
            <div className="form"><Field label="Desconto máximo do perfil Usuário" hint="Zero: só gerente e administrador dão desconto. Acréscimo é sempre de gerente para cima."><NumInput suffix="%" value={s.max_discount_pct_usuario} onChange={n => setS({ ...s, max_discount_pct_usuario: Math.min(100, Math.max(0, n ?? 0)) })} /></Field></div>
          </Section>

          <div className="sticky bottom-20 z-10 mb-7 lg:bottom-4"><Btn kind="primary" size="lg" className="w-full shadow-lg" busy={act.busy} onClick={() => act.run(async () => { await api('/settings', { method: 'PUT', body: s }); await settings.reload(); await session.refresh() }, 'Ajustes salvos')}>Salvar ajustes</Btn></div>

          <Section title="Links e integrações">
            <div className="card divide-y divide-line">
              <LinkRow label="Agendamento online" url={appUrl(`/agendar`)} hint="Envie ao cliente ou coloque na bio e nas respostas rápidas do WhatsApp." />
              <LinkRow label="Autocadastro do cliente" url={appUrl(`/cadastro`)} hint="E o endereço do QR Code do check-in. Pode ser impresso para o balcão ou para um totem." />
              <LinkRow label="Agenda no Google Agenda, Apple ou Outlook" url={appUrl(`/calendar.ics?key=${s.calendar_key}`)} hint='Em "Adicionar agenda por URL". A agenda do celular passa a mostrar os agendamentos.' />
              <LinkRow label="Webhook do WhatsApp Business" url={appUrl(`/webhooks/whatsapp`)} hint={session.features.whatsapp ? 'Conectado: mensagens recebidas viram contatos e o assistente agenda sozinho.' : 'Ainda não conectado. Veja o passo a passo no README (WHATSAPP_TOKEN e WHATSAPP_PHONE_NUMBER_ID).'} />
              <label className="flex cursor-pointer items-center gap-3 p-4"><input type="checkbox" className="h-5 w-5 accent-accent" checked={Boolean(s.whatsapp_bot)} onChange={async e => { const v = e.target.checked; setS({ ...s, whatsapp_bot: v }); await api('/settings', { method: 'PUT', body: { whatsapp_bot: v } }); toast(v ? 'Assistente ligado' : 'Assistente desligado') }} /><span><span className="block font-medium">Assistente de agendamento no WhatsApp</span><span className="block text-xs text-ink-3">Responde sozinho com servicos, dias e horários livres. O cliente pode pedir para falar com a equipe a qualquer momento.</span></span></label>
              <div className="flex items-center gap-3 p-4"><div className="flex-1"><div className="font-medium">Inteligência artificial</div><div className="text-xs text-ink-3">Descrição de avarias, leitura de notas, sugestão de consumo e busca de preços.</div></div><Badge status={session.features.ai ? 'pronto' : 'aguardando'}>{session.features.ai ? 'Ativa' : 'Sem chave'}</Badge></div>
            </div>
          </Section>

          <Section title="Testar o assistente do WhatsApp">
            <div className="card p-4">
              <p className="mb-3 text-sm text-ink-3">Simule a conversa de um cliente. Os agendamentos feitos aqui são reais e aparecem na agenda.</p>
              {sim.log.length > 0 && <div className="mb-3 max-h-72 space-y-2 overflow-y-auto rounded-xl bg-bg p-3">{sim.log.map((m, i) => <div key={i} className={m.me ? 'ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-accent px-3 py-2 text-sm text-on-accent' : 'w-fit max-w-[85%] rounded-2xl rounded-bl-md bg-surface px-3 py-2 text-sm whitespace-pre-wrap'}>{m.text}</div>)}</div>}
              <form className="flex gap-2" onSubmit={e => { e.preventDefault(); if (sim.text.trim()) sendSim() }}>
                <Input className="max-w-36" aria-label="Telefone de teste" value={sim.from} onChange={e => setSim({ ...sim, from: e.target.value })} />
                <Input aria-label="Mensagem" placeholder="Mensagem" value={sim.text} onChange={e => setSim({ ...sim, text: e.target.value })} />
                <Btn kind="primary" type="submit" busy={act.busy} aria-label="Enviar"><Send size={16} /></Btn>
              </form>
            </div>
          </Section>
        </>
      )}

      <Sheet open={Boolean(user)} onClose={() => setUser(null)} title={user?.id ? 'Editar usuário' : 'Novo usuário'}
        footer={<Btn kind="primary" className="flex-1" busy={act.busy} disabled={!user?.name.trim() || !user?.email.trim() || (!user?.id && user?.password.length < 6)} onClick={() => act.run(async () => { await api(user.id ? `/users/${user.id}` : '/users', { method: user.id ? 'PUT' : 'POST', body: user }); setUser(null); users.reload() }, 'Usuário salvo')}>Salvar</Btn>}>
        {user && (
          <div className="form">
            <Field label="Nome"><Input value={user.name} onChange={e => setUser({ ...user, name: e.target.value })} /></Field>
            <Field label="E-mail"><Input type="email" value={user.email} onChange={e => setUser({ ...user, email: e.target.value })} /></Field>
            <Field label={user.id ? 'Nova senha' : 'Senha'} hint={user.id ? 'Deixe vazio para manter. Pelo menos 6 caracteres.' : 'Pelo menos 6 caracteres.'}><Input type="text" autoComplete="off" value={user.password} onChange={e => setUser({ ...user, password: e.target.value })} /></Field>
            <Field label="Perfil"><select className="input" value={user.role} onChange={e => setUser({ ...user, role: e.target.value })}><option value="usuario">Usuário</option><option value="gerente">Gerente</option><option value="admin">Administrador</option></select></Field>
            {user.id && <label className="flex min-h-13 cursor-pointer items-center gap-3 px-4"><input type="checkbox" className="h-5 w-5 accent-accent" checked={Boolean(user.active)} onChange={e => setUser({ ...user, active: e.target.checked ? 1 : 0 })} /> Acesso ativo</label>}
          </div>
        )}
      </Sheet>
    </Page>
  )
}
