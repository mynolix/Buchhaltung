/**
 * Mehrmandantenfähigkeit (Multi-Tenancy) + Authentifizierung.
 *
 * - Legt Tabellen `tenants`, `users`, `sessions` an.
 * - Ergänzt `tenant_id` auf allen mandantenbezogenen Datentabellen.
 * - Migriert bestehende (mandantenlose) Daten in einen Default-Mandanten.
 *
 * Geteilte Stammdaten bleiben global: `accounts` (SKR03-Kontenrahmen),
 * `tax_codes` (Steuersätze) und `exchange_rates` (objektive EZB-Kurse).
 * Alle wirtschaftlichen/persönlichen Daten sind strikt pro Mandant getrennt.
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

function addTenantColumn(db, table, defaultTenantId) {
  if (!tableExists(db, table)) return;
  if (hasColumn(db, table, 'tenant_id')) return;
  db.exec(`ALTER TABLE ${table} ADD COLUMN tenant_id INTEGER NOT NULL DEFAULT ${defaultTenantId}`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_${table}_tenant ON ${table}(tenant_id)`);
}

function rebuildInvoices(db, defaultTenantId) {
  if (!tableExists(db, 'invoices') || hasColumn(db, 'invoices', 'tenant_id')) return;
  db.exec(`
    CREATE TABLE invoices__tnew (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      tenant_id       INTEGER NOT NULL,
      rechnungsnummer TEXT NOT NULL,
      kunde           TEXT NOT NULL,
      rechnungsdatum  TEXT NOT NULL,
      leistungsdatum  TEXT,
      account_code    TEXT NOT NULL REFERENCES accounts(code),
      tax_code        TEXT NOT NULL REFERENCES tax_codes(code),
      currency        TEXT NOT NULL DEFAULT 'EUR',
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
    SELECT id, ${defaultTenantId}, rechnungsnummer, kunde, rechnungsdatum, leistungsdatum, account_code,
       tax_code, currency, betrag_original, exchange_rate, betrag_brutto_eur, betrag_netto_eur,
       ust_eur, notiz, created_at
    FROM invoices;
    DROP TABLE invoices;
    ALTER TABLE invoices__tnew RENAME TO invoices;
    CREATE INDEX IF NOT EXISTS idx_invoices_datum ON invoices(rechnungsdatum);
    CREATE INDEX IF NOT EXISTS idx_invoices_tenant ON invoices(tenant_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_invoices_tenant_nr ON invoices(tenant_id, rechnungsnummer);
  `);
}

function rebuildSettings(db, defaultTenantId) {
  if (!tableExists(db, 'settings') || hasColumn(db, 'settings', 'tenant_id')) return;
  db.exec(`
    CREATE TABLE settings__tnew (
      tenant_id INTEGER NOT NULL,
      key       TEXT NOT NULL,
      value     TEXT NOT NULL,
      PRIMARY KEY (tenant_id, key)
    );
    INSERT INTO settings__tnew (tenant_id, key, value)
      SELECT ${defaultTenantId}, key, value FROM settings;
    DROP TABLE settings;
    ALTER TABLE settings__tnew RENAME TO settings;
  `);
}

function rebuildCustomers(db, defaultTenantId) {
  if (!tableExists(db, 'customers') || hasColumn(db, 'customers', 'tenant_id')) return;
  db.exec(`
    CREATE TABLE customers__tnew (
      id                  INTEGER PRIMARY KEY AUTOINCREMENT,
      tenant_id           INTEGER NOT NULL,
      kunde               TEXT NOT NULL,
      datev_debitor_konto TEXT,
      notiz               TEXT,
      updated_at          TEXT NOT NULL DEFAULT (datetime('now'))
    );
    INSERT INTO customers__tnew (tenant_id, kunde, datev_debitor_konto, notiz, updated_at)
      SELECT ${defaultTenantId}, kunde, datev_debitor_konto, notiz, updated_at FROM customers;
    DROP TABLE customers;
    ALTER TABLE customers__tnew RENAME TO customers;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_tenant_kunde ON customers(tenant_id, kunde);
  `);
}

export function migrateTenancy(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS tenants (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      name       TEXT NOT NULL,
      active     INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      tenant_id     INTEGER NOT NULL REFERENCES tenants(id),
      email         TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      name          TEXT,
      role          TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin','owner','member')),
      active        INTEGER NOT NULL DEFAULT 1,
      created_at    TEXT NOT NULL DEFAULT (datetime('now')),
      last_login_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_users_tenant ON users(tenant_id);

    CREATE TABLE IF NOT EXISTS sessions (
      token        TEXT PRIMARY KEY,
      user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at   INTEGER NOT NULL,
      expires_at   INTEGER NOT NULL,
      last_seen_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
  `);

  // Default-Mandant sicherstellen (für Backfill bestehender Daten + Erst-Login).
  let defaultTenantId = db.prepare(`SELECT id FROM tenants ORDER BY id ASC LIMIT 1`).get()?.id;
  if (!defaultTenantId) {
    defaultTenantId = Number(
      db.prepare(`INSERT INTO tenants (name) VALUES (?)`).run('Mandant 1').lastInsertRowid
    );
  }

  const needsRebuild =
    (tableExists(db, 'invoices') && !hasColumn(db, 'invoices', 'tenant_id')) ||
    (tableExists(db, 'settings') && !hasColumn(db, 'settings', 'tenant_id')) ||
    (tableExists(db, 'customers') && !hasColumn(db, 'customers', 'tenant_id'));

  if (needsRebuild) {
    db.pragma('foreign_keys = OFF');
    db.exec('BEGIN');
    try {
      rebuildInvoices(db, defaultTenantId);
      rebuildSettings(db, defaultTenantId);
      rebuildCustomers(db, defaultTenantId);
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

  // Einfache Tabellen: tenant_id-Spalte ergänzen (idempotent).
  for (const table of ['expenses', 'payments', 'direct_incomes', 'banks', 'checklist_notes']) {
    addTenantColumn(db, table, defaultTenantId);
  }

  return defaultTenantId;
}
