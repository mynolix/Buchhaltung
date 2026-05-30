import { SUPPORTED_CURRENCIES } from '../constants/currencies.js';

const CHECK_IN = SUPPORTED_CURRENCIES.map((c) => `'${c}'`).join(', ');

const TABLES = [
  {
    name: 'expenses',
    create: `
      CREATE TABLE expenses__new (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        datum           TEXT NOT NULL,
        buchungstext    TEXT NOT NULL,
        bank_id         INTEGER NOT NULL REFERENCES banks(id),
        account_code    TEXT NOT NULL REFERENCES accounts(code),
        tax_code        TEXT NOT NULL REFERENCES tax_codes(code),
        currency        TEXT NOT NULL CHECK (currency IN (${CHECK_IN})) DEFAULT 'EUR',
        betrag_original REAL NOT NULL,
        exchange_rate   REAL NOT NULL DEFAULT 1,
        betrag_brutto_eur REAL NOT NULL,
        betrag_netto_eur  REAL NOT NULL,
        vorsteuer_eur     REAL NOT NULL,
        beleg_nr        TEXT,
        notiz           TEXT,
        created_at      TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `,
    indexes: ['CREATE INDEX IF NOT EXISTS idx_expenses_datum ON expenses(datum);']
  },
  {
    name: 'invoices',
    create: `
      CREATE TABLE invoices__new (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        rechnungsnummer TEXT NOT NULL UNIQUE,
        kunde           TEXT NOT NULL,
        rechnungsdatum  TEXT NOT NULL,
        leistungsdatum  TEXT,
        account_code    TEXT NOT NULL REFERENCES accounts(code),
        tax_code        TEXT NOT NULL REFERENCES tax_codes(code),
        currency        TEXT NOT NULL CHECK (currency IN (${CHECK_IN})) DEFAULT 'EUR',
        betrag_original REAL NOT NULL,
        exchange_rate   REAL NOT NULL DEFAULT 1,
        betrag_brutto_eur REAL NOT NULL,
        betrag_netto_eur  REAL NOT NULL,
        ust_eur           REAL NOT NULL,
        notiz           TEXT,
        created_at      TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `,
    indexes: ['CREATE INDEX IF NOT EXISTS idx_invoices_datum ON invoices(rechnungsdatum);']
  },
  {
    name: 'payments',
    create: `
      CREATE TABLE payments__new (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        invoice_id      INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
        datum           TEXT NOT NULL,
        bank_id         INTEGER NOT NULL REFERENCES banks(id),
        currency        TEXT NOT NULL CHECK (currency IN (${CHECK_IN})) DEFAULT 'EUR',
        betrag_original REAL NOT NULL,
        exchange_rate   REAL NOT NULL DEFAULT 1,
        betrag_eur      REAL NOT NULL,
        notiz           TEXT,
        created_at      TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `,
    indexes: [
      'CREATE INDEX IF NOT EXISTS idx_payments_datum ON payments(datum);',
      'CREATE INDEX IF NOT EXISTS idx_payments_invoice ON payments(invoice_id);'
    ]
  },
  {
    name: 'direct_incomes',
    create: `
      CREATE TABLE direct_incomes__new (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        datum           TEXT NOT NULL,
        bezeichnung     TEXT NOT NULL,
        referenz        TEXT,
        bank_id         INTEGER NOT NULL REFERENCES banks(id),
        account_code    TEXT NOT NULL REFERENCES accounts(code),
        tax_code        TEXT NOT NULL REFERENCES tax_codes(code),
        currency        TEXT NOT NULL CHECK (currency IN (${CHECK_IN})) DEFAULT 'EUR',
        betrag_original REAL NOT NULL,
        exchange_rate   REAL NOT NULL DEFAULT 1,
        betrag_brutto_eur REAL NOT NULL,
        betrag_netto_eur  REAL NOT NULL,
        ust_eur           REAL NOT NULL,
        notiz           TEXT,
        created_at      TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `,
    indexes: ['CREATE INDEX IF NOT EXISTS idx_direct_incomes_datum ON direct_incomes(datum);']
  }
];

function tableSql(db, name) {
  return db.prepare(`SELECT sql FROM sqlite_master WHERE type='table' AND name=?`).get(name)?.sql || '';
}

function migrateOne(db, spec) {
  const sql = tableSql(db, spec.name);
  if (!sql || sql.includes("'TRY'")) return;

  db.exec(spec.create);
  db.exec(`INSERT INTO ${spec.name}__new SELECT * FROM ${spec.name}`);
  db.exec(`DROP TABLE ${spec.name}`);
  db.exec(`ALTER TABLE ${spec.name}__new RENAME TO ${spec.name}`);
  for (const idx of spec.indexes) db.exec(idx);
}

/** Bestehende DBs: Währung TRY in CHECK-Constraints ergänzen. */
export function migrateCurrencyAddTry(db) {
  const expensesSql = tableSql(db, 'expenses');
  if (!expensesSql || expensesSql.includes("'TRY'")) return;

  db.pragma('foreign_keys = OFF');
  db.exec('BEGIN');
  try {
    for (const spec of TABLES) migrateOne(db, spec);
    db.exec('COMMIT');
  } catch (e) {
    try {
      db.exec('ROLLBACK');
    } catch (_) {
      /* noop */
    }
    throw e;
  } finally {
    db.pragma('foreign_keys = ON');
  }
}
