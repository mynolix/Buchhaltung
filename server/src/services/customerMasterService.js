import { db } from '../db.js';

/** Fehlende Kunden aus Rechnungen in customers anlegen. */
export function syncCustomersFromInvoices() {
  db.prepare(`
    INSERT INTO customers (kunde)
    SELECT DISTINCT i.kunde FROM invoices i
    WHERE i.kunde IS NOT NULL AND TRIM(i.kunde) <> ''
      AND NOT EXISTS (SELECT 1 FROM customers c WHERE c.kunde = i.kunde)
  `).run();
}

export function listCustomerMaster() {
  syncCustomersFromInvoices();
  return db
    .prepare(`
      SELECT c.kunde, c.datev_debitor_konto, c.notiz, c.updated_at,
        (SELECT COUNT(*) FROM invoices i WHERE i.kunde = c.kunde) AS invoice_count
      FROM customers c
      ORDER BY c.kunde COLLATE NOCASE ASC
    `)
    .all();
}

export function upsertCustomerMaster({ kunde, datev_debitor_konto, notiz }) {
  const name = String(kunde || '').trim();
  if (!name) throw new Error('kunde erforderlich');

  db.prepare(`
    INSERT INTO customers (kunde, datev_debitor_konto, notiz, updated_at)
    VALUES (?, ?, ?, datetime('now'))
    ON CONFLICT(kunde) DO UPDATE SET
      datev_debitor_konto = excluded.datev_debitor_konto,
      notiz = excluded.notiz,
      updated_at = datetime('now')
  `).run(
    name,
    datev_debitor_konto?.trim() || null,
    notiz?.trim() || null
  );

  return db.prepare(`SELECT * FROM customers WHERE kunde = ?`).get(name);
}

export function getDebitorKontoForKunde(kunde) {
  if (!kunde) return null;
  const row = db.prepare(`SELECT datev_debitor_konto FROM customers WHERE kunde = ?`).get(kunde);
  return row?.datev_debitor_konto?.trim() || null;
}
