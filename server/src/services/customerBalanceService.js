import { db } from '../db.js';
import { getTenantId } from '../auth/context.js';

const PAYMENTS_SUB = `
  SELECT invoice_id, SUM(betrag_eur) AS gezahlt_eur
  FROM payments
  GROUP BY invoice_id
`;

/**
 * Summenansicht pro Kunde (Feld „kunde“ aus Rechnungen).
 * Saldo offen = Summe offener Forderungen (Rechnungsbrutto − Zahlungseingänge).
 */
export function listCustomerBalances({ q, onlyOpen = false } = {}) {
  const where = ['i.tenant_id = ?'];
  const params = [getTenantId()];

  if (q) {
    where.push('i.kunde LIKE ?');
    params.push(`%${q}%`);
  }

  const having = onlyOpen ? 'HAVING saldo_offen_eur > 0.005' : '';

  const items = db
    .prepare(
      `
    SELECT
      i.kunde,
      COUNT(*) AS invoice_count,
      ROUND(SUM(i.betrag_brutto_eur), 2) AS rechnungen_brutto_eur,
      ROUND(SUM(COALESCE(p.gezahlt_eur, 0)), 2) AS gezahlt_eur,
      ROUND(SUM(i.betrag_brutto_eur - COALESCE(p.gezahlt_eur, 0)), 2) AS saldo_offen_eur,
      MIN(i.rechnungsdatum) AS erste_rechnung,
      MAX(i.rechnungsdatum) AS letzte_rechnung
    FROM invoices i
    LEFT JOIN (${PAYMENTS_SUB}) p ON p.invoice_id = i.id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    GROUP BY i.kunde
    ${having}
    ORDER BY saldo_offen_eur DESC, i.kunde COLLATE NOCASE ASC
  `
    )
    .all(...params);

  const summen = items.reduce(
    (acc, row) => {
      acc.kunden += 1;
      acc.invoice_count += row.invoice_count;
      acc.rechnungen_brutto_eur += row.rechnungen_brutto_eur;
      acc.gezahlt_eur += row.gezahlt_eur;
      acc.saldo_offen_eur += row.saldo_offen_eur;
      return acc;
    },
    {
      kunden: 0,
      invoice_count: 0,
      rechnungen_brutto_eur: 0,
      gezahlt_eur: 0,
      saldo_offen_eur: 0
    }
  );

  summen.rechnungen_brutto_eur = round2(summen.rechnungen_brutto_eur);
  summen.gezahlt_eur = round2(summen.gezahlt_eur);
  summen.saldo_offen_eur = round2(summen.saldo_offen_eur);

  return { summen, items };
}

/** Einzelrechnungen eines Kunden für die Detailansicht. */
export function listCustomerInvoices(kunde) {
  const name = String(kunde || '').trim();
  if (!name) throw new Error('kunde erforderlich');

  const rows = db
    .prepare(
      `
    SELECT
      i.*,
      a.name AS account_name,
      t.label AS tax_label,
      COALESCE(p.gezahlt_eur, 0) AS gezahlt_eur,
      ROUND(i.betrag_brutto_eur - COALESCE(p.gezahlt_eur, 0), 2) AS offen_eur
    FROM invoices i
    JOIN accounts a ON a.code = i.account_code AND a.tenant_id = i.tenant_id
    JOIN tax_codes t ON t.code = i.tax_code
    LEFT JOIN (${PAYMENTS_SUB}) p ON p.invoice_id = i.id
    WHERE i.kunde = ? AND i.tenant_id = ?
    ORDER BY i.rechnungsdatum DESC, i.id DESC
  `
    )
    .all(name, getTenantId());

  return rows;
}

function round2(x) {
  return Math.round((x + Number.EPSILON) * 100) / 100;
}
