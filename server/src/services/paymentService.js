import { db } from '../db.js';
import { getTenantId } from '../auth/context.js';
import { toEur } from './exchangeRate.js';

const EPS = 0.005;

const invoiceSelect = `
  SELECT
    i.*,
    a.name AS account_name,
    t.label AS tax_label,
    COALESCE((SELECT SUM(p.betrag_eur) FROM payments p WHERE p.invoice_id = i.id), 0) AS gezahlt_eur,
    (i.betrag_brutto_eur - COALESCE((SELECT SUM(p.betrag_eur) FROM payments p WHERE p.invoice_id = i.id), 0)) AS offen_eur
  FROM invoices i
  JOIN accounts a ON a.code = i.account_code AND a.tenant_id = i.tenant_id
  JOIN tax_codes t ON t.code = i.tax_code
`;

export function listOpenInvoices({ q, from, to } = {}) {
  const where = [
    'i.tenant_id = ?',
    '(i.betrag_brutto_eur - COALESCE((SELECT SUM(p.betrag_eur) FROM payments p WHERE p.invoice_id = i.id), 0)) > ?'
  ];
  const params = [getTenantId(), EPS];
  if (from) {
    where.push('i.rechnungsdatum >= ?');
    params.push(from);
  }
  if (to) {
    where.push('i.rechnungsdatum <= ?');
    params.push(to);
  }
  if (q) {
    where.push('(i.kunde LIKE ? OR i.rechnungsnummer LIKE ?)');
    params.push(`%${q}%`, `%${q}%`);
  }
  return db
    .prepare(
      `${invoiceSelect}
     WHERE ${where.join(' AND ')}
     ORDER BY i.rechnungsdatum ASC, i.id ASC`
    )
    .all(...params);
}

export function openInvoicesSummary() {
  const row = db
    .prepare(
      `
    SELECT
      COUNT(*) AS count,
      COALESCE(SUM(sub.offen), 0) AS total_offen_eur
    FROM (
      SELECT
        i.betrag_brutto_eur - COALESCE((SELECT SUM(p.betrag_eur) FROM payments p WHERE p.invoice_id = i.id), 0) AS offen
      FROM invoices i
      WHERE i.tenant_id = ?
    ) sub
    WHERE sub.offen > ?
  `
    )
    .get(getTenantId(), EPS);
  return { count: row.count, total_offen_eur: row.total_offen_eur };
}

function remainingOriginal(invoice) {
  const paidOriginal = db
    .prepare(
      `SELECT COALESCE(SUM(betrag_original), 0) AS s FROM payments WHERE invoice_id = ? AND currency = ? AND tenant_id = ?`
    )
    .get(invoice.id, invoice.currency, getTenantId());
  const remaining = Number(invoice.betrag_original) - Number(paidOriginal?.s || 0);
  return Math.max(0, Math.round(remaining * 100) / 100);
}

/** Schnellzahlung: ohne Betrag = Rest in Rechnungswährung */
export async function createQuickPayment(invoiceId, body) {
  const tenantId = getTenantId();
  const invoice = db.prepare(`SELECT * FROM invoices WHERE id = ? AND tenant_id = ?`).get(invoiceId, tenantId);
  if (!invoice) {
    const err = new Error('Rechnung nicht gefunden');
    err.status = 404;
    throw err;
  }

  const gezahlt = db
    .prepare(`SELECT COALESCE(SUM(betrag_eur), 0) AS s FROM payments WHERE invoice_id = ? AND tenant_id = ?`)
    .get(invoiceId, tenantId);
  const offenEur = Math.round((Number(invoice.betrag_brutto_eur) - Number(gezahlt?.s || 0)) * 100) / 100;
  if (offenEur <= EPS) throw new Error('Rechnung ist bereits vollständig bezahlt');

  const { datum, bank_id, currency = invoice.currency, notiz } = body;
  if (!datum || !bank_id) throw new Error('datum und bank_id erforderlich');

  let betrag_original;
  if (body.betrag_original != null && body.betrag_original !== '') {
    betrag_original = Number(body.betrag_original);
    if (!Number.isFinite(betrag_original) || betrag_original <= 0) {
      throw new Error('Betrag muss größer als 0 sein');
    }
  } else {
    betrag_original = remainingOriginal(invoice);
    if (betrag_original <= EPS) {
      betrag_original = invoice.currency === 'EUR' ? offenEur : remainingOriginal(invoice);
    }
  }

  const { rate: exchange_rate, betrag_eur } = await toEur(datum, currency, betrag_original);
  if (betrag_eur > offenEur + EPS) {
    throw new Error(`Betrag übersteigt offenen Rest (${offenEur.toFixed(2)} EUR)`);
  }

  const info = db
    .prepare(`
    INSERT INTO payments (tenant_id, invoice_id, datum, bank_id, currency, betrag_original, exchange_rate, betrag_eur, notiz)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
    .run(
      tenantId,
      invoiceId,
      datum,
      bank_id,
      currency,
      betrag_original,
      exchange_rate,
      betrag_eur,
      notiz || null
    );

  const payment = db.prepare(`SELECT * FROM payments WHERE id = ? AND tenant_id = ?`).get(info.lastInsertRowid, tenantId);
  const updated = db.prepare(`${invoiceSelect} WHERE i.id = ? AND i.tenant_id = ?`).get(invoiceId, tenantId);
  return { payment, invoice: updated };
}
