// Banco SQLite em memória (sql.js) com a mesma interface usada de better-sqlite3.
import './globals.ts'
import initSqlJs from 'sql.js/dist/sql-asm.js'

const SQL = await initSqlJs()
const raw = new SQL.Database()
export const DATA_DIR = '/demo'
export const UPLOAD_DIR = '/demo/uploads'

const clean = (p: unknown[]) => p.map(v => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v)) as any[]
function rows(sql: string, p: unknown[]) {
  const st = raw.prepare(sql)
  try {
    st.bind(clean(p))
    const out: any[] = []
    while (st.step()) out.push(st.getAsObject())
    return out
  } finally { st.free() }
}
let depth = 0
export const db = {
  exec: (sql: string) => { raw.exec(sql) },
  pragma: (_: string) => undefined,
  prepare: (sql: string) => ({
    all: (...p: unknown[]) => rows(sql, p),
    get: (...p: unknown[]) => rows(sql, p)[0],
    run: (...p: unknown[]) => {
      raw.run(sql, clean(p))
      return { changes: raw.getRowsModified(), lastInsertRowid: Number(raw.exec('SELECT last_insert_rowid()')[0].values[0][0]) }
    },
  }),
  transaction: <T>(fn: () => T) => () => {
    const name = `sp${depth++}`
    raw.exec(`SAVEPOINT ${name}`)
    try { const r = fn(); raw.exec(`RELEASE ${name}`); return r }
    catch (e) { raw.exec(`ROLLBACK TO ${name}; RELEASE ${name}`); throw e }
    finally { depth-- }
  },
}
