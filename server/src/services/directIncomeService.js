import { db } from '../db.js';
import { getTenantId } from '../auth/context.js';
import { normalizeCurrency } from '../constants/currencies.js';
import { toEur, round2 } from './exchangeRate.js';

function validateEinnahmeKonto(code) {
  const acc = db
    .prepare(
      `SELECT code FROM accounts WHERE tenant_id = ? AND code = ? AND type = 'einnahme' AND active = 1`
    )
    .get(getTenantId(), code);
  if (!acc) throw new Error(`Sachkonto ${code} ist kein aktives Einnahmenkonto`);
}

export async function createDirectIncome(payload) {
  const {
    datum,
    bezeichnung,
    referenz,
    bank_id,
    account_code,
    tax_code,
    currency: currencyRaw = 'EUR',
    betrag_original,
    notiz
  } = payload;

  if (!datum || !bezeichnung || !bank_id || !account_code || !tax_code || betrag_original == null) {
    throw new Error('datum, bezeichnung, bank_id, account_code, tax_code, betrag_original erforderlich');
  }

  validateEinnahmeKonto(account_code);
  const currency = normalizeCurrency(currencyRaw);
  const tax = db.prepare(`SELECT rate, kind FROM tax_codes WHERE code = ?`).get(tax_code);
  if (!tax) throw new Error(`Unbekannter Steuercode: ${tax_code}`);

  const { rate: exchange_rate, betrag_eur: betrag_brutto_eur } = await toEur(
    datum,
    currency,
    Number(betrag_original)
  );

  const isUst = tax.kind === 'ust';
  const netto = isUst ? round2(betrag_brutto_eur / (1 + tax.rate)) : betrag_brutto_eur;
  const ust = isUst ? round2(betrag_brutto_eur - netto) : 0;

  const tenantId = getTenantId();
  const info = db
    .prepare(
      `
    INSERT INTO direct_incomes
      (tenant_id, datum, bezeichnung, referenz, bank_id, account_code, tax_code, currency, betrag_original,
       exchange_rate, betrag_brutto_eur, betrag_netto_eur, ust_eur, notiz)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `
    )
    .run(
      tenantId,
      datum,
      bezeichnung,
      referenz || null,
      Number(bank_id),
      account_code,
      tax_code,
      currency,
      Number(betrag_original),
      exchange_rate,
      betrag_brutto_eur,
      netto,
      ust,
      notiz || null
    );

  return db.prepare(`SELECT * FROM direct_incomes WHERE id = ? AND tenant_id = ?`).get(info.lastInsertRowid, tenantId);
}

export function listDirectIncomes({ from, to, q } = {}) {
  const where = ['d.tenant_id = ?'];
  const params = [getTenantId()];
  if (from) {
    where.push('d.datum >= ?');
    params.push(from);
  }
  if (to) {
    where.push('d.datum <= ?');
    params.push(to);
  }
  if (q) {
    where.push('(d.bezeichnung LIKE ? OR d.referenz LIKE ?)');
    params.push(`%${q}%`, `%${q}%`);
  }
  return db
    .prepare(
      `
    SELECT d.*, b.name AS bank_name, a.name AS account_name, t.label AS tax_label
    FROM direct_incomes d
    JOIN banks b ON b.id = d.bank_id
    JOIN accounts a ON a.code = d.account_code AND a.tenant_id = d.tenant_id
    JOIN tax_codes t ON t.code = d.tax_code
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY d.datum DESC, d.id DESC
  `
    )
    .all(...params);
}

/** Zeilen für EÜR-Gruppierung (kompatibel zu payment-Einnahmen). */
export function listDirectIncomesForEur(from, to) {
  return db
    .prepare(
      `
    SELECT
      d.account_code,
      a.name AS account_name,
      d.tax_code,
      t.label AS tax_label,
      t.rate AS tax_rate,
      t.kind AS tax_kind,
      d.datum AS zahlungsdatum,
      d.betrag_brutto_eur AS zahlung_brutto,
      d.betrag_netto_eur AS zahlung_netto,
      d.ust_eur AS zahlung_ust,
      d.bezeichnung,
      d.referenz
    FROM direct_incomes d
    JOIN accounts a ON a.code = d.account_code AND a.tenant_id = d.tenant_id
    JOIN tax_codes t ON t.code = d.tax_code
    WHERE d.tenant_id = ? AND d.datum >= ? AND d.datum <= ?
    ORDER BY d.datum, d.id
  `
    )
    .all(getTenantId(), from, to);
}

export function deleteDirectIncome(id) {
  const info = db.prepare(`DELETE FROM direct_incomes WHERE id = ? AND tenant_id = ?`).run(id, getTenantId());
  if (!info.changes) throw Object.assign(new Error('nicht gefunden'), { status: 404 });
  return { ok: true };
}
