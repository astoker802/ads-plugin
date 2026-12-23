import Database from 'better-sqlite3'
import fs from 'node:fs'
import path from 'node:path'

export const DATA_DIR = path.resolve(process.env.DATA_DIR || './data')
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads')
fs.mkdirSync(UPLOAD_DIR, { recursive: true })

export const db = new Database(process.env.DB_FILE || path.join(DATA_DIR, 'haus.db'))
db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'usuario',
  active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS clients (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, phone TEXT, wa_id TEXT, notes TEXT,
  source TEXT NOT NULL DEFAULT 'app', created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_clients_phone ON clients(phone);
CREATE TABLE IF NOT EXISTS vehicles (
  id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  plate TEXT, model TEXT, color TEXT, size TEXT NOT NULL DEFAULT 'P'
);
CREATE INDEX IF NOT EXISTS idx_vehicles_plate ON vehicles(plate);
CREATE TABLE IF NOT EXISTS services (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, description TEXT, category TEXT,
  duration_min INTEGER NOT NULL DEFAULT 60,
  price_p REAL NOT NULL DEFAULT 0, price_m REAL, price_g REAL,
  price_on_request INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, brand TEXT, unit TEXT NOT NULL DEFAULT 'ml',
  stock_qty REAL NOT NULL DEFAULT 0, avg_cost REAL NOT NULL DEFAULT 0, min_stock REAL NOT NULL DEFAULT 0,
  search_term TEXT, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS service_products (
  service_id INTEGER NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  qty REAL NOT NULL, PRIMARY KEY (service_id, product_id)
);
CREATE TABLE IF NOT EXISTS purchases (
  id INTEGER PRIMARY KEY, supplier TEXT, date TEXT NOT NULL, total REAL NOT NULL DEFAULT 0,
  invoice_number TEXT, file_path TEXT, source TEXT NOT NULL DEFAULT 'manual',
  created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS purchase_items (
  id INTEGER PRIMARY KEY, purchase_id INTEGER NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
  product_id INTEGER REFERENCES products(id), description TEXT, qty REAL NOT NULL DEFAULT 0,
  unit_cost REAL NOT NULL DEFAULT 0, total REAL NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS stock_moves (
  id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  type TEXT NOT NULL, qty REAL NOT NULL, unit_cost REAL NOT NULL DEFAULT 0,
  ref_type TEXT, ref_id INTEGER, note TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_moves_product ON stock_moves(product_id, created_at);
CREATE TABLE IF NOT EXISTS expenses (
  id INTEGER PRIMARY KEY, date TEXT NOT NULL, category TEXT NOT NULL, description TEXT,
  amount REAL NOT NULL, created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS appointments (
  id INTEGER PRIMARY KEY, client_id INTEGER REFERENCES clients(id) ON DELETE SET NULL,
  vehicle_id INTEGER REFERENCES vehicles(id) ON DELETE SET NULL,
  client_name TEXT, phone TEXT, start_at TEXT NOT NULL, end_at TEXT NOT NULL,
  service_ids TEXT NOT NULL DEFAULT '[]', size TEXT NOT NULL DEFAULT 'P',
  status TEXT NOT NULL DEFAULT 'agendado', source TEXT NOT NULL DEFAULT 'app',
  notes TEXT, order_id INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_appt_start ON appointments(start_at);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY, token TEXT NOT NULL UNIQUE,
  client_id INTEGER NOT NULL REFERENCES clients(id), vehicle_id INTEGER REFERENCES vehicles(id),
  size TEXT NOT NULL DEFAULT 'P', status TEXT NOT NULL DEFAULT 'aguardando',
  checkin_at TEXT NOT NULL, started_at TEXT, finished_at TEXT, checkout_at TEXT,
  checkin_by INTEGER REFERENCES users(id), checkout_by INTEGER REFERENCES users(id),
  assigned_to INTEGER REFERENCES users(id), notes TEXT,
  discount REAL NOT NULL DEFAULT 0, surcharge REAL NOT NULL DEFAULT 0, adjust_reason TEXT,
  subtotal REAL NOT NULL DEFAULT 0, total REAL NOT NULL DEFAULT 0, cost_products REAL NOT NULL DEFAULT 0,
  payment_method TEXT, appointment_id INTEGER
);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  service_id INTEGER REFERENCES services(id), name TEXT NOT NULL, price REAL NOT NULL DEFAULT 0,
  duration_min INTEGER NOT NULL DEFAULT 0, started_at TEXT, finished_at TEXT,
  done_by INTEGER REFERENCES users(id), cost REAL NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS order_photos (
  id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  kind TEXT NOT NULL, file TEXT NOT NULL, description TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS wa_contacts (
  wa_id TEXT PRIMARY KEY, name TEXT, last_message TEXT, last_at TEXT,
  client_id INTEGER REFERENCES clients(id) ON DELETE SET NULL, state TEXT NOT NULL DEFAULT '{}'
);
`)

export const DEFAULT_SETTINGS: Record<string, unknown> = {
  business_name: 'Haus',
  business_phone: '',
  // 0 = domingo. null = fechado
  hours: { 0: null, 1: ['08:00', '18:00'], 2: ['08:00', '18:00'], 3: ['08:00', '18:00'], 4: ['08:00', '18:00'], 5: ['08:00', '18:00'], 6: ['08:00', '14:00'] },
  slot_min: 30,
  capacity: 2,
  booking_days_ahead: 21,
  size_labels: { P: 'Hatch / Sedan', M: 'SUV / Caminhonete média', G: 'Pickup grande / Van' },
  size_factor: { P: 1, M: 1.2, G: 1.4 },
  max_discount_pct_usuario: 0,
  whatsapp_bot: true,
  calendar_key: '',
}

export function getSettings(): Record<string, any> {
  const rows = db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[]
  const out: Record<string, any> = structuredClone(DEFAULT_SETTINGS)
  for (const r of rows) out[r.key] = JSON.parse(r.value)
  return out
}
export function setSetting(key: string, value: unknown) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value))
}

export const q = {
  all: <T = any>(sql: string, ...p: unknown[]) => db.prepare(sql).all(...p) as T[],
  get: <T = any>(sql: string, ...p: unknown[]) => db.prepare(sql).get(...p) as T | undefined,
  run: (sql: string, ...p: unknown[]) => db.prepare(sql).run(...p),
}
export const tx = <T>(fn: () => T): T => db.transaction(fn)()
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
export const nowIso = () => new Date().toISOString()
