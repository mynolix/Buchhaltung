import { db } from '../db.js';

function validYears(rows) {
  return rows
    .map((r) => Number(r.year))
    .filter((y) => Number.isInteger(y) && y >= 2000 && y <= 2100);
}

/** Jahre mit mindestens einem Beleg (Ausgaben, Feld datum). */
export function listExpenseYears() {
  return validYears(
    db
      .prepare(
        `
    SELECT DISTINCT CAST(strftime('%Y', datum) AS INTEGER) AS year
    FROM expenses
    WHERE datum IS NOT NULL AND TRIM(datum) != ''
    ORDER BY year DESC
  `
      )
      .all()
  );
}

/** Jahre mit mindestens einer Rechnung (rechnungsdatum). */
export function listInvoiceYears() {
  return validYears(
    db
      .prepare(
        `
    SELECT DISTINCT CAST(strftime('%Y', rechnungsdatum) AS INTEGER) AS year
    FROM invoices
    WHERE rechnungsdatum IS NOT NULL AND TRIM(rechnungsdatum) != ''
    ORDER BY year DESC
  `
      )
      .all()
  );
}

/**
 * Jahre mit EÜR-relevanten Buchungen (Zufluss: Zahlungen + sonstige Einnahmen,
 * Abfluss: Ausgaben/Belege).
 */
export function listEurYears() {
  return validYears(
    db
      .prepare(
        `
    SELECT year FROM (
      SELECT DISTINCT CAST(strftime('%Y', p.datum) AS INTEGER) AS year
      FROM payments p
      WHERE p.datum IS NOT NULL AND TRIM(p.datum) != ''
      UNION
      SELECT DISTINCT CAST(strftime('%Y', d.datum) AS INTEGER) AS year
      FROM direct_incomes d
      WHERE d.datum IS NOT NULL AND TRIM(d.datum) != ''
      UNION
      SELECT DISTINCT CAST(strftime('%Y', e.datum) AS INTEGER) AS year
      FROM expenses e
      WHERE e.datum IS NOT NULL AND TRIM(e.datum) != ''
    )
    WHERE year IS NOT NULL
    ORDER BY year DESC
  `
      )
      .all()
  );
}

/** Jahre mit offenen/teiloffenen Rechnungen oder sonstigen Zuflüssen (Zahlungsdatum). */
export function listPaymentYears() {
  return validYears(
    db
      .prepare(
        `
    SELECT year FROM (
      SELECT DISTINCT CAST(strftime('%Y', i.rechnungsdatum) AS INTEGER) AS year
      FROM invoices i
      WHERE i.rechnungsdatum IS NOT NULL AND TRIM(i.rechnungsdatum) != ''
        AND (i.betrag_brutto_eur - COALESCE(
          (SELECT SUM(p.betrag_eur) FROM payments p WHERE p.invoice_id = i.id), 0
        )) > 0.005
      UNION
      SELECT DISTINCT CAST(strftime('%Y', d.datum) AS INTEGER) AS year
      FROM direct_incomes d
      WHERE d.datum IS NOT NULL AND TRIM(d.datum) != ''
    )
    WHERE year IS NOT NULL
    ORDER BY year DESC
  `
      )
      .all()
  );
}
