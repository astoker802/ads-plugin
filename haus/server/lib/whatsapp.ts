import crypto from 'node:crypto'
import { q, getSettings } from '../db.ts'
import { createAppointment, durationFor, freeDays, slotsFor, type Size } from './agenda.ts'
import { brDate, brl, normPhone, WEEKDAYS } from './util.ts'

export const waEnabled = () => Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID)

export async function sendText(to: string, body: string): Promise<boolean> {
  if (!waEnabled()) return false
  try {
    const res = await fetch(`https://graph.facebook.com/v21.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body } }),
    })
    if (!res.ok) console.error('[whatsapp] envio falhou', res.status, await res.text())
    return res.ok
  } catch (e) {
    console.error('[whatsapp] envio falhou', e)
    return false
  }
}

export function verifySignature(rawBody: string, header?: string): boolean {
  const secret = process.env.WHATSAPP_APP_SECRET
  if (!secret) return true
  if (!header) return false
  const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(rawBody).digest('hex')
  return expected.length === header.length && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(header))
}

type State = { step?: 'menu' | 'servico' | 'porte' | 'dia' | 'hora' | 'humano'; services?: number[]; size?: Size; days?: string[]; date?: string; slots?: string[]; at?: number }

const dayLabel = (date: string) => `${WEEKDAYS[new Date(date + 'T12:00').getDay()]}, ${brDate(date).slice(0, 5)}`
const MENU = (name: string) => `Olá! Aqui é a ${name}. Como posso ajudar?\n\n1 - Agendar um serviço\n2 - Ver dias e horários livres\n3 - Falar com a equipe\n\nResponda com o número.`

/** Registra o contato e devolve as respostas do assistente de agendamento (vazio = sem resposta automática). */
export function handleMessage(waId: string, profileName: string | null, text: string): string[] {
  const phone = normPhone(waId)!
  const s = getSettings()
  const existing = q.get<{ state: string; client_id: number | null; name: string | null }>('SELECT state, client_id, name FROM wa_contacts WHERE wa_id = ?', phone)
  const client = q.get<{ id: number }>('SELECT id FROM clients WHERE phone = ? OR wa_id = ?', phone, phone)
  const name = profileName || existing?.name || null
  q.run(
    `INSERT INTO wa_contacts (wa_id, name, last_message, last_at, client_id) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(wa_id) DO UPDATE SET name = COALESCE(excluded.name, name), last_message = excluded.last_message, last_at = excluded.last_at, client_id = COALESCE(excluded.client_id, client_id)`,
    phone, name, text.slice(0, 500), new Date().toISOString(), client?.id ?? existing?.client_id ?? null)
  if (!s.whatsapp_bot) return []

  let st: State = existing ? JSON.parse(existing.state || '{}') : {}
  if (st.at && Date.now() - st.at > 6 * 3600e3) st = {}
  const save = (next: State) => q.run('UPDATE wa_contacts SET state = ? WHERE wa_id = ?', JSON.stringify({ ...next, at: Date.now() }), phone)
  const msg = text.trim().toLowerCase()
  const num = /^\d+$/.test(msg) ? Number(msg) : NaN

  if (st.step === 'humano' && !/^(menu|agendar)$/.test(msg)) return []
  if (!st.step || /^(menu|oi+|ol[aá]|bom dia|boa tarde|boa noite|inicio|início|cancelar|voltar)$/.test(msg)) {
    save({ step: 'menu' })
    return [MENU(s.business_name)]
  }

  const services = q.all<{ id: number; name: string; price_p: number; price_on_request: number; duration_min: number }>('SELECT id, name, price_p, price_on_request, duration_min FROM services WHERE active = 1 ORDER BY category, name')
  const askDay = (next: State) => {
    const days = freeDays(durationFor(next.services ?? [], next.size ?? 'P'), 7)
    if (!days.length) { save({ step: 'menu' }); return ['No momento não ha horários livres nos próximos dias. Responda 3 para falar com a equipe.'] }
    save({ ...next, step: 'dia', days: days.map(d => d.date) })
    return [`Estes são os próximos dias com horário livre:\n\n${days.map((d, i) => `${i + 1} - ${dayLabel(d.date)} (${d.slots} horários)`).join('\n')}\n\nResponda com o número do dia.`]
  }

  switch (st.step) {
    case 'menu': {
      if (num === 1 || /agend/.test(msg)) {
        save({ step: 'servico' })
        return [`Qual serviço você quer?\n\n${services.map((sv, i) => `${i + 1} - ${sv.name}${sv.price_on_request ? '' : ` (a partir de ${brl(sv.price_p)})`}`).join('\n')}\n0 - Ainda não sei, quero só reservar um horario\n\nResponda com o número. Para mais de um, separe por vírgula.`]
      }
      if (num === 2 || /livre|hor[aá]rio/.test(msg)) return askDay({ services: [], size: 'P' })
      if (num === 3 || /atend|equipe|humano|pessoa/.test(msg)) {
        save({ step: 'humano' })
        return ['Certo! Alguém da equipe responde você por aqui em breve. Para voltar ao agendamento automatico, envie "menu".']
      }
      return [MENU(s.business_name)]
    }
    case 'servico': {
      const picks = msg.split(/[,;e\s]+/).filter(Boolean).map(Number)
      if (!picks.length || picks.some(n => isNaN(n) || n < 0 || n > services.length)) return ['Não entendi. Responda com o número do serviço (ou 0 se ainda não sabe).']
      const ids = picks.filter(n => n > 0).map(n => services[n - 1].id)
      save({ step: 'porte', services: ids })
      return [`Qual o porte do veículo?\n\n1 - ${s.size_labels.P}\n2 - ${s.size_labels.M}\n3 - ${s.size_labels.G}`]
    }
    case 'porte': {
      const size = (['P', 'M', 'G'] as Size[])[num - 1]
      if (!size) return ['Responda 1, 2 ou 3 para o porte do veículo.']
      return askDay({ services: st.services, size })
    }
    case 'dia': {
      const date = st.days?.[num - 1]
      if (!date) return ['Responda com o número de um dos dias da lista.']
      const slots = slotsFor(date, durationFor(st.services ?? [], st.size ?? 'P')).slice(0, 16)
      if (!slots.length) return askDay(st)
      save({ ...st, step: 'hora', date, slots })
      return [`Horários livres em ${dayLabel(date)}:\n\n${slots.map((h, i) => `${i + 1} - ${h}`).join('\n')}\n\nResponda com o número do horário.`]
    }
    case 'hora': {
      const time = st.slots?.[num - 1]
      if (!time || !st.date) return ['Responda com o número de um dos horários da lista.']
      let clientId = client?.id
      if (!clientId) {
        clientId = Number(q.run('INSERT INTO clients (name, phone, wa_id, source) VALUES (?, ?, ?, ?)', name || `Cliente ${phone.slice(-4)}`, phone, phone, 'whatsapp').lastInsertRowid)
        q.run('UPDATE wa_contacts SET client_id = ? WHERE wa_id = ?', clientId, phone)
      }
      try {
        createAppointment({ client_id: clientId, client_name: name, phone, date: st.date, time, service_ids: st.services ?? [], size: st.size, source: 'whatsapp' })
      } catch {
        return ['Esse horário acabou de ser ocupado.', ...askDay(st)]
      }
      save({ step: 'menu' })
      const names = services.filter(sv => st.services?.includes(sv.id)).map(sv => sv.name).join(', ')
      return [`Agendado! ${dayLabel(st.date)} às ${time}${names ? ` - ${names}` : ''}.\n\nSe precisar remarcar, envie "menu". Até la!`]
    }
  }
  return [MENU(s.business_name)]
}

/** Processa o corpo do webhook da Cloud API. */
export async function handleWebhook(payload: any) {
  for (const entry of payload?.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const v = change.value
      for (const m of v?.messages ?? []) {
        const profile = v.contacts?.find((c: any) => c.wa_id === m.from)?.profile?.name ?? null
        const text = m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? `[${m.type}]`
        try {
          for (const reply of handleMessage(m.from, profile, text)) await sendText(m.from, reply)
        } catch (e) { console.error('[whatsapp] erro ao tratar mensagem', e) }
      }
    }
  }
}
