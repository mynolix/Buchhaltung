import ExcelJS from 'exceljs';
import { db } from '../db.js';
import { getTenantId } from '../auth/context.js';
import { normalizeCurrency } from '../constants/currencies.js';
import { createExpense } from './expenseService.js';
import { createDirectIncome } from './directIncomeService.js';
import { createQuickPayment } from './paymentService.js';
import { resolveBankId } from './importBank.js';
import {
  excelCellText,
  headerRowToObjects,
  parseNumberDe,
  pickAndParseDate,
  pickField,
  normalizeHeader
} from './importFields.js';

const INVOICE_NR_RE = /\b(R20\d{2}-\d+)\b/i;

export const GirostarVorlageHeaders = [
  'Richtung',
  'datum',
  'beleg_nr',
  'Empfänger/Sender',
  'buchungstext',
  'bank',
  'account_code',
  'tax_code',
  'waehrung',
  'betrag',
  'notiz'
];

function normalizePersonName(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]/g, '');
}

function namesRoughlyMatch(a, b) {
  const na = normalizePersonName(a);
  const nb = normalizePersonName(b);
  if (!na || !nb) return true;
  return na === nb || na.includes(nb) || nb.includes(na);
}

/** Rechnungsnummer aus einem Feld lesen (exakt oder eingebettet, z. B. R2024-00018). */
function invoiceNrFromField(raw) {
  const t = String(raw || '').trim();
  if (!t) return null;
  if (/^R20\d{2}-\d+$/i.test(t)) return t.toUpperCase();
  const m = t.match(INVOICE_NR_RE);
  return m ? m[1].toUpperCase() : null;
}

/**
 * beleg_nr gesetzt → nur dort prüfen (kein Fallback auf buchungstext).
 * beleg_nr leer → Rechnungsnr. aus buchungstext.
 */
function extractInvoiceNr(belegNr, buchungstext) {
  const b = String(belegNr || '').trim();
  if (b) {
    const nr = invoiceNrFromField(b);
    if (!nr) {
      throw new Error(
        `beleg_nr „${b}" enthält keine erkennbare Rechnungsnummer (z. B. R2024-00018). Buchungstext wird ignoriert, solange beleg_nr gefüllt ist.`
      );
    }
    return nr;
  }
  return invoiceNrFromField(buchungstext) || '';
}

function findInvoiceByNr(nr) {
  const inv = db
    .prepare(`SELECT * FROM invoices WHERE tenant_id = ? AND LOWER(TRIM(rechnungsnummer)) = LOWER(TRIM(?))`)
    .get(getTenantId(), nr);
  if (!inv) throw new Error(`Keine Rechnung mit Nummer „${nr}“ gefunden`);
  return inv;
}

function parseDirection(row) {
  const d = pickField(row, 'richtung', 'direction', 'in_out', 'typ', 'art').toUpperCase();
  if (d === 'IN' || d === 'EINGANG' || d === 'GUTSCHRIFT' || d === 'CREDIT') return 'IN';
  if (d === 'OUT' || d === 'AUSGANG' || d === 'LASTSCHRIFT' || d === 'DEBIT') return 'OUT';
  throw new Error(`Richtung unbekannt („${d || 'leer'}“ — erwartet IN oder OUT)`);
}

function resolveTaxCode(raw, direction) {
  const t = String(raw || '').trim();
  if (t) {
    const hit = db.prepare(`SELECT code FROM tax_codes WHERE code = ? AND active = 1`).get(t);
    if (hit) return t;
    throw new Error(`Unbekannter Steuercode: ${t}`);
  }
  return direction === 'OUT' ? 'VSt19' : 'USt19';
}

function parseAmountSigned(raw) {
  const n = parseNumberDe(raw);
  return n;
}

function sheetHasGirostarHeader(ws) {
  const row = ws.getRow(1);
  const headers = [];
  for (let c = 1; c <= 15; c++) headers.push(normalizeHeader(excelCellText(row.getCell(c).value)));
  return headers.some((h) => h === 'richtung' || h === 'direction');
}

function sheetToObjects(ws) {
  const matrices = [];
  ws.eachRow((row) => {
    const lastCol = row.lastCell ? row.lastCell.col : Math.max(row.cellCount || 12, 12);
    const arr = [];
    for (let c = 1; c <= lastCol; c++) {
      arr.push(excelCellText(row.getCell(c).value ?? ''));
    }
    while (arr.length && arr[arr.length - 1] === '') arr.pop();
    if (!arr.some((x) => String(x).trim())) return;
    matrices.push(arr);
  });
  if (matrices.length < 2) return { objects: [], headerLine: 1 };
  return { objects: headerRowToObjects(matrices[0], matrices.slice(1)), headerLine: 1 };
}

async function xlsxToGirostarObjects(buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  let best = null;
  let bestCount = 0;
  for (const ws of wb.worksheets) {
    if (!sheetHasGirostarHeader(ws)) continue;
    const { objects } = sheetToObjects(ws);
    if (objects.length > bestCount) {
      bestCount = objects.length;
      best = { sheetName: ws.name, objects };
    }
  }
  if (!best?.objects?.length) {
    throw new Error(
      'Kein passendes Tabellenblatt gefunden (Kopfzeile mit „Richtung“ und Spalten wie datum, bank, betrag).'
    );
  }
  return best;
}

function emptyResult() {
  return {
    sheetName: null,
    dryRun: false,
    payments: { imported: 0, ids: [], preview: [] },
    directIncomes: { imported: 0, ids: [], preview: [] },
    expenses: { imported: 0, ids: [], preview: [] },
    errors: [],
    warnings: [],
    skipped: []
  };
}

/**
 * Girostar Kontobewegungen-Import (Excel .xlsx).
 * IN + Rechnungsnr. → Zahlungseingang; IN ohne Rechnung → Umsatz ohne Rechnung;
 * OUT → Belegerfassung. Währungskurs am datum.
 */
export async function runGirostarImport(buffer, filename = '', options = {}) {
  const { dryRun = false, defaultOutAccountCode = null } = options;
  const lower = String(filename).toLowerCase();
  if (!lower.endsWith('.xlsx') && !lower.endsWith('.xlsm')) {
    throw new Error('Girostar erwartet eine Excel-Datei (.xlsx)');
  }

  const { sheetName, objects } = await xlsxToGirostarObjects(buffer);
  const out = emptyResult();
  out.sheetName = sheetName;
  out.dryRun = dryRun;

  for (let i = 0; i < objects.length; i++) {
    const row = objects[i];
    const zeile = i + 2;
    try {
      if (!Object.values(row).some((v) => String(v).trim())) continue;

      const direction = parseDirection(row);
      const datum = pickAndParseDate(row, 'Datum', 'datum', 'buchungsdatum', 'zahlungsdatum', 'date');
      const sender = pickField(
        row,
        'empfaenger_sender',
        'empfanger_sender',
        'empfaenger/sender',
        'sender',
        'empfaenger',
        'empfänger',
        'kunde'
      );
      const buchungstext = pickField(row, 'buchungstext', 'beschreibung', 'verwendungszweck', 'text');
      const bank_id = resolveBankId(pickField(row, 'bank', 'bank_name', 'konto'), pickField(row, 'bank_id'));
      const currRaw = pickField(row, 'waehrung', 'währung', 'currency');
      const currency = normalizeCurrency(currRaw || 'EUR');
      const notiz = pickField(row, 'notiz', 'bemerkung', 'kommentar') || undefined;

      let betrag = parseAmountSigned(pickField(row, 'betrag', 'amount', 'summe', 'brutto'));
      if (direction === 'OUT' && betrag < 0) betrag = Math.abs(betrag);
      if (direction === 'IN' && betrag < 0) betrag = Math.abs(betrag);
      if (betrag <= 0) throw new Error('Betrag muss größer als 0 sein');

      if (direction === 'IN') {
        const invoiceNr = extractInvoiceNr(
          pickField(row, 'beleg_nr', 'belegnummer', 'rechnungsnummer'),
          buchungstext
        );

        if (invoiceNr) {
          const invoice = findInvoiceByNr(invoiceNr);
          if (sender && !namesRoughlyMatch(invoice.kunde, sender)) {
            out.warnings.push({
              zeile,
              message: `Kunde „${sender}" weicht von Rechnung „${invoice.kunde}" (${invoiceNr}) ab — Zahlung wird trotzdem gebucht.`
            });
          }
          const preview = {
            zeile,
            typ: 'zahlung',
            rechnungsnummer: invoiceNr,
            kunde: invoice.kunde,
            datum,
            betrag,
            currency,
            bank_id
          };
          out.payments.preview.push(preview);
          if (!dryRun) {
            const { payment } = await createQuickPayment(invoice.id, {
              datum,
              bank_id,
              currency,
              betrag_original: betrag,
              notiz: notiz || `Girostar: ${sender || invoiceNr}`
            });
            out.payments.imported++;
            out.payments.ids.push(payment.id);
          }
        } else {
          let account_code = pickField(row, 'account_code', 'sachkonto', 'konto', 'erloeskonto');
          if (!account_code) account_code = '8400';
          const tax_code = resolveTaxCode(pickField(row, 'tax_code', 'steuer'), 'IN');
          const bezeichnung = sender || buchungstext || 'Zufluss ohne Rechnung';
          const preview = {
            zeile,
            typ: 'zufluss_ohne_rechnung',
            bezeichnung,
            datum,
            betrag,
            currency,
            account_code,
            tax_code
          };
          out.directIncomes.preview.push(preview);
          if (!dryRun) {
            const created = await createDirectIncome({
              datum,
              bezeichnung,
              referenz: buchungstext || null,
              bank_id,
              account_code,
              tax_code,
              currency,
              betrag_original: betrag,
              notiz: notiz || undefined
            });
            out.directIncomes.imported++;
            out.directIncomes.ids.push(created.id);
          }
        }
      } else {
        let account_code = pickField(row, 'account_code', 'sachkonto', 'konto');
        if (!account_code) account_code = String(defaultOutAccountCode || '').trim();
        if (!account_code) {
          throw new Error(
            'Sachkonto (account_code) fehlt für OUT — in Excel ergänzen oder Standard-Ausgabenkonto im Assistenten wählen'
          );
        }
        const tax_code = resolveTaxCode(pickField(row, 'tax_code', 'steuer'), 'OUT');
        const text =
          buchungstext ||
          (sender ? `${sender}${notiz ? ` — ${notiz}` : ''}` : '') ||
          'Kontobewegung';
        const preview = {
          zeile,
          typ: 'beleg',
          buchungstext: text,
          lieferant: sender || null,
          datum,
          betrag,
          currency,
          account_code,
          tax_code
        };
        out.expenses.preview.push(preview);
        if (!dryRun) {
          const created = await createExpense({
            datum,
            buchungstext: text,
            bank_id,
            account_code,
            tax_code,
            currency,
            betrag_original: betrag,
            beleg_nr: pickField(row, 'beleg_nr', 'beleg') || undefined,
            notiz: notiz || undefined,
            lieferant: sender || undefined
          });
          out.expenses.imported++;
          out.expenses.ids.push(created.id);
        }
      }
    } catch (e) {
      out.errors.push({ zeile, message: e.message || String(e) });
    }
  }

  const totalImported =
    out.payments.imported + out.directIncomes.imported + out.expenses.imported;
  const totalErrors = out.errors.length;

  if (objects.length && totalImported === 0 && totalErrors === 0 && !dryRun) {
    out.skipped.push({ hinweis: 'Keine verarbeitbaren Zeilen.' });
  }

  out.summary = {
    zeilen: objects.length,
    zahlungen: dryRun ? out.payments.preview.length : out.payments.imported,
    zufluesse: dryRun ? out.directIncomes.preview.length : out.directIncomes.imported,
    belege: dryRun ? out.expenses.preview.length : out.expenses.imported,
    fehler: totalErrors,
    warnungen: out.warnings.length
  };

  return out;
}
