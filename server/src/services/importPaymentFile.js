import ExcelJS from 'exceljs';
import { db } from '../db.js';
import { getTenantId } from '../auth/context.js';
import { normalizeCurrency } from '../constants/currencies.js';
import { createQuickPayment } from './paymentService.js';
import { resolveBankId } from './importBank.js';
import { guessDelimiter, parseCsv } from './csvParseSimple.js';
import {
  headerRowToObjects,
  excelCellText,
  parseNumberDe,
  pickAndParseDate,
  pickField
} from './importFields.js';

function findInvoiceByBelegNr(belegNr) {
  const nr = String(belegNr || '').trim();
  if (!nr) throw new Error('Belegnummer / Rechnungsnummer fehlt');
  const inv = db
    .prepare(`SELECT * FROM invoices WHERE tenant_id = ? AND LOWER(TRIM(rechnungsnummer)) = LOWER(TRIM(?))`)
    .get(getTenantId(), nr);
  if (!inv) throw new Error(`Keine Rechnung mit Nummer „${nr}“ gefunden`);
  return inv;
}

async function xlsxSheetToObjects(buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.worksheets[0];
  if (!ws) throw new Error('Excel-Datei ohne Tabellenblatt');
  const matrices = [];
  ws.eachRow((row) => {
    const lastCol = row.lastCell ? row.lastCell.col : Math.max(row.cellCount || 10, 10);
    const arr = [];
    for (let c = 1; c <= lastCol; c++) {
      arr.push(excelCellText(row.getCell(c).value ?? ''));
    }
    while (arr.length && arr[arr.length - 1] === '') arr.pop();
    if (!arr.some((x) => x.trim())) return;
    matrices.push(arr);
  });
  if (matrices.length < 2) throw new Error('Mindestens Kopfzeile und eine Datenzeile nötig');
  return headerRowToObjects(matrices[0], matrices.slice(1));
}

async function csvToObjects(buffer) {
  const text = buffer.toString('utf8').replace(/^\uFEFF/, '');
  const delim = guessDelimiter(text);
  const matrix = parseCsv(text, delim);
  if (!matrix.length) throw new Error('CSV ist leer');
  const rows = matrix.slice(1).filter((r) => r.some((c) => String(c ?? '').trim() !== ''));
  return headerRowToObjects(matrix[0], rows);
}

/**
 * Zahlungsimport: Zuordnung zur Rechnung über Belegnummer (= rechnungsnummer).
 * Kopfzeile u. a.: beleg_nr|rechnungsnummer, zahlungsdatum|datum, bank|bank_id,
 * betrag (optional → Restbetrag), waehrung (optional → Rechnungswährung), notiz.
 */
export async function runPaymentImport(buffer, filename = '') {
  const lower = String(filename).toLowerCase();
  let objects;
  if (lower.endsWith('.csv')) objects = await csvToObjects(buffer);
  else if (lower.endsWith('.xlsx') || lower.endsWith('.xlsm')) objects = await xlsxSheetToObjects(buffer);
  else throw new Error('Bitte eine .csv- oder .xlsx-Datei auswählen');

  const headerLine = 1;
  const out = {
    imported: 0,
    errors: [],
    skipped: [],
    ids: []
  };

  for (let i = 0; i < objects.length; i++) {
    const row = objects[i];
    try {
      if (!Object.values(row).some((v) => String(v).trim())) continue;

      const belegNr = pickField(
        row,
        'beleg_nr',
        'belegnummer',
        'belegnummer_rechnung',
        'rechnungsnummer',
        'rechnung_nr',
        'invoice_no',
        'nr',
        'nummer'
      );
      const invoice = findInvoiceByBelegNr(belegNr);

      const datum = pickAndParseDate(
        row,
        'Zahlungsdatum',
        'zahlungsdatum',
        'zahlung_datum',
        'buchungsdatum',
        'datum',
        'date'
      );

      const bank_id = resolveBankId(
        pickField(row, 'bank', 'bank_name', 'kasse', 'konto_bank'),
        pickField(row, 'bank_id')
      );

      const betragRaw = pickField(row, 'betrag', 'brutto', 'betrag_original', 'amount', 'summe', 'zahlung');
      let betrag_original;
      if (betragRaw !== '') {
        betrag_original = parseNumberDe(betragRaw);
      }

      const currRaw = pickField(row, 'waehrung', 'währung', 'currency');
      const currency = currRaw ? normalizeCurrency(currRaw) : invoice.currency;

      const notiz = pickField(row, 'notiz', 'bemerkung', 'kommentar', 'verwendungszweck');

      const body = { datum, bank_id, currency, notiz: notiz || undefined };
      if (betrag_original != null) body.betrag_original = betrag_original;

      const { payment } = await createQuickPayment(invoice.id, body);
      out.imported++;
      out.ids.push(payment.id);
    } catch (e) {
      out.errors.push({
        zeile: i + headerLine + 1,
        message: e.message || String(e)
      });
    }
  }

  if (objects.length && out.imported === 0 && !out.errors.length) {
    out.skipped.push({ hinweis: 'Keine belastbare Datenzeile gefunden.' });
  }

  return out;
}

export const ZahlungenVorlageHeaders = [
  'beleg_nr',
  'zahlungsdatum',
  'bank',
  'betrag',
  'waehrung',
  'notiz'
];
