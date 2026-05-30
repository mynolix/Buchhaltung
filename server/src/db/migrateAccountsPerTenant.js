/**
 * Macht den Kontenrahmen (accounts) mandantenbezogen.
 *
 * Vorher waren accounts global (PK = code). Jetzt hat jeder Mandant seinen
 * eigenen Kontenrahmen (UNIQUE(tenant_id, code)). Bestehende globale Konten
 * werden für jeden vorhandenen Mandanten kopiert.
 *
 * Da `code` nicht mehr global eindeutig ist, müssen alle Tabellen, die per
 * `REFERENCES accounts(code)` darauf verwiesen haben, neu aufgebaut werden
 * (banks, expenses, invoices, direct_incomes). Die fachliche Zuordnung
 * (account_code) bleibt als Textspalte erhalten und wird über tenant_id +
 * Join-Bedingung erzwungen. Steuersätze (tax_codes) bleiben global.
 */

function tableExists(db, name) {
  return !!db
    .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name = ?`)
    .get(name);
}

function hasColumn(db, table, column) {
  if (!tableExists(db, table)) return false;
  return db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);
}

export function migrateAccountsPerTenant(db) {
  // Bereits migriert?
  if (hasColumn(db, 'accounts', 'tenant_id')) return;
  if (!tableExists(db, 'accounts')) return;

  const tenants = db.prepare(`SELECT id FROM tenants ORDER BY id ASC`).all();
  const oldAccounts = db.prepare(`SELECT code, name, type, sort, active FROM accounts`).all();

  db.pragma('foreign_keys = OFF');
  db.exec('BEGIN');
  try {
    // 1) accounts → mandantenbezogen
    db.exec(`
      CREATE TABLE accounts__tnew (
        id        INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id INTEGER NOT NULL,
        code      TEXT NOT NULL,
        name      TEXT NOT NULL,
        type      TEXT NOT NULL CHECK (type IN ('einnahme', 'ausgabe', 'bestand')),
        sort      INTEGER NOT NULL DEFAULT 0,
        active    INTEGER NOT NULL DEFAULT 1
      );
    `);
    const insAcc = db.prepare(
      `INSERT INTO accounts__tnew (tenant_id, code, name, type, sort, active)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    for (const t of tenants) {
      for (const a of oldAccounts) {
        insAcc.run(t.id, a.code, a.name, a.type, a.sort, a.active);
      }
    }
    db.exec(`
      DROP TABLE accounts;
      ALTER TABLE accounts__tnew RENAME TO accounts;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_tenant_code ON accounts(tenant_id, code);
      CREATE INDEX IF NOT EXISTS idx_accounts_tenant ON accounts(tenant_id);
    `);

    // 2) banks: REFERENCES accounts(code) entfernen
    db.exec(`
      CREATE TABLE banks__tnew (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id    INTEGER NOT NULL DEFAULT 1,
        name         TEXT NOT NULL,
        account_code TEXT,
        active       INTEGER NOT NULL DEFAULT 1
      );
      INSERT INTO banks__tnew (id, tenant_id, name, account_code, active)
        SELECT id, tenant_id, name, account_code, active FROM banks;
      DROP TABLE banks;
      ALTER TABLE banks__tnew RENAME TO banks;
      CREATE INDEX IF NOT EXISTS idx_banks_tenant ON banks(tenant_id);
    `);

    // 3) expenses: accounts-FK entfernen (tax_codes-FK bleibt)
    db.exec(`
      CREATE TABLE expenses__tnew (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id       INTEGER NOT NULL DEFAULT 1,
        datum           TEXT NOT NULL,
        buchungstext    TEXT NOT NULL,
        bank_id         INTEGER NOT NULL,
        account_code    TEXT NOT NULL,
        tax_code        TEXT NOT NULL REFERENCES tax_codes(code),
        currency        TEXT NOT NULL CHECK (currency IN ('EUR', 'USD', 'TRY')) DEFAULT 'EUR',
        betrag_original REAL NOT NULL,
        exchange_rate   REAL NOT NULL DEFAULT 1,
        betrag_brutto_eur REAL NOT NULL,
        betrag_netto_eur  REAL NOT NULL,
        vorsteuer_eur     REAL NOT NULL,
        beleg_nr        TEXT,
        notiz           TEXT,
        created_at      TEXT NOT NULL DEFAULT (datetime('now')),
        lieferant       TEXT,
        kreditor_konto  TEXT
      );
      INSERT INTO expenses__tnew
        (id, tenant_id, datum, buchungstext, bank_id, account_code, tax_code, currency,
         betrag_original, exchange_rate, betrag_brutto_eur, betrag_netto_eur, vorsteuer_eur,
         beleg_nr, notiz, created_at, lieferant, kreditor_konto)
      SELECT
         id, tenant_id, datum, buchungstext, bank_id, account_code, tax_code, currency,
         betrag_original, exchange_rate, betrag_brutto_eur, betrag_netto_eur, vorsteuer_eur,
         beleg_nr, notiz, created_at, lieferant, kreditor_konto
      FROM expenses;
      DROP TABLE expenses;
      ALTER TABLE expenses__tnew RENAME TO expenses;
      CREATE INDEX IF NOT EXISTS idx_expenses_datum ON expenses(datum);
      CREATE INDEX IF NOT EXISTS idx_expenses_tenant ON expenses(tenant_id);
    `);

    // 4) invoices: accounts-FK entfernen (tax_codes-FK bleibt); UNIQUE pro Mandant
    db.exec(`
      CREATE TABLE invoices__tnew (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id       INTEGER NOT NULL,
        rechnungsnummer TEXT NOT NULL,
        kunde           TEXT NOT NULL,
        rechnungsdatum  TEXT NOT NULL,
        leistungsdatum  TEXT,
        account_code    TEXT NOT NULL,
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
      INSERT INTO invoices__tnew
        (id, tenant_id, rechnungsnummer, kunde, rechnungsdatum, leistungsdatum, account_code,
         tax_code, currency, betrag_original, exchange_rate, betrag_brutto_eur, betrag_netto_eur,
         ust_eur, notiz, created_at)
      SELECT
         id, tenant_id, rechnungsnummer, kunde, rechnungsdatum, leistungsdatum, account_code,
         tax_code, currency, betrag_original, exchange_rate, betrag_brutto_eur, betrag_netto_eur,
         ust_eur, notiz, created_at
      FROM invoices;
      DROP TABLE invoices;
      ALTER TABLE invoices__tnew RENAME TO invoices;
      CREATE INDEX IF NOT EXISTS idx_invoices_datum ON invoices(rechnungsdatum);
      CREATE INDEX IF NOT EXISTS idx_invoices_tenant ON invoices(tenant_id);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_invoices_tenant_nr ON invoices(tenant_id, rechnungsnummer);
    `);

    // 5) direct_incomes: accounts-FK entfernen (tax_codes-FK bleibt)
    db.exec(`
      CREATE TABLE direct_incomes__tnew (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id       INTEGER NOT NULL DEFAULT 1,
        datum           TEXT NOT NULL,
        bezeichnung     TEXT NOT NULL,
        referenz        TEXT,
        bank_id         INTEGER NOT NULL,
        account_code    TEXT NOT NULL,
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
      INSERT INTO direct_incomes__tnew
        (id, tenant_id, datum, bezeichnung, referenz, bank_id, account_code, tax_code, currency,
         betrag_original, exchange_rate, betrag_brutto_eur, betrag_netto_eur, ust_eur, notiz, created_at)
      SELECT
         id, tenant_id, datum, bezeichnung, referenz, bank_id, account_code, tax_code, currency,
         betrag_original, exchange_rate, betrag_brutto_eur, betrag_netto_eur, ust_eur, notiz, created_at
      FROM direct_incomes;
      DROP TABLE direct_incomes;
      ALTER TABLE direct_incomes__tnew RENAME TO direct_incomes;
      CREATE INDEX IF NOT EXISTS idx_direct_incomes_datum ON direct_incomes(datum);
      CREATE INDEX IF NOT EXISTS idx_direct_incomes_tenant ON direct_incomes(tenant_id);
    `);

    db.exec('COMMIT');
  } catch (e) {
    try {
      db.exec('ROLLBACK');
    } catch {
      /* noop */
    }
    throw e;
  } finally {
    db.pragma('foreign_keys = ON');
  }
}
