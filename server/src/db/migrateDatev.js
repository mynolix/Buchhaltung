/**
 * Stammdaten für DATEV-Export (Debitoren, Kreditoren).
 */
export function migrateDatev(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS customers (
      kunde                 TEXT PRIMARY KEY,
      datev_debitor_konto   TEXT,
      notiz                 TEXT,
      updated_at            TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const expenseCols = db.prepare(`PRAGMA table_info(expenses)`).all();
  const names = new Set(expenseCols.map((c) => c.name));
  if (!names.has('lieferant')) {
    db.exec(`ALTER TABLE expenses ADD COLUMN lieferant TEXT`);
  }
  if (!names.has('kreditor_konto')) {
    db.exec(`ALTER TABLE expenses ADD COLUMN kreditor_konto TEXT`);
  }
}
