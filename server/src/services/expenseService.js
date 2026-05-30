import { db } from '../db.js';
import { getTenantId } from '../auth/context.js';
import { normalizeCurrency } from '../constants/currencies.js';
import { toEur, round2 } from './exchangeRate.js';

export async function createExpense(payload) {
  const {
    datum,
    buchungstext,
    bank_id,
    account_code,
    tax_code,
    currency: currencyRaw = 'EUR',
    betrag_original,
    beleg_nr,
    notiz,
    lieferant,
    kreditor_konto
  } = payload;

  const currency = normalizeCurrency(currencyRaw);
  const bid = Number(bank_id);
  if (
    !datum ||
    !buchungstext ||
    !bid ||
    !account_code ||
    !tax_code ||
    betrag_original == null ||
    Number.isNaN(Number(betrag_original))
  ) {
    throw new Error('datum, buchungstext, bank_id, account_code, tax_code, betrag_original erforderlich');
  }

  const tax = db.prepare(`SELECT rate, kind FROM tax_codes WHERE code = ?`).get(tax_code);
  if (!tax) throw new Error(`Unbekannter Steuercode: ${tax_code}`);

  const { rate: exchange_rate, betrag_eur: betrag_brutto_eur } = await toEur(
    datum,
    currency,
    Number(betrag_original)
  );

  const isVorsteuer = tax.kind === 'vorsteuer';
  const netto = isVorsteuer ? round2(betrag_brutto_eur / (1 + tax.rate)) : betrag_brutto_eur;
  const vorsteuer = isVorsteuer ? round2(betrag_brutto_eur - netto) : 0;

  const tenantId = getTenantId();
  const info = db.prepare(`
    INSERT INTO expenses
      (tenant_id, datum, buchungstext, bank_id, account_code, tax_code, currency, betrag_original,
       exchange_rate, betrag_brutto_eur, betrag_netto_eur, vorsteuer_eur, beleg_nr, notiz,
       lieferant, kreditor_konto)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    tenantId,
    datum,
    buchungstext,
    bid,
    account_code,
    tax_code,
    currency,
    Number(betrag_original),
    exchange_rate,
    betrag_brutto_eur,
    netto,
    vorsteuer,
    beleg_nr || null,
    notiz || null,
    lieferant?.trim() || null,
    kreditor_konto?.trim() || null
  );

  return db.prepare(`SELECT * FROM expenses WHERE id = ? AND tenant_id = ?`).get(info.lastInsertRowid, tenantId);
}

export async function updateExpense(id, payload) {
  const tenantId = getTenantId();
  const existing = db.prepare(`SELECT * FROM expenses WHERE id = ? AND tenant_id = ?`).get(id, tenantId);
  if (!existing) throw Object.assign(new Error('nicht gefunden'), { status: 404 });

  const merged = { ...existing, ...payload };
  if (payload.currency !== undefined) merged.currency = normalizeCurrency(payload.currency);
  const tax = db.prepare(`SELECT rate, kind FROM tax_codes WHERE code = ?`).get(merged.tax_code);
  if (!tax) throw new Error('Unbekannter Steuercode');

  const { rate: exchange_rate, betrag_eur: betrag_brutto_eur } = await toEur(
    merged.datum,
    merged.currency,
    Number(merged.betrag_original)
  );
  const isVorsteuer = tax.kind === 'vorsteuer';
  const netto = isVorsteuer ? round2(betrag_brutto_eur / (1 + tax.rate)) : betrag_brutto_eur;
  const vorsteuer = isVorsteuer ? round2(betrag_brutto_eur - netto) : 0;

  db.prepare(`
    UPDATE expenses SET
      datum = ?, buchungstext = ?, bank_id = ?, account_code = ?, tax_code = ?,
      currency = ?, betrag_original = ?, exchange_rate = ?,
      betrag_brutto_eur = ?, betrag_netto_eur = ?, vorsteuer_eur = ?,
      beleg_nr = ?, notiz = ?, lieferant = ?, kreditor_konto = ?
    WHERE id = ? AND tenant_id = ?
  `).run(
    merged.datum,
    merged.buchungstext,
    Number(merged.bank_id),
    merged.account_code,
    merged.tax_code,
    merged.currency,
    Number(merged.betrag_original),
    exchange_rate,
    betrag_brutto_eur,
    netto,
    vorsteuer,
    merged.beleg_nr || null,
    merged.notiz || null,
    merged.lieferant?.trim() || null,
    merged.kreditor_konto?.trim() || null,
    id,
    tenantId
  );

  return db.prepare(`SELECT * FROM expenses WHERE id = ? AND tenant_id = ?`).get(id, tenantId);
}

/** Alle Belege (Ausgaben) mit Belegdatum im Kalenderjahr löschen. */
export function deleteExpensesByYear(year) {
  const y = Number(year);
  if (!Number.isInteger(y) || y < 2000 || y > 2100) {
    throw new Error('Jahr ungültig (2000–2100)');
  }
  const tenantId = getTenantId();
  const count = db
    .prepare(
      `
    SELECT COUNT(*) AS n FROM expenses
    WHERE tenant_id = ? AND datum IS NOT NULL AND TRIM(datum) != ''
      AND CAST(strftime('%Y', datum) AS INTEGER) = ?
  `
    )
    .get(tenantId, y).n;
  if (count > 0) {
    db.prepare(
      `
      DELETE FROM expenses
      WHERE tenant_id = ? AND datum IS NOT NULL AND TRIM(datum) != ''
        AND CAST(strftime('%Y', datum) AS INTEGER) = ?
    `
    ).run(tenantId, y);
  }
  return { year: y, deleted: count };
}
