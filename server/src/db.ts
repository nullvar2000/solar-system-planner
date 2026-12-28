import Database from 'better-sqlite3'
import { mkdirSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const dbPath = process.env.SOLAR_DB_PATH
  ? resolve(process.env.SOLAR_DB_PATH)
  : resolve(__dirname, '../data/solar.db')

// Deployments point SOLAR_DB_PATH at a volume (e.g. /data/solar.db); the mount
// may exist while the dir does not, so create it before opening.
mkdirSync(dirname(dbPath), { recursive: true })

export const db = new Database(dbPath)

db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')

export function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS panels (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      manufacturer TEXT NOT NULL,
      model TEXT NOT NULL,
      vmp REAL NOT NULL,
      imp REAL NOT NULL,
      voc REAL NOT NULL,
      isc REAL NOT NULL,
      pmax REAL NOT NULL,
      temp_coeff_v REAL NOT NULL DEFAULT -0.003,
      temp_coeff_i REAL NOT NULL DEFAULT 0.003,
      width REAL NOT NULL,
      height REAL NOT NULL,
      price REAL NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS inverters (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      manufacturer TEXT NOT NULL,
      model TEXT NOT NULL,
      mppt_min_v REAL NOT NULL,
      mppt_max_v REAL NOT NULL,
      max_input_a REAL NOT NULL,
      max_power_w REAL NOT NULL,
      max_pv_inputs INTEGER NOT NULL DEFAULT 1,
      battery_voltage REAL NOT NULL DEFAULT 0,
      price REAL NOT NULL DEFAULT 0,
      mppt_inputs TEXT
    );

    CREATE TABLE IF NOT EXISTS charge_controllers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      manufacturer TEXT NOT NULL,
      model TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'mppt',
      max_pv_v REAL NOT NULL,
      max_charge_a REAL NOT NULL,
      battery_v REAL NOT NULL DEFAULT 0,
      price REAL NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS batteries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      manufacturer TEXT NOT NULL,
      model TEXT NOT NULL,
      chemistry TEXT NOT NULL,
      nominal_v REAL NOT NULL,
      capacity_ah REAL NOT NULL,
      price REAL NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS dc_converters (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      manufacturer TEXT NOT NULL,
      model TEXT NOT NULL,
      min_input_v REAL NOT NULL,
      max_input_v REAL NOT NULL,
      max_input_a REAL NOT NULL,
      output_min_v REAL NOT NULL,
      output_max_v REAL NOT NULL,
      max_output_a REAL NOT NULL,
      max_power_w REAL NOT NULL,
      efficiency REAL NOT NULL DEFAULT 0.95,
      price REAL NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      config_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `)

  // Additive columns for databases created before the field existed. SQLite has
  // no ADD COLUMN IF NOT EXISTS, so attempt and tolerate the duplicate error —
  // this is the whole "migration" story (AGENTS.md: no migration system).
  addColumn('inverters', 'mppt_inputs TEXT')
}

function addColumn(table: string, ddl: string) {
  try {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`)
  } catch (err) {
    if (!String(err).includes('duplicate column')) throw err
  }
}
