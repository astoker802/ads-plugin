// Abre o banco SQLite em disco. A versão de demonstração troca este arquivo por demo/driver.ts.
import Database from 'better-sqlite3'
import fs from 'node:fs'
import path from 'node:path'

export const DATA_DIR = path.resolve(process.env.DATA_DIR || './data')
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads')
fs.mkdirSync(UPLOAD_DIR, { recursive: true })

export const db = new Database(process.env.DB_FILE || path.join(DATA_DIR, 'haus.db'))
db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')
