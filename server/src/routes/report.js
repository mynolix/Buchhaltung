import { Router } from 'express';
import { db } from '../db.js';
import { getTenantId } from '../auth/context.js';
import { buildEurReport } from '../services/eur.js';
import { listEurYears } from '../services/filterYears.js';
import { writeEurPdfStandard as writeEurPdf } from '../services/pdfReport.js';
import { writeEurXlsx, writeExpensesXlsx, writeInvoicesXlsx } from '../services/excelExport.js';
import { buildDatevBuchungsstapel } from '../services/datevExport.js';

const router = Router();

function parseVorlaeufig(query) {
  const v = query?.vorlaeufig;
  return v === '1' || v === 'true' || v === 'yes';
}

function attachReportMeta(report, req) {
  return { ...report, vorlaeufig: parseVorlaeufig(req.query) };
}

router.get('/years', (req, res) => {
  res.json(listEurYears());
});

// GET /api/report/eur?from=2026-01-01&to=2026-12-31
router.get('/eur', (req, res) => {
  const { from, to } = req.query;
  if (!from || !to) return res.status(400).json({ error: 'from und to (YYYY-MM-DD) erforderlich' });
  res.json(buildEurReport({ from, to }));
});

router.get('/eur.pdf', (req, res) => {
  const { from, to } = req.query;
  if (!from || !to) return res.status(400).json({ error: 'from und to (YYYY-MM-DD) erforderlich' });
  const report = attachReportMeta(buildEurReport({ from, to }), req);
  res.setHeader('Content-Type', 'application/pdf');
  const suffix = report.vorlaeufig ? '_vorlaeufig' : '';
  res.setHeader('Content-Disposition', `attachment; filename="EUER_${from}_${to}${suffix}.pdf"`);
  writeEurPdf(report, res);
});

router.get('/datev.csv', (req, res) => {
  const { from, to } = req.query;
  if (!from || !to) return res.status(400).json({ error: 'from und to (YYYY-MM-DD) erforderlich' });
  try {
    const csv = buildDatevBuchungsstapel({ from, to });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="EXTF_Buchungen_${from}_${to}.csv"`);
    res.send(csv);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.get('/eur.xlsx', async (req, res) => {
  const { from, to } = req.query;
  if (!from || !to) return res.status(400).json({ error: 'from und to (YYYY-MM-DD) erforderlich' });
  const report = attachReportMeta(buildEurReport({ from, to }), req);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  const suffix = report.vorlaeufig ? '_vorlaeufig' : '';
  res.setHeader('Content-Disposition', `attachment; filename="EUER_${from}_${to}${suffix}.xlsx"`);
  await writeEurXlsx(report, res);
});

router.get('/expenses.xlsx', async (req, res) => {
  const { from, to } = req.query;
  const where = ['e.tenant_id = ?'];
  const params = [getTenantId()];
  if (from) { where.push('e.datum >= ?'); params.push(from); }
  if (to)   { where.push('e.datum <= ?'); params.push(to); }
  const rows = db.prepare(`
    SELECT e.*, b.name AS bank_name, a.name AS account_name, t.label AS tax_label
    FROM expenses e
    JOIN banks b      ON b.id   = e.bank_id
    JOIN accounts a   ON a.code = e.account_code AND a.tenant_id = e.tenant_id
    JOIN tax_codes t  ON t.code = e.tax_code
    WHERE ${where.join(' AND ')}
    ORDER BY e.datum DESC, e.id DESC
  `).all(...params);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="Ausgaben${from?`_${from}`:''}${to?`_${to}`:''}.xlsx"`);
  await writeExpensesXlsx(rows, res);
});

router.get('/invoices.xlsx', async (req, res) => {
  const { from, to } = req.query;
  const where = ['i.tenant_id = ?'];
  const params = [getTenantId()];
  if (from) { where.push('i.rechnungsdatum >= ?'); params.push(from); }
  if (to)   { where.push('i.rechnungsdatum <= ?'); params.push(to); }
  const rows = db.prepare(`
    SELECT
      i.*,
      a.name AS account_name,
      t.label AS tax_label,
      COALESCE((SELECT SUM(p.betrag_eur) FROM payments p WHERE p.invoice_id = i.id), 0) AS gezahlt_eur,
      (i.betrag_brutto_eur - COALESCE((SELECT SUM(p.betrag_eur) FROM payments p WHERE p.invoice_id = i.id), 0)) AS offen_eur
    FROM invoices i
    JOIN accounts a   ON a.code = i.account_code AND a.tenant_id = i.tenant_id
    JOIN tax_codes t  ON t.code = i.tax_code
    WHERE ${where.join(' AND ')}
    ORDER BY i.rechnungsdatum DESC, i.id DESC
  `).all(...params);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="Einnahmen${from?`_${from}`:''}${to?`_${to}`:''}.xlsx"`);
  await writeInvoicesXlsx(rows, res);
});

export default router;
