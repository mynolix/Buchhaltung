import Database from 'better-sqlite3';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { migrateCurrencyAddTry } from './db/migrateCurrencyTry.js';
import { migrateDatev } from './db/migrateDatev.js';
import { migrateChecklistNotes } from './db/migrateChecklistNotes.js';
import { migrateTenancy } from './db/migrateTenancy.js';
import { migrateAccountsPerTenant } from './db/migrateAccountsPerTenant.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dataDir = path.resolve(__dirname, '..', 'data');
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

const dbPath = path.join(dataDir, 'buchhaltung.db');
export const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS accounts (
  code        TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  type        TEXT NOT NULL CHECK (type IN ('einnahme', 'ausgabe', 'bestand')),
  sort        INTEGER NOT NULL DEFAULT 0,
  active      INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS banks (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  account_code TEXT REFERENCES accounts(code),
  active      INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS tax_codes (
  code        TEXT PRIMARY KEY,
  label       TEXT NOT NULL,
  rate        REAL NOT NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('ust', 'vorsteuer', 'frei')),
  active      INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS expenses (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  datum           TEXT NOT NULL,
  buchungstext    TEXT NOT NULL,
  bank_id         INTEGER NOT NULL REFERENCES banks(id),
  account_code    TEXT NOT NULL REFERENCES accounts(code),
  tax_code        TEXT NOT NULL REFERENCES tax_codes(code),
  currency        TEXT NOT NULL CHECK (currency IN ('EUR', 'USD', 'TRY')) DEFAULT 'EUR',
  betrag_original REAL NOT NULL,
  exchange_rate   REAL NOT NULL DEFAULT 1,
  betrag_brutto_eur REAL NOT NULL,
  betrag_netto_eur  REAL NOT NULL,
  vorsteuer_eur     REAL NOT NULL,
  beleg_nr        TEXT,
  notiz           TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_expenses_datum ON expenses(datum);

CREATE TABLE IF NOT EXISTS invoices (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  rechnungsnummer TEXT NOT NULL UNIQUE,
  kunde           TEXT NOT NULL,
  rechnungsdatum  TEXT NOT NULL,
  leistungsdatum  TEXT,
  account_code    TEXT NOT NULL REFERENCES accounts(code),
  tax_code        TEXT NOT NULL REFERENCES tax_codes(code),
  currency        TEXT NOT NULL CHECK (currency IN ('EUR', 'USD', 'TRY')) DEFAULT 'EUR',
  betrag_original REAL NOT NULL,
  exchange_rate   REAL NOT NULL DEFAULT 1,
  betrag_brutto_eur REAL NOT NULL,
  betrag_netto_eur  REAL NOT NULL,
  ust_eur           REAL NOT NULL,
  notiz           TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_invoices_datum ON invoices(rechnungsdatum);

CREATE TABLE IF NOT EXISTS payments (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_id      INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  datum           TEXT NOT NULL,
  bank_id         INTEGER NOT NULL REFERENCES banks(id),
  currency        TEXT NOT NULL CHECK (currency IN ('EUR', 'USD', 'TRY')) DEFAULT 'EUR',
  betrag_original REAL NOT NULL,
  exchange_rate   REAL NOT NULL DEFAULT 1,
  betrag_eur      REAL NOT NULL,
  notiz           TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_payments_datum ON payments(datum);
CREATE INDEX IF NOT EXISTS idx_payments_invoice ON payments(invoice_id);

CREATE TABLE IF NOT EXISTS exchange_rates (
  date_iso        TEXT NOT NULL,
  from_currency   TEXT NOT NULL,
  to_currency     TEXT NOT NULL,
  rate            REAL NOT NULL,
  fetched_at      TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (date_iso, from_currency, to_currency)
);

CREATE TABLE IF NOT EXISTS settings (
  key             TEXT PRIMARY KEY,
  value           TEXT NOT NULL
);

/** Zahlungseingänge ohne Rechnung (Gutschriften, Erstattungen, sonstige Zuflüsse) */
CREATE TABLE IF NOT EXISTS direct_incomes (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  datum           TEXT NOT NULL,
  bezeichnung     TEXT NOT NULL,
  referenz        TEXT,
  bank_id         INTEGER NOT NULL REFERENCES banks(id),
  account_code    TEXT NOT NULL REFERENCES accounts(code),
  tax_code        TEXT NOT NULL REFERENCES tax_codes(code),
  currency        TEXT NOT NULL CHECK (currency IN ('EUR', 'USD', 'TRY')) DEFAULT 'EUR',
  betrag_original REAL NOT NULL,
  exchange_rate   REAL NOT NULL DEFAULT 1,
  betrag_brutto_eur REAL NOT NULL,
  betrag_netto_eur  REAL NOT NULL,
  ust_eur           REAL NOT NULL,
  notiz           TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_direct_incomes_datum ON direct_incomes(datum);
`);

/** Ältere Installationen: früher UNIQUE auf banks.name. Entfernt für mehrere Banken gleichen Namens und saubere Reaktivierung. */
function migrateBanksDropNameUnique() {
  const row = db.prepare(`SELECT sql FROM sqlite_master WHERE type='table' AND name='banks'`).get();
  if (!row?.sql) return;
  if (!/\bname\b\s+TEXT\s+NOT\s+NULL\s+UNIQUE\b/i.test(row.sql)) return;

  db.pragma('foreign_keys = OFF');
  db.exec('BEGIN');
  try {
    db.exec(`
      CREATE TABLE banks__new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        account_code TEXT REFERENCES accounts(code),
        active INTEGER NOT NULL DEFAULT 1
      );
      INSERT INTO banks__new (id, name, account_code, active) SELECT id, name, account_code, active FROM banks;
      DROP TABLE banks;
      ALTER TABLE banks__new RENAME TO banks;
    `);
    db.exec('COMMIT');
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch (_) { /* noop */ }
    throw e;
  } finally {
    db.pragma('foreign_keys = ON');
  }
}

migrateBanksDropNameUnique();
migrateCurrencyAddTry(db);
migrateDatev(db);
migrateChecklistNotes(db);

/** ID des Default-Mandanten (für Migration bestehender Daten + Erst-Setup). */
export const DEFAULT_TENANT_ID = migrateTenancy(db);

// Kontenrahmen mandantenbezogen machen (nach Tenancy-Grundmigration).
migrateAccountsPerTenant(db);

export default db;
