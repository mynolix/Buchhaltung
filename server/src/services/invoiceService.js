import { db } from '../db.js';
import { getTenantId } from '../auth/context.js';
import { toEur, round2 } from './exchangeRate.js';

export async function createInvoice(payload) {
  const {
    rechnungsnummer,
    kunde,
    rechnungsdatum,
    leistungsdatum,
    account_code,
    tax_code,
    currency = 'EUR',
    betrag_original,
    notiz
  } = payload;

  if (
    !rechnungsnummer ||
    !kunde ||
    !rechnungsdatum ||
    !account_code ||
    !tax_code ||
    betrag_original == null ||
    Number.isNaN(Number(betrag_original))
  ) {
    throw new Error(
      'rechnungsnummer, kunde, rechnungsdatum, account_code, tax_code, betrag_original erforderlich'
    );
  }

  const tax = db.prepare(`SELECT rate, kind FROM tax_codes WHERE code = ?`).get(tax_code);
  if (!tax) throw new Error(`Unbekannter Steuercode: ${tax_code}`);

  const { rate: exchange_rate, betrag_eur: betrag_brutto_eur } = await toEur(
    rechnungsdatum,
    currency,
    Number(betrag_original)
  );

  const isUst = tax.kind === 'ust';
  const netto = isUst ? round2(betrag_brutto_eur / (1 + tax.rate)) : betrag_brutto_eur;
  const ust = isUst ? round2(betrag_brutto_eur - netto) : 0;

  const tenantId = getTenantId();
  const info = db.prepare(`
    INSERT INTO invoices
      (tenant_id, rechnungsnummer, kunde, rechnungsdatum, leistungsdatum, account_code, tax_code,
       currency, betrag_original, exchange_rate, betrag_brutto_eur, betrag_netto_eur, ust_eur, notiz)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    tenantId,
    rechnungsnummer,
    kunde,
    rechnungsdatum,
    leistungsdatum || null,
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

  return db.prepare(`SELECT * FROM invoices WHERE id = ? AND tenant_id = ?`).get(info.lastInsertRowid, tenantId);
}

export async function updateInvoice(id, payload) {
  const tenantId = getTenantId();
  const existing = db.prepare(`SELECT * FROM invoices WHERE id = ? AND tenant_id = ?`).get(id, tenantId);
  if (!existing) throw Object.assign(new Error('nicht gefunden'), { status: 404 });

  const merged = { ...existing, ...payload };
  const tax = db.prepare(`SELECT rate, kind FROM tax_codes WHERE code = ?`).get(merged.tax_code);
  if (!tax) throw new Error('Unbekannter Steuercode');

  const { rate: exchange_rate, betrag_eur: betrag_brutto_eur } = await toEur(
    merged.rechnungsdatum,
    merged.currency,
    Number(merged.betrag_original)
  );
  const isUst = tax.kind === 'ust';
  const netto = isUst ? round2(betrag_brutto_eur / (1 + tax.rate)) : betrag_brutto_eur;
  const ust = isUst ? round2(betrag_brutto_eur - netto) : 0;

  db.prepare(`
    UPDATE invoices SET
      rechnungsnummer = ?, kunde = ?, rechnungsdatum = ?, leistungsdatum = ?,
      account_code = ?, tax_code = ?, currency = ?, betrag_original = ?,
      exchange_rate = ?, betrag_brutto_eur = ?, betrag_netto_eur = ?, ust_eur = ?, notiz = ?
    WHERE id = ? AND tenant_id = ?
  `).run(
    merged.rechnungsnummer,
    merged.kunde,
    merged.rechnungsdatum,
    merged.leistungsdatum || null,
    merged.account_code,
    merged.tax_code,
    merged.currency,
    Number(merged.betrag_original),
    exchange_rate,
    betrag_brutto_eur,
    netto,
    ust,
    merged.notiz || null,
    id,
    tenantId
  );

  return db.prepare(`SELECT * FROM invoices WHERE id = ? AND tenant_id = ?`).get(id, tenantId);
}
