import ExcelJS from 'exceljs';
import { db } from '../db.js';
import { getTenantId } from '../auth/context.js';
import { normalizeCurrency } from '../constants/currencies.js';
import { createExpense } from './expenseService.js';
import { guessDelimiter, parseCsv } from './csvParseSimple.js';
import {
  headerRowToObjects,
  excelCellText,
  parseNumberDe,
  pickAndParseDate,
  pickField
} from './importFields.js';
import { resolveBankId } from './importBank.js';

function validateAusgabenKonto(code) {
  const acc = db
    .prepare(
      `SELECT code FROM accounts WHERE tenant_id = ? AND code = ? AND type = 'ausgabe' AND active = 1`
    )
    .get(getTenantId(), code);
  if (!acc) throw new Error(`Sachkonto ${code} ist kein aktives Ausgabenkonto`);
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
  const header = matrices[0];
  return headerRowToObjects(header, matrices.slice(1));
}

async function csvToObjects(buffer) {
  const text = buffer.toString('utf8').replace(/^\uFEFF/, '');
  const delim = guessDelimiter(text);
  const matrix = parseCsv(text, delim);
  if (!matrix.length) throw new Error('CSV ist leer');
  const header = matrix[0];
  const rows = matrix.slice(1).filter((r) => r.some((c) => String(c ?? '').trim() !== ''));
  return headerRowToObjects(header, rows);
}

/**
 * Ausgaben-Import: CSV oder Excel (.xlsx).
 * Kopfzeile (Synonyme): datum, buchungstext, bank|bank_name|kasse oder bank_id, account_code|sachkonto|konto,
 * tax_code|steuer (optional → VSt19), waehrung (optional EUR), betrag|brutto, beleg_nr, notiz.
 */
export async function runExpenseImport(buffer, filename = '') {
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

      const datum = pickAndParseDate(
        row,
        'Belegdatum',
        'datum',
        'belegdatum',
        'buchungsdatum',
        'date',
        'valuta'
      );
      const buchungstext = pickField(
        row,
        'buchungstext',
        'beschreibung',
        'text',
        'verwendungszweck',
        'verwendung'
      );
      const bank_name = pickField(row, 'bank', 'bankname', 'kasse', 'bank_name');
      const bank_id = pickField(row, 'bank_id', 'bankid');
      const bid = resolveBankId(bank_name, bank_id);
      let account_code = pickField(row, 'account_code', 'sachkonto', 'konto', 'kontonummer');
      if (!account_code) account_code = pickField(row, 'skr03'); // Fallback
      if (!account_code) throw new Error('Sachkonto fehlt (account_code)');
      validateAusgabenKonto(account_code);
      let tax_code = pickField(row, 'tax_code', 'steuer_code', 'steuercode', 'mwst_code');
      if (!tax_code) tax_code = 'VSt19';
      const currRaw = pickField(row, 'waehrung', 'währung', 'currency');
      const currency = normalizeCurrency(currRaw || 'EUR');
      const betrag_original = parseNumberDe(
        pickField(row, 'betrag', 'brutto', 'betrag_original', 'betrag_brutto', 'amount', 'summe')
      );
      const beleg_nr = pickField(row, 'beleg_nr', 'beleg', 'belegnummer');
      const notiz = pickField(row, 'notiz', 'bemerkung', 'kommentar');

      const created = await createExpense({
        datum,
        buchungstext,
        bank_id: bid,
        account_code,
        tax_code,
        currency,
        betrag_original,
        beleg_nr: beleg_nr || undefined,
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
    out.skipped.push({
      hinweis: 'Keine belastbare Datenzeile (alle leer?).'
    });
  }

  return out;
}

export const AusgabenVorlageHeaders =
  // Semikolon = typisch für deutschsprachiges Excel
  ['datum', 'beleg_nr', 'buchungstext', 'bank', 'account_code', 'tax_code', 'waehrung', 'betrag', 'notiz'];
