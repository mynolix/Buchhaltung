import { db } from '../db.js';
import { getTenantId } from '../auth/context.js';
import { listDirectIncomesForEur } from './directIncomeService.js';

/**
 * EÜR nach §4 Abs. 3 EStG mit Zufluss-/Abflussprinzip (§11 EStG):
 *   - Einnahmen: Zahlungen zu Rechnungen (anteilig) + sonstige Zuflüsse (direct_incomes).
 *   - Ausgaben werden im Jahr des Abflusses (= e.datum) erfasst.
 *
 * Anteilige Zuordnung der USt bei Teilzahlungen:
 *   ust_anteil = ust_eur_invoice * (payment.betrag_eur / brutto_eur_invoice)
 */
export function buildEurReport({ from, to }) {
  const tenantId = getTenantId();
  // Einnahmen: payments * (invoice.account, invoice.tax)
  const paymentEarningsRows = db.prepare(`
    SELECT
      i.account_code,
      a.name        AS account_name,
      i.tax_code,
      t.label       AS tax_label,
      t.rate        AS tax_rate,
      t.kind        AS tax_kind,
      p.datum       AS zahlungsdatum,
      p.betrag_eur  AS zahlung_brutto,
      CASE WHEN i.betrag_brutto_eur > 0
           THEN i.betrag_netto_eur * (p.betrag_eur / i.betrag_brutto_eur)
           ELSE 0 END AS zahlung_netto,
      CASE WHEN i.betrag_brutto_eur > 0
           THEN i.ust_eur          * (p.betrag_eur / i.betrag_brutto_eur)
           ELSE 0 END AS zahlung_ust,
      i.rechnungsnummer,
      i.kunde
    FROM payments p
    JOIN invoices i ON i.id = p.invoice_id
    JOIN accounts a ON a.code = i.account_code AND a.tenant_id = i.tenant_id
    JOIN tax_codes t ON t.code = i.tax_code
    WHERE p.tenant_id = ? AND p.datum >= ? AND p.datum <= ?
    ORDER BY p.datum, p.id
  `).all(tenantId, from, to);

  const directRows = listDirectIncomesForEur(from, to);
  const earningsRows = [...paymentEarningsRows, ...directRows];

  // Ausgaben: jede expense direkt
  const expenseRows = db.prepare(`
    SELECT
      e.account_code,
      a.name             AS account_name,
      e.tax_code,
      t.label            AS tax_label,
      t.rate             AS tax_rate,
      t.kind             AS tax_kind,
      e.datum,
      e.buchungstext,
      e.beleg_nr,
      e.betrag_brutto_eur,
      e.betrag_netto_eur,
      e.vorsteuer_eur
    FROM expenses e
    JOIN accounts a ON a.code = e.account_code AND a.tenant_id = e.tenant_id
    JOIN tax_codes t ON t.code = e.tax_code
    WHERE e.tenant_id = ? AND e.datum >= ? AND e.datum <= ?
    ORDER BY e.datum, e.id
  `).all(tenantId, from, to);

  const einnahmen = groupBy(earningsRows, (r) => `${r.account_code}|${r.tax_code}`).map((g) => {
    const first = g.items[0];
    return {
      account_code: first.account_code,
      account_name: first.account_name,
      tax_code:     first.tax_code,
      tax_label:    first.tax_label,
      tax_kind:     first.tax_kind,
      brutto:       sum(g.items, (x) => x.zahlung_brutto),
      netto:        sum(g.items, (x) => x.zahlung_netto),
      ust:          sum(g.items, (x) => x.zahlung_ust),
      items:        g.items
    };
  });

  const ausgaben = groupBy(expenseRows, (r) => `${r.account_code}|${r.tax_code}`).map((g) => {
    const first = g.items[0];
    return {
      account_code: first.account_code,
      account_name: first.account_name,
      tax_code:     first.tax_code,
      tax_label:    first.tax_label,
      tax_kind:     first.tax_kind,
      brutto:       sum(g.items, (x) => x.betrag_brutto_eur),
      netto:        sum(g.items, (x) => x.betrag_netto_eur),
      vorsteuer:    sum(g.items, (x) => x.vorsteuer_eur),
      items:        g.items
    };
  });

  einnahmen.sort((a, b) => a.account_code.localeCompare(b.account_code));
  ausgaben.sort((a, b) => a.account_code.localeCompare(b.account_code));

  const summeEinnahmenNetto    = round2(sum(einnahmen, (g) => g.netto));
  const summeEinnahmenUst      = round2(sum(einnahmen, (g) => g.ust));
  const summeEinnahmenBrutto   = round2(sum(einnahmen, (g) => g.brutto));
  const summeAusgabenNetto     = round2(sum(ausgaben,  (g) => g.netto));
  const summeAusgabenVorsteuer = round2(sum(ausgaben,  (g) => g.vorsteuer));
  const summeAusgabenBrutto    = round2(sum(ausgaben,  (g) => g.brutto));
  const gewinn                 = round2(summeEinnahmenNetto - summeAusgabenNetto);
  const saldoBrutto            = round2(summeEinnahmenBrutto - summeAusgabenBrutto);
  const ustZahllast            = round2(summeEinnahmenUst   - summeAusgabenVorsteuer);

  const firma = readFirma();

  return {
    from, to, firma,
    einnahmen, ausgaben,
    summen: {
      einnahmen_netto:    summeEinnahmenNetto,
      einnahmen_ust:      summeEinnahmenUst,
      einnahmen_brutto:   summeEinnahmenBrutto,
      ausgaben_netto:     summeAusgabenNetto,
      ausgaben_vorsteuer: summeAusgabenVorsteuer,
      ausgaben_brutto:    summeAusgabenBrutto,
      gewinn,
      saldo_brutto:       saldoBrutto,
      ust_zahllast:       ustZahllast
    }
  };
}

function groupBy(arr, keyFn) {
  const map = new Map();
  for (const item of arr) {
    const key = keyFn(item);
    if (!map.has(key)) map.set(key, { key, items: [] });
    map.get(key).items.push(item);
  }
  return [...map.values()];
}

function sum(arr, fn) { return arr.reduce((s, x) => s + (fn(x) || 0), 0); }
function round2(x) { return Math.round((x + Number.EPSILON) * 100) / 100; }

function readFirma() {
  const rows = db.prepare(`SELECT key, value FROM settings WHERE tenant_id = ?`).all(getTenantId());
  const out = {};
  for (const r of rows) out[r.key] = r.value;
  return out;
}
