import ExcelJS from 'exceljs';
import { db } from '../db.js';
import { getTenantId } from '../auth/context.js';
import { createInvoice } from './invoiceService.js';
import { guessDelimiter, parseCsv } from './csvParseSimple.js';
import {
  headerRowToObjects,
  excelCellText,
  parseFlexibleDate,
  parseNumberDe,
  pickAndParseDate,
  pickField
} from './importFields.js';

function validateErloesKonto(code) {
  const acc = db
    .prepare(
      `SELECT code FROM accounts WHERE tenant_id = ? AND code = ? AND type = 'einnahme' AND active = 1`
    )
    .get(getTenantId(), code);
  if (!acc) throw new Error(`Sachkonto ${code} ist kein aktives Einnahmenkonto`);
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
 * Rechnungsimport: CSV oder .xlsx
 * Kopfzeile u. a.: rechnungsnummer, kunde, rechnungsdatum[, leistungsdatum], account_code|sachkonto,
 * tax_code (optional → USt19), waehrung, betrag, notiz.
 */
export async function runInvoiceImport(buffer, filename = '') {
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

      const rechnungsnummer = pickField(
        row,
        'rechnungsnummer',
        'rechnung_nr',
        'invoice_no',
        'nr',
        'nummer'
      );
      const kunde = pickField(row, 'kunde', 'kundenname', 'debitor');
      const rechnungsdatum = pickAndParseDate(
        row,
        'Rechnungsdatum',
        'rechnungsdatum',
        'belegdatum',
        'rechnungs_datum',
        'rechnungdatum',
        'invoice_date',
        'datum',
        'date'
      );
      const leist_raw = pickField(row, 'leistungsdatum', 'leistungs_datum', 'leistung');
      let leistungsdatum;
      try {
        leistungsdatum =
          String(leist_raw || '').trim() === '' ? undefined : parseFlexibleDate(leist_raw);
      } catch {
        throw new Error(`Leistungsdatum nicht lesbar: ${leist_raw}`);
      }

      let account_code = pickField(row, 'account_code', 'sachkonto', 'konto', 'kontonummer');
      if (!account_code) account_code = pickField(row, 'skr03');
      if (!account_code) throw new Error('account_code/Sachkonto fehlt');
      validateErloesKonto(account_code);

      let tax_code = pickField(row, 'tax_code', 'steuer_code', 'steuer');
      if (!tax_code) tax_code = 'USt19';

      const currRaw = pickField(row, 'waehrung', 'währung', 'currency');
      const currency = (currRaw || 'EUR').toUpperCase() === 'USD' ? 'USD' : 'EUR';

      const betrag_original = parseNumberDe(
        pickField(row, 'betrag', 'brutto', 'betrag_original', 'amount', 'summe')
      );
      const notiz = pickField(row, 'notiz', 'bemerkung', 'kommentar');

      if (!rechnungsnummer || !kunde)
        throw new Error('Rechnungsnummer und Kunde sind Pflichtfelder');

      const created = await createInvoice({
        rechnungsnummer,
        kunde,
        rechnungsdatum,
        leistungsdatum,
        account_code,
        tax_code,
        currency,
        betrag_original,
        notiz: notiz || undefined
      });

      out.imported++;
      out.ids.push(created.id);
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

export const RechnungenVorlageHeaders = [
  'rechnungsnummer',
  'kunde',
  'rechnungsdatum',
  'leistungsdatum',
  'account_code',
  'tax_code',
  'waehrung',
  'betrag',
  'notiz'
];
