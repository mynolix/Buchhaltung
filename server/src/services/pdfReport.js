import PDFDocument from 'pdfkit';
import {
  PAGE,
  BLACK,
  RULE,
  EUR,
  DATE,
  fmtDateTime,
  ensureSpace,
  gap,
  writeBlock,
  writeSingleLine,
  hrule,
  round2
} from './pdfReportShared.js';

/** Standard-PDF (Briefkopf, Tabellen, Ergebnisblock). */
export function writeEurPdfStandard(report, stream) {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 56, bottom: 56, left: PAGE.left, right: 595 - PAGE.right },
    bufferPages: true,
    info: {
      Title: `Einnahmenüberschussrechnung ${DATE(report.from)} – ${DATE(report.to)}`,
      Author: report.firma?.firma_name || 'Steuerpflichtiger'
    }
  });
  doc.pipe(stream);

  drawReportHeader(doc, report);

  drawSectionHeading(doc, '1. Betriebseinnahmen');
  drawTableHeader(doc, 'USt');
  for (const g of report.einnahmen) {
    drawTableRow(doc, [
      g.account_code,
      formatAccountLabel(g),
      EUR(g.netto),
      EUR(g.ust),
      EUR(g.brutto)
    ]);
  }
  drawSubtotalLine(doc, 'Summe Betriebseinnahmen', [
    EUR(report.summen.einnahmen_netto),
    EUR(report.summen.einnahmen_ust),
    EUR(report.summen.einnahmen_brutto)
  ]);

  gap(doc, 10);
  drawSectionHeading(doc, '2. Betriebsausgaben');
  drawTableHeader(doc, 'Vorsteuer');
  for (const g of report.ausgaben) {
    drawTableRow(doc, [
      g.account_code,
      formatAccountLabel(g),
      EUR(g.netto),
      EUR(g.vorsteuer),
      EUR(g.brutto)
    ]);
  }
  drawSubtotalLine(doc, 'Summe Betriebsausgaben', [
    EUR(report.summen.ausgaben_netto),
    EUR(report.summen.ausgaben_vorsteuer),
    EUR(report.summen.ausgaben_brutto)
  ]);

  gap(doc, 12);
  drawResultBlock(doc, report);

  gap(doc, 14);
  ensureSpace(doc, report.vorlaeufig ? 130 : 90);
  drawClosingNote(doc, report);

  addPageFooters(doc);
  doc.end();
}

function addPageFooters(doc) {
  const range = doc.bufferedPageRange();
  const created = fmtDateTime();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(i);
    const footerY = doc.page.height - doc.page.margins.bottom - 22;
    doc.font('Helvetica').fontSize(8).fillColor(BLACK);
    doc.text(`Seite ${i + 1} von ${range.count}`, PAGE.left, footerY, {
      width: PAGE.width,
      align: 'center',
      lineBreak: false
    });
    doc.text(`Erstellt am ${created}`, PAGE.left, footerY + 10, {
      width: PAGE.width,
      align: 'center',
      lineBreak: false
    });
  }
  doc.switchToPage(range.count - 1);
}

const SLATE = '#334155';
const SLATE_LIGHT = '#64748b';
const CARD_BG = '#f1f5f9';
const CARD_BORDER = '#cbd5e1';

/** Kopfbereich: Absender oben, darunter Titel-Karte (ohne Überlappung). */
function drawReportHeader(doc, report) {
  const firma = report.firma || {};
  let y = doc.page.margins.top;

  if (firma.firma_name) {
    doc.font('Helvetica-Bold').fontSize(11).fillColor('#0f172a');
    doc.text(firma.firma_name, PAGE.left, y, { width: PAGE.width, lineBreak: false });
    y += 15;
  }

  doc.font('Helvetica').fontSize(9).fillColor(SLATE);
  const addrLines = [
    firma.firma_strasse,
    firma.firma_plz_ort,
    firma.firma_steuernr ? `Steuernummer: ${firma.firma_steuernr}` : '',
    firma.firma_ustid ? `USt-IdNr.: ${firma.firma_ustid}` : ''
  ].filter(Boolean);

  for (const line of addrLines) {
    doc.text(line, PAGE.left, y, { width: PAGE.width * 0.62, lineBreak: false });
    y += 11;
  }

  y += 16;

  const cardPadX = 14;
  const cardPadY = 12;
  const innerW = PAGE.width - 2 * cardPadX;
  const titleLine = 'Einnahmenüberschussrechnung (EÜR)';
  const periodLine = `Berichtszeitraum: ${DATE(report.from)} bis ${DATE(report.to)}`;
  const legalLine =
    'Ermittlung nach § 4 Abs. 3 EStG · Bewertung nach Zufluss- und Abflussprinzip (§ 11 EStG)';

  doc.font('Helvetica-Bold').fontSize(15);
  const hTitle = doc.heightOfString(titleLine, { width: innerW });
  doc.font('Helvetica').fontSize(10);
  const hPeriod = doc.heightOfString(periodLine, { width: innerW });
  doc.fontSize(8);
  const hLegal = doc.heightOfString(legalLine, { width: innerW });
  const cardH = cardPadY * 2 + hTitle + 6 + hPeriod + 5 + hLegal;

  const cardY = y;
  doc.save();
  doc.roundedRect(PAGE.left, cardY, PAGE.width, cardH, 5).fill(CARD_BG);
  doc.roundedRect(PAGE.left, cardY, PAGE.width, cardH, 5).lineWidth(0.75).strokeColor(CARD_BORDER).stroke();
  doc.restore();

  let ty = cardY + cardPadY;
  doc.font('Helvetica-Bold').fontSize(15).fillColor('#0f172a');
  doc.text(titleLine, PAGE.left + cardPadX, ty, { width: innerW, align: 'center' });
  ty += hTitle + 6;

  doc.font('Helvetica').fontSize(10).fillColor(SLATE);
  doc.text(periodLine, PAGE.left + cardPadX, ty, { width: innerW, align: 'center' });
  ty += hPeriod + 5;

  doc.fontSize(8).fillColor(SLATE_LIGHT);
  doc.text(legalLine, PAGE.left + cardPadX, ty, { width: innerW, align: 'center' });

  doc.y = cardY + cardH + 16;
  hrule(doc, 0.5);
  gap(doc, 10);
}

/** Stempel im Unterschriftsbereich (rechts neben Hinweistext). */
function drawPreliminaryStampAt(doc, x, y) {
  const stampW = 140;
  const stampH = 44;
  const angle = (-11 * Math.PI) / 180;
  const amber = '#b45309';

  doc.save();
  doc.translate(x + stampW / 2, y + stampH / 2);
  doc.rotate(angle);

  doc.roundedRect(-stampW / 2, -stampH / 2, stampW, stampH, 4).fill('#fffbeb');
  doc.roundedRect(-stampW / 2, -stampH / 2, stampW, stampH, 4)
    .lineWidth(1.75)
    .dash(4, { space: 3 })
    .strokeColor(amber)
    .stroke();
  doc.undash();

  doc.font('Helvetica-Bold').fontSize(9).fillColor(amber);
  doc.text('VORLÄUFIGES', -stampW / 2, -stampH / 2 + 11, { width: stampW, align: 'center', lineBreak: false });
  doc.fontSize(10).text('ERGEBNIS', -stampW / 2, -stampH / 2 + 23, {
    width: stampW,
    align: 'center',
    lineBreak: false
  });

  doc.restore();
}

function drawSectionHeading(doc, text) {
  ensureSpace(doc, 28);
  doc.font('Helvetica-Bold').fontSize(11).fillColor(BLACK);
  writeBlock(doc, text, { afterGap: 8 });
}

function drawTableHeader(doc, thirdCol) {
  const y = doc.y;
  const cols = colPositions();
  const headerH = 16;

  doc.save();
  doc.rect(PAGE.left, y - 2, PAGE.width, headerH).fill('#e2e8f0');
  doc.restore();

  doc.font('Helvetica-Bold').fontSize(9).fillColor('#0f172a');
  doc.text('Konto', cols.konto, y, { width: cols.kontoW, lineBreak: false });
  doc.text('Bezeichnung', cols.name, y, { width: cols.nameW, lineBreak: false });
  doc.text('Betrag netto', cols.netto, y, { width: cols.amtW, align: 'right', lineBreak: false });
  doc.text(thirdCol, cols.third, y, { width: cols.amtW, align: 'right', lineBreak: false });
  doc.text('Betrag brutto', cols.brutto, y, { width: cols.amtW, align: 'right', lineBreak: false });

  doc.y = y + 14;
  hrule(doc, 0.75);
  doc.font('Helvetica').fontSize(9).fillColor(BLACK);
}

function drawTableRow(doc, cells) {
  const cols = colPositions();
  doc.font('Helvetica').fontSize(9).fillColor(BLACK);

  const nameH = doc.heightOfString(String(cells[1]), { width: cols.nameW });
  const rowH = Math.max(14, nameH + 4);
  ensureSpace(doc, rowH + 10);

  const y = doc.y;

  writeSingleLine(doc, cells[0], cols.konto, y, { width: cols.kontoW });
  doc.text(String(cells[1]), cols.name, y, { width: cols.nameW });
  writeSingleLine(doc, cells[2], cols.netto, y, { width: cols.amtW, align: 'right' });
  writeSingleLine(doc, cells[3], cols.third, y, { width: cols.amtW, align: 'right' });
  writeSingleLine(doc, cells[4], cols.brutto, y, { width: cols.amtW, align: 'right' });

  doc.y = y + rowH;
  doc
    .moveTo(PAGE.left, doc.y)
    .lineTo(PAGE.right, doc.y)
    .lineWidth(0.25)
    .strokeColor(RULE)
    .stroke();
  gap(doc, 5);
}

function drawSubtotalLine(doc, label, amounts) {
  const y = doc.y + 4;
  const cols = colPositions();

  doc
    .moveTo(PAGE.left, y)
    .lineTo(PAGE.right, y)
    .lineWidth(0.5)
    .strokeColor(RULE)
    .stroke();

  doc.font('Helvetica-Bold').fontSize(9).fillColor(BLACK);
  const ty = y + 5;
  doc.text(label, cols.name, ty, { width: cols.nameW, lineBreak: false });
  doc.text(amounts[0], cols.netto, ty, { width: cols.amtW, align: 'right', lineBreak: false });
  doc.text(amounts[1], cols.third, ty, { width: cols.amtW, align: 'right', lineBreak: false });
  doc.text(amounts[2], cols.brutto, ty, { width: cols.amtW, align: 'right', lineBreak: false });

  doc.y = ty + 16;
  doc.font('Helvetica').fontSize(9);
}

function drawResultBlock(doc, report) {
  const s = report.summen;
  const profit = s.gewinn;
  const saldoBrutto = s.saldo_brutto ?? round2(s.einnahmen_brutto - s.ausgaben_brutto);

  ensureSpace(doc, 200);
  doc.font('Helvetica-Bold').fontSize(11).fillColor(BLACK);
  writeBlock(doc, '3. Ergebnis der EÜR', { afterGap: 10 });

  const headY = doc.y;
  doc.rect(PAGE.left, headY, PAGE.width, 32).lineWidth(0.75).strokeColor(RULE).stroke();
  const headLabel =
    profit >= 0 ? 'Gewinn (Überschuss) — netto' : 'Verlust (Fehlbetrag) — netto';
  doc.font('Helvetica-Bold').fontSize(10).text(headLabel, PAGE.left + 8, headY + 10, {
    width: 300,
    lineBreak: false
  });
  doc.fontSize(12).text(EUR(profit), PAGE.right - 130, headY + 8, {
    width: 120,
    align: 'right',
    lineBreak: false
  });
  doc.y = headY + 38;
  doc.font('Helvetica').fontSize(9);

  drawResultSubheading(doc, 'Ermittlung (Netto) — maßgeblich für die Einkommensteuer');
  drawCalcRow(doc, 'Betriebseinnahmen netto', s.einnahmen_netto);
  drawCalcRow(doc, 'abzüglich Betriebsausgaben netto', -s.ausgaben_netto);
  drawCalcRow(
    doc,
    profit >= 0 ? '= Gewinn (Überschuss) netto' : '= Verlust (Fehlbetrag) netto',
    profit,
    { bold: true }
  );

  gap(doc, 10);
  drawResultSubheading(doc, 'Bruttoberechnung (Zahlungsfluss)');
  drawCalcRow(doc, 'Betriebseinnahmen brutto', s.einnahmen_brutto);
  drawCalcRow(doc, 'abzüglich Betriebsausgaben brutto', -s.ausgaben_brutto);
  drawCalcRow(doc, '= Saldo brutto', saldoBrutto, { bold: true });
  gap(doc, 4);
  doc.fontSize(8).text(
    'Brutto = Netto zuzüglich USt auf Einnahmen bzw. abzüglich Vorsteuer auf Ausgaben (tatsächlicher Geldfluss inkl. Steuer).',
    PAGE.left,
    doc.y,
    { width: PAGE.width }
  );

  gap(doc, 10);
  drawResultSubheading(doc, 'Steueranteile (Umsatzsteuer)');
  drawCalcRow(doc, 'Umsatzsteuer (USt) auf Betriebseinnahmen', s.einnahmen_ust);
  drawCalcRow(doc, 'abzüglich abziehbare Vorsteuer auf Ausgaben', -s.ausgaben_vorsteuer);
  const ustLabel =
    s.ust_zahllast >= 0 ? '= USt-Zahllast (an das Finanzamt)' : '= USt-Erstattungsanspruch';
  drawCalcRow(doc, ustLabel, s.ust_zahllast, { bold: true });
  gap(doc, 4);
  doc.fontSize(8).text(
    'Die USt-Zahllast dient der Kontrolle der Umsatzsteuer-Voranmeldung. Für die Einkommensteuer gilt das Nettoergebnis.',
    PAGE.left,
    doc.y,
    { width: PAGE.width }
  );
}

function drawResultSubheading(doc, text) {
  ensureSpace(doc, 40);
  gap(doc, 8);
  doc.font('Helvetica-Bold').fontSize(9).fillColor(BLACK);
  writeBlock(doc, text, { afterGap: 12 });
  doc.font('Helvetica').fontSize(9);
}

function drawCalcRow(doc, label, amount, { bold = false } = {}) {
  ensureSpace(doc, 22);
  if (bold) {
    const ly = doc.y;
    doc.moveTo(PAGE.left, ly).lineTo(PAGE.right, ly).lineWidth(0.25).strokeColor(RULE).stroke();
    doc.y = ly + 6;
  }

  const rowY = doc.y;
  const indent = label.startsWith('abzüglich') || label.startsWith('= ') ? 14 : 0;
  const labelW = PAGE.right - 130 - (PAGE.left + indent);
  doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9);

  const labelH = doc.heightOfString(label, { width: labelW });
  const rowH = Math.max(14, labelH + 3);

  doc.text(label, PAGE.left + indent, rowY, { width: labelW });
  writeSingleLine(doc, EUR(amount), PAGE.right - 120, rowY, { width: 120, align: 'right' });

  doc.y = rowY + rowH;
  gap(doc, 3);
  doc.font('Helvetica').fontSize(9);
}

function drawClosingNote(doc, report) {
  gap(doc, 6);
  hrule(doc, 0.5);
  gap(doc, 14);

  const blockTop = doc.y;
  const noteW = report.vorlaeufig ? PAGE.width - 168 : PAGE.width;

  if (report.vorlaeufig) {
    drawPreliminaryStampAt(doc, PAGE.right - 148, blockTop);
  }

  doc.font('Helvetica').fontSize(8).fillColor(SLATE);
  const note =
    'Dieses Dokument wurde maschinell erstellt und dient als Nachweis der erfassten Betriebseinnahmen und -ausgaben. ' +
    'Für die steuerliche Veranlagung ist die vom Steuerpflichtigen unterzeichnete Fassung maßgeblich, sofern eine solche vorgelegt wird.';
  doc.text(note, PAGE.left, blockTop, { width: noteW, align: 'justify' });
  const noteH = doc.heightOfString(note, { width: noteW });

  let sigY = blockTop + noteH + 20;
  if (report.vorlaeufig) {
    sigY = Math.max(sigY, blockTop + 52);
  }

  doc.y = sigY;
  doc.font('Helvetica').fontSize(9).fillColor(BLACK);
  doc.text('Ort, Datum: _________________________________', PAGE.left, doc.y, { lineBreak: false });
  gap(doc, 22);
  doc.text('Unterschrift Steuerpflichtiger: _________________________________', PAGE.left, doc.y, {
    lineBreak: false
  });
  gap(doc, 8);
}

function formatAccountLabel(g) {
  if (!g.tax_label) return g.account_name;
  return `${g.account_name} (${g.tax_label})`;
}

function colPositions() {
  return {
    konto: PAGE.left,
    kontoW: 44,
    name: PAGE.left + 48,
    nameW: 198,
    netto: PAGE.left + 252,
    third: PAGE.left + 332,
    brutto: PAGE.left + 412,
    amtW: 68
  };
}

export { writeEurPdfStandard as writeEurPdf };
