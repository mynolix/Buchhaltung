import { db } from '../db.js';
import { getTenantId } from '../auth/context.js';

/** Fehlende Kunden aus Rechnungen in customers anlegen. */
export function syncCustomersFromInvoices() {
  const tenantId = getTenantId();
  db.prepare(`
    INSERT INTO customers (tenant_id, kunde)
    SELECT ?, i.kunde FROM invoices i
    WHERE i.tenant_id = ? AND i.kunde IS NOT NULL AND TRIM(i.kunde) <> ''
      AND NOT EXISTS (SELECT 1 FROM customers c WHERE c.tenant_id = ? AND c.kunde = i.kunde)
    GROUP BY i.kunde
  `).run(tenantId, tenantId, tenantId);
}

export function listCustomerMaster() {
  syncCustomersFromInvoices();
  const tenantId = getTenantId();
  return db
    .prepare(`
      SELECT c.kunde, c.datev_debitor_konto, c.notiz, c.updated_at,
        (SELECT COUNT(*) FROM invoices i WHERE i.kunde = c.kunde AND i.tenant_id = c.tenant_id) AS invoice_count
      FROM customers c
      WHERE c.tenant_id = ?
      ORDER BY c.kunde COLLATE NOCASE ASC
    `)
    .all(tenantId);
}

export function upsertCustomerMaster({ kunde, datev_debitor_konto, notiz }) {
  const name = String(kunde || '').trim();
  if (!name) throw new Error('kunde erforderlich');
  const tenantId = getTenantId();

  db.prepare(`
    INSERT INTO customers (tenant_id, kunde, datev_debitor_konto, notiz, updated_at)
    VALUES (?, ?, ?, ?, datetime('now'))
    ON CONFLICT(tenant_id, kunde) DO UPDATE SET
      datev_debitor_konto = excluded.datev_debitor_konto,
      notiz = excluded.notiz,
      updated_at = datetime('now')
  `).run(
    tenantId,
    name,
    datev_debitor_konto?.trim() || null,
    notiz?.trim() || null
  );

  return db.prepare(`SELECT * FROM customers WHERE kunde = ? AND tenant_id = ?`).get(name, tenantId);
}

export function getDebitorKontoForKunde(kunde) {
  if (!kunde) return null;
  const row = db
    .prepare(`SELECT datev_debitor_konto FROM customers WHERE kunde = ? AND tenant_id = ?`)
    .get(kunde, getTenantId());
  return row?.datev_debitor_konto?.trim() || null;
}
