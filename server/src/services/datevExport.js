import { db } from '../db.js';
import { getTenantId } from '../auth/context.js';
import { getDebitorKontoForKunde } from './customerMasterService.js';
import { loadDatevSettings } from './datevSettings.js';
import { round2 } from './pdfReportShared.js';

const COLS = [
  'Umsatz (ohne Soll/Haben-Kz)',
  'Soll/Haben-Kennzeichen',
  'WKZ Umsatz',
  'Kurs',
  'Basis-Umsatz',
  'WKZ Basis-Umsatz',
  'Konto',
  'Gegenkonto (ohne BU-Schlüssel)',
  'BU-Schlüssel',
  'Belegdatum',
  'Belegfeld 1',
  'Belegfeld 2',
  'Buchungstext',
  'Postensperre',
  'Diverse Adressnummer',
  'Geschäftspartnerbank',
  'Sachverhalt',
  'Zinssperre',
  'Beleglink'
];

function qField(v) {
  if (v == null || v === '') return '""';
  return `"${String(v).replace(/"/g, '""')}"`;
}

function fmtAmount(n) {
  return Number(n || 0).toFixed(2).replace('.', ',');
}

function fmtBelegdatum(iso) {
  const [y, m, d] = String(iso || '').split('-');
  if (!y || !m || !d) return '';
  return `${d.padStart(2, '0')}${m.padStart(2, '0')}${y}`;
}

function fmtTimestamp() {
  const n = new Date();
  const p = (x, len = 2) => String(x).padStart(len, '0');
  return `${n.getFullYear()}${p(n.getMonth() + 1)}${p(n.getDate())}${p(n.getHours())}${p(n.getMinutes())}${p(n.getSeconds())}${p(n.getMilliseconds(), 3)}`;
}

function taxAccounts(settings, taxCode, kind) {
  if (kind === 'ust') {
    if (taxCode === 'USt7') return { vat: settings.datev_konto_ust7, bu: settings.datev_bu_ust7 };
    return { vat: settings.datev_konto_ust19, bu: settings.datev_bu_ust19 };
  }
  if (kind === 'vorsteuer') {
    if (taxCode === 'VSt7') return { vat: settings.datev_konto_vst7, bu: settings.datev_bu_vst7 };
    return { vat: settings.datev_konto_vst19, bu: settings.datev_bu_vst19 };
  }
  return { vat: null, bu: '' };
}

function pushLine(rows, row) {
  rows.push({
    sortKey: `${row.datum}|${String(row.seq).padStart(8, '0')}`,
    cells: row.cells
  });
}

function lineCells({ amount, sh, konto, gegenkonto, bu, datum, beleg1, beleg2, text }) {
  return [
    fmtAmount(amount),
    sh,
    'EUR',
    '',
    '',
    '',
    konto,
    gegenkonto,
    bu || '',
    fmtBelegdatum(datum),
    beleg1 || '',
    beleg2 || '',
    text || '',
    '',
    '',
    '',
    '',
    '',
    ''
  ];
}

function addPaymentBooking(rows, seq, settings, ctx) {
  const { datum, bankKonto, erloesKonto, taxCode, taxKind, netto, ust, brutto, beleg1, text, debitorKonto } =
    ctx;
  const { vat: vatKonto, bu: buUst } = taxAccounts(settings, taxCode, taxKind);

  pushLine(rows, {
    datum,
    seq,
    cells: lineCells({
      amount: brutto,
      sh: 'S',
      konto: bankKonto,
      gegenkonto: erloesKonto,
      bu: '',
      datum,
      beleg1,
      beleg2: debitorKonto || '',
      text
    })
  });

  if (ust > 0.005 && vatKonto) {
    pushLine(rows, {
      datum,
      seq: seq + 0.01,
      cells: lineCells({
        amount: ust,
        sh: 'H',
        konto: vatKonto,
        gegenkonto: bankKonto,
        bu: buUst,
        datum,
        beleg1,
        text: `${text} (USt)`
      })
    });
    pushLine(rows, {
      datum,
      seq: seq + 0.02,
      cells: lineCells({
        amount: netto,
        sh: 'H',
        konto: erloesKonto,
        gegenkonto: bankKonto,
        bu: '',
        datum,
        beleg1,
        text
      })
    });
  } else {
    pushLine(rows, {
      datum,
      seq: seq + 0.01,
      cells: lineCells({
        amount: netto,
        sh: 'H',
        konto: erloesKonto,
        gegenkonto: bankKonto,
        bu: '',
        datum,
        beleg1,
        text
      })
    });
  }
}

function addExpenseBooking(rows, seq, settings, ctx) {
  const { datum, bankKonto, aufwandKonto, taxCode, taxKind, netto, vorsteuer, brutto, beleg1, text, kreditorKonto } =
    ctx;
  const { vat: vstKonto, bu: buVst } = taxAccounts(settings, taxCode, taxKind);

  if (vorsteuer > 0.005 && vstKonto) {
    pushLine(rows, {
      datum,
      seq,
      cells: lineCells({
        amount: netto,
        sh: 'S',
        konto: aufwandKonto,
        gegenkonto: kreditorKonto || bankKonto,
        bu: '',
        datum,
        beleg1,
        text
      })
    });
    pushLine(rows, {
      datum,
      seq: seq + 0.01,
      cells: lineCells({
        amount: vorsteuer,
        sh: 'S',
        konto: vstKonto,
        gegenkonto: bankKonto,
        bu: buVst,
        datum,
        beleg1,
        text: `${text} (VSt)`
      })
    });
    pushLine(rows, {
      datum,
      seq: seq + 0.02,
      cells: lineCells({
        amount: brutto,
        sh: 'H',
        konto: bankKonto,
        gegenkonto: aufwandKonto,
        bu: '',
        datum,
        beleg1,
        text
      })
    });
  } else {
    pushLine(rows, {
      datum,
      seq,
      cells: lineCells({
        amount: brutto,
        sh: 'S',
        konto: aufwandKonto,
        gegenkonto: kreditorKonto || bankKonto,
        bu: '',
        datum,
        beleg1,
        text
      })
    });
    pushLine(rows, {
      datum,
      seq: seq + 0.01,
      cells: lineCells({
        amount: brutto,
        sh: 'H',
        konto: bankKonto,
        gegenkonto: aufwandKonto,
        bu: '',
        datum,
        beleg1,
        text
      })
    });
  }
}

function buildExtfHeader(settings, from, to) {
  const wjBegin = `${from.slice(0, 4)}0101`;
  const created = fmtTimestamp();
  const fields = [
    'EXTF',
    '700',
    '21',
    'Buchungsstapel',
    '13',
    created,
    '',
    'RE',
    '',
    settings.datev_berater_nr,
    settings.datev_mandant_nr,
    wjBegin,
    '4',
    from.replace(/-/g, ''),
    to.replace(/-/g, ''),
    'Buchhaltung Export',
    '',
    '1',
    '0',
    '0',
    'EUR',
    '',
    '',
    '',
    settings.datev_skr || '03',
    '',
    '',
    '',
    ''
  ];
  return fields.map(qField).join(';');
}

/**
 * DATEV Buchungsstapel (EXTF 700) aus Zufluss/Abfluss-Daten (EÜR-konform).
 */
export function buildDatevBuchungsstapel({ from, to }) {
  if (!from || !to) throw new Error('from und to erforderlich');

  const tenantId = getTenantId();
  const settings = loadDatevSettings();
  const rows = [];
  let seq = 0;

  const payments = db
    .prepare(
      `
    SELECT
      p.id, p.datum, p.betrag_eur AS brutto,
      i.rechnungsnummer, i.kunde, i.account_code AS erloes_konto, i.tax_code, t.kind AS tax_kind,
      i.betrag_brutto_eur AS inv_brutto, i.betrag_netto_eur AS inv_netto, i.ust_eur AS inv_ust,
      b.account_code AS bank_konto
    FROM payments p
    JOIN invoices i ON i.id = p.invoice_id
    JOIN tax_codes t ON t.code = i.tax_code
    JOIN banks b ON b.id = p.bank_id
    WHERE p.tenant_id = ? AND p.datum >= ? AND p.datum <= ?
    ORDER BY p.datum, p.id
  `
    )
    .all(tenantId, from, to);

  for (const p of payments) {
    const ratio = p.inv_brutto > 0 ? p.brutto / p.inv_brutto : 1;
    addPaymentBooking(rows, seq++, settings, {
      datum: p.datum,
      bankKonto: p.bank_konto || '1200',
      erloesKonto: p.erloes_konto,
      taxCode: p.tax_code,
      taxKind: p.tax_kind,
      netto: round2(p.inv_netto * ratio),
      ust: round2(p.inv_ust * ratio),
      brutto: round2(p.brutto),
      beleg1: p.rechnungsnummer,
      text: `Zahlung ${p.kunde}`,
      debitorKonto: getDebitorKontoForKunde(p.kunde)
    });
  }

  const directs = db
    .prepare(
      `
    SELECT d.*, b.account_code AS bank_konto, t.kind AS tax_kind
    FROM direct_incomes d
    JOIN banks b ON b.id = d.bank_id
    JOIN tax_codes t ON t.code = d.tax_code
    WHERE d.tenant_id = ? AND d.datum >= ? AND d.datum <= ?
    ORDER BY d.datum, d.id
  `
    )
    .all(tenantId, from, to);

  for (const d of directs) {
    addPaymentBooking(rows, seq++, settings, {
      datum: d.datum,
      bankKonto: d.bank_konto || '1200',
      erloesKonto: d.account_code,
      taxCode: d.tax_code,
      taxKind: d.tax_kind,
      netto: d.betrag_netto_eur,
      ust: d.ust_eur,
      brutto: d.betrag_brutto_eur,
      beleg1: d.referenz || `DI-${d.id}`,
      text: d.bezeichnung,
      debitorKonto: null
    });
  }

  const expenses = db
    .prepare(
      `
    SELECT e.*, b.account_code AS bank_konto, t.kind AS tax_kind
    FROM expenses e
    JOIN banks b ON b.id = e.bank_id
    JOIN tax_codes t ON t.code = e.tax_code
    WHERE e.tenant_id = ? AND e.datum >= ? AND e.datum <= ?
    ORDER BY e.datum, e.id
  `
    )
    .all(tenantId, from, to);

  for (const e of expenses) {
    addExpenseBooking(rows, seq++, settings, {
      datum: e.datum,
      bankKonto: e.bank_konto || '1200',
      aufwandKonto: e.account_code,
      taxCode: e.tax_code,
      taxKind: e.tax_kind,
      netto: e.betrag_netto_eur,
      vorsteuer: e.vorsteuer_eur,
      brutto: e.betrag_brutto_eur,
      beleg1: e.beleg_nr || `B-${e.id}`,
      text: e.lieferant ? `${e.lieferant}: ${e.buchungstext}` : e.buchungstext,
      kreditorKonto: e.kreditor_konto
    });
  }

  rows.sort((a, b) => a.sortKey.localeCompare(b.sortKey));

  const lines = [buildExtfHeader(settings, from, to), COLS.map(qField).join(';')];
  for (const r of rows) {
    lines.push(r.cells.map(qField).join(';'));
  }

  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
