import { q, getSettings } from '../db.ts'
import { addDays, fromMin, localDate, localStamp, toMin } from './util.ts'

export type Size = 'P' | 'M' | 'G'

/** Duração total em minutos, já com o fator do porte e arredondada para o tamanho do intervalo. */
export function durationFor(serviceIds: number[], size: Size = 'P'): number {
  const s = getSettings()
  const slot = s.slot_min as number
  if (!serviceIds.length) return slot * 2
  const rows = q.all<{ duration_min: number }>(`SELECT duration_min FROM services WHERE id IN (${serviceIds.map(() => '?').join(',')})`, ...serviceIds)
  const base = rows.reduce((a, r) => a + r.duration_min, 0) || slot * 2
  return Math.ceil((base * (s.size_factor[size] ?? 1)) / slot) * slot
}

type Busy = { start: number; end: number }
function busyOn(date: string, ignoreAppointmentId?: number): Busy[] {
  const appts = q.all<{ id: number; start_at: string; end_at: string }>(
    `SELECT id, start_at, end_at FROM appointments WHERE substr(start_at, 1, 10) = ? AND status NOT IN ('cancelado', 'faltou')`, date)
  const busy: Busy[] = appts.filter(a => a.id !== ignoreAppointmentId).map(a => ({ start: toMin(a.start_at.slice(11)), end: toMin(a.end_at.slice(11)) }))
  // Carros no pátio sem agendamento também ocupam vaga
  if (date === localDate(new Date())) {
    const walk = q.all<{ checkin_at: string; dur: number }>(
      `SELECT o.checkin_at, COALESCE((SELECT SUM(duration_min) FROM order_items WHERE order_id = o.id), 60) AS dur
       FROM orders o WHERE o.status IN ('aguardando', 'em_andamento') AND o.appointment_id IS NULL`)
    const now = new Date()
    const nowMin = now.getHours() * 60 + now.getMinutes()
    for (const w of walk) {
      const start = toMin(localStamp(new Date(w.checkin_at)).slice(11))
      busy.push({ start, end: Math.max(start + w.dur, nowMin + 15) })
    }
  }
  return busy
}

/** Horários de início livres (HH:mm) em uma data para uma duração. */
export function slotsFor(date: string, durationMin: number, ignoreAppointmentId?: number): string[] {
  const s = getSettings()
  const hours = s.hours[new Date(date + 'T12:00').getDay()] as [string, string] | null
  if (!hours) return []
  const slot = s.slot_min as number
  const open = toMin(hours[0]), close = toMin(hours[1])
  const busy = busyOn(date, ignoreAppointmentId)
  const now = new Date()
  const minStart = date === localDate(now) ? now.getHours() * 60 + now.getMinutes() + 30 : date < localDate(now) ? Infinity : 0
  const out: string[] = []
  for (let t = open; t + durationMin <= close; t += slot) {
    if (t < minStart) continue
    let ok = true
    for (let seg = t; seg < t + durationMin && ok; seg += slot) {
      const n = busy.filter(b => b.start < seg + slot && b.end > seg).length
      if (n >= s.capacity) ok = false
    }
    if (ok) out.push(fromMin(t))
  }
  return out
}

/** Próximos dias com horário livre. */
export function freeDays(durationMin: number, limit = 7): { date: string; slots: number }[] {
  const s = getSettings()
  const out: { date: string; slots: number }[] = []
  let date = localDate(new Date())
  for (let i = 0; i <= s.booking_days_ahead && out.length < limit; i++, date = addDays(date, 1)) {
    const n = slotsFor(date, durationMin).length
    if (n) out.push({ date, slots: n })
  }
  return out
}

/** Minutos de atendimento disponíveis no dia (aberto x vagas). */
export function capacityMinutes(date: string): number {
  const s = getSettings()
  const hours = s.hours[new Date(date + 'T12:00').getDay()] as [string, string] | null
  return hours ? (toMin(hours[1]) - toMin(hours[0])) * s.capacity : 0
}

export function createAppointment(a: { client_id?: number | null; vehicle_id?: number | null; client_name?: string | null; phone?: string | null; date: string; time: string; service_ids: number[]; size?: Size; source?: string; notes?: string | null }) {
  const size = a.size || 'P'
  const dur = durationFor(a.service_ids, size)
  if (!slotsFor(a.date, dur).includes(a.time)) throw new Error('Esse horário acabou de ser ocupado. Escolha outro.')
  const start = `${a.date}T${a.time}`
  const end = `${a.date}T${fromMin(toMin(a.time) + dur)}`
  const r = q.run(
    `INSERT INTO appointments (client_id, vehicle_id, client_name, phone, start_at, end_at, service_ids, size, source, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    a.client_id ?? null, a.vehicle_id ?? null, a.client_name ?? null, a.phone ?? null, start, end, JSON.stringify(a.service_ids), size, a.source || 'app', a.notes ?? null)
  return { id: Number(r.lastInsertRowid), start_at: start, end_at: end }
}
