// Monta o mesmo servidor da versão real dentro do navegador, com dados de exemplo gerados na hora.
import './globals.ts'
import { Hono } from 'hono'
import '../server/seed.ts'
import { setSetting } from '../server/db.ts'
import { api } from '../server/api.ts'
import { pub } from '../server/public.ts'
import { HttpError } from '../server/lib/util.ts'

setSetting('business_name', 'HAUS DETAIL')
setSetting('business_phone', '5541991088448')
setSetting('calendar_key', 'demo')

const app = new Hono()
app.onError((err, c) => {
  if (err instanceof HttpError) return c.json({ error: err.message }, err.status as 400)
  console.error(err)
  return c.json({ error: 'Algo deu errado. Tente de novo.' }, 500)
})
app.route('/api/public', pub)
app.route('/api', api)

export const request = (path: string, init: RequestInit) => app.request('http://demo/api' + path, init)
