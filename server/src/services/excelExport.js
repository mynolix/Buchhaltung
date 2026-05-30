import ExcelJS from 'exceljs';
import { db } from '../db.js';
import { getTenantId } from '../auth/context.js';

const moneyFormat = '#,##0.00 €';
const rateFormat = '0.0000';
const dateFormat = 'DD.MM.YYYY';

export async function writeExpensesXlsx(rows, stream) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Buchhaltung';
  wb.created = new Date();
  const ws = wb.addWorksheet('Ausgaben');

  ws.columns = [
    { header: 'Datum',          key: 'datum',             width: 12 },
    { header: 'Beleg-Nr.',      key: 'beleg_nr',          width: 12 },
    { header: 'Buchungstext',   key: 'buchungstext',      width: 40 },
    { header: 'Bank/Kasse',     key: 'bank_name',         width: 20 },
    { header: 'Sachkonto',      key: 'account_code',      width: 10 },
    { header: 'Konto-Bezeichn.', key: 'account_name',     width: 30 },
    { header: 'Steuer',         key: 'tax_label',         width: 16 },
    { header: 'Währung',        key: 'currency',          width: 8 },
    { header: 'Original',       key: 'betrag_original',   width: 12 },
    { header: 'Kurs',           key: 'exchange_rate',     width: 10 },
    { header: 'Brutto EUR',     key: 'betrag_brutto_eur', width: 14 },
    { header: 'Netto EUR',      key: 'betrag_netto_eur',  width: 14 },
    { header: 'Vorsteuer EUR',  key: 'vorsteuer_eur',     width: 14 },
    { header: 'Notiz',          key: 'notiz',             width: 30 }
  ];

  styleHeader(ws.getRow(1));

  for (const r of rows) {
    ws.addRow({
      ...r,
      datum: new Date(r.datum)
    });
  }
  formatMoneyCols(ws, ['betrag_original', 'betrag_brutto_eur', 'betrag_netto_eur', 'vorsteuer_eur']);
  ws.getColumn('exchange_rate').numFmt = rateFormat;
  ws.getColumn('datum').numFmt = dateFormat;

  // Summenzeile
  const lastRow = ws.lastRow.number;
  const sumRow = ws.addRow({
    buchungstext: 'Summen',
    betrag_brutto_eur: { formula: `SUM(K2:K${lastRow})` },
    betrag_netto_eur:  { formula: `SUM(L2:L${lastRow})` },
    vorsteuer_eur:     { formula: `SUM(M2:M${lastRow})` }
  });
  sumRow.font = { bold: true };
  ['K','L','M'].forEach((c) => { ws.getCell(`${c}${sumRow.number}`).numFmt = moneyFormat; });

  ws.views = [{ state: 'frozen', ySplit: 1 }];
  ws.autoFilter = { from: 'A1', to: `N1` };

  await wb.xlsx.write(stream);
  stream.end();
}

export async function writeInvoicesXlsx(rows, stream) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Buchhaltung';
  wb.created = new Date();

  // Sheet 1: Rechnungen
  const ws = wb.addWorksheet('Rechnungen');
  ws.columns = [
    { header: 'Rechnung-Nr.',   key: 'rechnungsnummer',   width: 16 },
    { header: 'Datum',          key: 'rechnungsdatum',    width: 12 },
    { header: 'Leistungsdatum', key: 'leistungsdatum',    width: 14 },
    { header: 'Kunde',          key: 'kunde',             width: 28 },
    { header: 'Sachkonto',      key: 'account_code',      width: 10 },
    { header: 'Konto-Bezeichn.', key: 'account_name',     width: 28 },
    { header: 'Steuer',         key: 'tax_label',         width: 16 },
    { header: 'Währung',        key: 'currency',          width: 8 },
    { header: 'Original',       key: 'betrag_original',   width: 12 },
    { header: 'Kurs',           key: 'exchange_rate',     width: 10 },
    { header: 'Brutto EUR',     key: 'betrag_brutto_eur', width: 14 },
    { header: 'Netto EUR',      key: 'betrag_netto_eur',  width: 14 },
    { header: 'USt EUR',        key: 'ust_eur',           width: 12 },
    { header: 'Gezahlt EUR',    key: 'gezahlt_eur',       width: 14 },
    { header: 'Offen EUR',      key: 'offen_eur',         width: 14 },
    { header: 'Notiz',          key: 'notiz',             width: 30 }
  ];
  styleHeader(ws.getRow(1));

  for (const r of rows) {
    ws.addRow({
      ...r,
      rechnungsdatum:  new Date(r.rechnungsdatum),
      leistungsdatum:  r.leistungsdatum ? new Date(r.leistungsdatum) : null
    });
  }
  formatMoneyCols(ws, ['betrag_original','betrag_brutto_eur','betrag_netto_eur','ust_eur','gezahlt_eur','offen_eur']);
  ws.getColumn('exchange_rate').numFmt = rateFormat;
  ws.getColumn('rechnungsdatum').numFmt = dateFormat;
  ws.getColumn('leistungsdatum').numFmt = dateFormat;
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  ws.autoFilter = { from: 'A1', to: 'P1' };

  // Sheet 2: Zahlungen
  const ws2 = wb.addWorksheet('Zahlungen');
  ws2.columns = [
    { header: 'Rechnung-Nr.',   key: 'rechnungsnummer', width: 16 },
    { header: 'Kunde',          key: 'kunde',           width: 28 },
    { header: 'Zahlungsdatum',  key: 'datum',           width: 14 },
    { header: 'Bank/Kasse',     key: 'bank_name',       width: 20 },
    { header: 'Währung',        key: 'currency',        width: 8 },
    { header: 'Original',       key: 'betrag_original', width: 12 },
    { header: 'Kurs',           key: 'exchange_rate',   width: 10 },
    { header: 'Betrag EUR',     key: 'betrag_eur',      width: 14 },
    { header: 'Notiz',          key: 'notiz',           width: 30 }
  ];
  styleHeader(ws2.getRow(1));

  const payments = db.prepare(`
    SELECT p.*, i.rechnungsnummer, i.kunde, b.name AS bank_name
    FROM payments p
    JOIN invoices i ON i.id = p.invoice_id
    JOIN banks b    ON b.id = p.bank_id
    WHERE p.tenant_id = ?
    ORDER BY p.datum DESC
  `).all(getTenantId());
  for (const p of payments) {
    ws2.addRow({ ...p, datum: new Date(p.datum) });
  }
  formatMoneyCols(ws2, ['betrag_original', 'betrag_eur']);
  ws2.getColumn('exchange_rate').numFmt = rateFormat;
  ws2.getColumn('datum').numFmt = dateFormat;
  ws2.views = [{ state: 'frozen', ySplit: 1 }];
  ws2.autoFilter = { from: 'A1', to: 'I1' };

  await wb.xlsx.write(stream);
  stream.end();
}

export async function writeEurXlsx(report, stream) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Buchhaltung';

  const ws = wb.addWorksheet('EÜR');
  ws.mergeCells('A1:E1');
  ws.getCell('A1').value = `Einnahmenüberschussrechnung   ${report.from} – ${report.to}`;
  ws.getCell('A1').font = { bold: true, size: 14 };
  ws.getRow(1).height = 22;

  if (report.vorlaeufig) {
    ws.mergeCells('A2:E2');
    ws.getCell('A2').value = 'VORLÄUFIGES ERGEBNIS';
    ws.getCell('A2').font = { bold: true, size: 11, color: { argb: 'FFB45309' } };
    ws.getCell('A2').alignment = { horizontal: 'right' };
  }

  let row = report.vorlaeufig ? 4 : 3;
  ws.getCell(`A${row}`).value = '1. Betriebseinnahmen';
  ws.getCell(`A${row}`).font = { bold: true, size: 12 };
  row++;
  ws.getRow(row).values = ['Konto', 'Bezeichnung', 'Netto', 'USt', 'Brutto'];
  styleHeader(ws.getRow(row));
  row++;

  for (const g of report.einnahmen) {
    ws.getRow(row).values = [g.account_code, `${g.account_name} (${g.tax_label})`, g.netto, g.ust, g.brutto];
    moneyRow(ws.getRow(row), ['C','D','E']);
    row++;
  }
  ws.getRow(row).values = ['', 'Summe Betriebseinnahmen', report.summen.einnahmen_netto, report.summen.einnahmen_ust, report.summen.einnahmen_brutto];
  ws.getRow(row).font = { bold: true };
  moneyRow(ws.getRow(row), ['C','D','E']);
  row += 2;

  ws.getCell(`A${row}`).value = '2. Betriebsausgaben';
  ws.getCell(`A${row}`).font = { bold: true, size: 12 };
  row++;
  ws.getRow(row).values = ['Konto', 'Bezeichnung', 'Netto', 'Vorsteuer', 'Brutto'];
  styleHeader(ws.getRow(row));
  row++;
  for (const g of report.ausgaben) {
    ws.getRow(row).values = [g.account_code, `${g.account_name} (${g.tax_label})`, g.netto, g.vorsteuer, g.brutto];
    moneyRow(ws.getRow(row), ['C','D','E']);
    row++;
  }
  ws.getRow(row).values = ['', 'Summe Betriebsausgaben', report.summen.ausgaben_netto, report.summen.ausgaben_vorsteuer, report.summen.ausgaben_brutto];
  ws.getRow(row).font = { bold: true };
  moneyRow(ws.getRow(row), ['C','D','E']);
  row += 2;

  ws.getCell(`B${row}`).value = report.summen.gewinn >= 0 ? 'GEWINN' : 'VERLUST';
  ws.getCell(`E${row}`).value = report.summen.gewinn;
  ws.getCell(`E${row}`).numFmt = moneyFormat;
  ws.getRow(row).font = { bold: true, size: 13 };
  row += 2;

  ws.getCell(`B${row}`).value = 'USt-Zahllast / Erstattung';
  ws.getCell(`E${row}`).value = report.summen.ust_zahllast;
  ws.getCell(`E${row}`).numFmt = moneyFormat;

  ws.getColumn('A').width = 10;
  ws.getColumn('B').width = 40;
  ws.getColumn('C').width = 16;
  ws.getColumn('D').width = 16;
  ws.getColumn('E').width = 16;

  await wb.xlsx.write(stream);
  stream.end();
}

function styleHeader(row) {
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  row.alignment = { vertical: 'middle' };
  row.height = 18;
}
function formatMoneyCols(ws, keys) {
  for (const k of keys) ws.getColumn(k).numFmt = moneyFormat;
}
function moneyRow(row, letters) {
  for (const l of letters) row.getCell(l).numFmt = moneyFormat;
}
