import { Router } from 'express';
import multer from 'multer';
import { db } from '../db.js';
import { getTenantId } from '../auth/context.js';
import { withTenantContext } from '../auth/middleware.js';
import { toEur } from '../services/exchangeRate.js';
import { createInvoice, updateInvoice } from '../services/invoiceService.js';
import {
  listOpenInvoices,
  openInvoicesSummary,
  createQuickPayment
} from '../services/paymentService.js';
import {
  runInvoiceImport,
  RechnungenVorlageHeaders
} from '../services/importInvoiceFile.js';
import { listInvoiceYears } from '../services/filterYears.js';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }
});

router.get('/years', (req, res) => {
  res.json(listInvoiceYears());
});

router.get('/', (req, res) => {
  const { from, to, q } = req.query;
  const where = ['i.tenant_id = ?'];
  const params = [getTenantId()];
  if (from) {
    where.push('i.rechnungsdatum >= ?');
    params.push(from);
  }
  if (to) {
    where.push('i.rechnungsdatum <= ?');
    params.push(to);
  }
  if (q) {
    where.push('(i.kunde LIKE ? OR i.rechnungsnummer LIKE ?)');
    params.push(`%${q}%`, `%${q}%`);
  }
  const sql = `
    SELECT
      i.*,
      a.name AS account_name,
      t.label AS tax_label,
      COALESCE((SELECT SUM(p.betrag_eur) FROM payments p WHERE p.invoice_id = i.id), 0) AS gezahlt_eur,
      (i.betrag_brutto_eur - COALESCE((SELECT SUM(p.betrag_eur) FROM payments p WHERE p.invoice_id = i.id), 0)) AS offen_eur
    FROM invoices i
    JOIN accounts a   ON a.code = i.account_code AND a.tenant_id = i.tenant_id
    JOIN tax_codes t  ON t.code = i.tax_code
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY i.rechnungsdatum DESC, i.id DESC
  `;
  res.json(db.prepare(sql).all(...params));
});

router.get('/import/vorlage.csv', (req, res) => {
  const delim = ';';
  const line =
    RechnungenVorlageHeaders.join(delim) +
    '\nR-2026-001;Muster GmbH;2026-02-01;;8400;USt19;EUR;238,00;Aus Excel exportiert\n';
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="rechnungen-import-vorlage.csv"');
  res.send('\ufeff' + line);
});

router.get('/open/summary', (req, res) => {
  res.json(openInvoicesSummary());
});

router.get('/open', (req, res) => {
  const { q, from, to } = req.query;
  res.json(listOpenInvoices({ q, from, to }));
});

router.post('/import', upload.single('file'), withTenantContext, async (req, res) => {
  try {
    if (!req.file?.buffer) return res.status(400).json({ error: 'Datei fehlt (Feld „file“)' });
    const result = await runInvoiceImport(req.file.buffer, req.file.originalname || '');
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message || String(err) });
  }
});

router.get('/:id(\\d+)', (req, res) => {
  const tenantId = getTenantId();
  const inv = db
    .prepare(`SELECT * FROM invoices WHERE id = ? AND tenant_id = ?`)
    .get(req.params.id, tenantId);
  if (!inv) return res.status(404).json({ error: 'nicht gefunden' });
  const payments = db
    .prepare(`
    SELECT p.*, b.name AS bank_name FROM payments p
    JOIN banks b ON b.id = p.bank_id
    WHERE p.invoice_id = ? AND p.tenant_id = ? ORDER BY p.datum
  `)
    .all(req.params.id, tenantId);
  res.json({ ...inv, payments });
});

router.post('/', async (req, res) => {
  try {
    const row = await createInvoice(req.body);
    res.json(row);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.put('/:id(\\d+)', async (req, res) => {
  try {
    const row = await updateInvoice(req.params.id, req.body);
    res.json(row);
  } catch (err) {
    if (err.status === 404) return res.status(404).json({ error: err.message });
    res.status(400).json({ error: err.message });
  }
});

router.delete('/:id(\\d+)', (req, res) => {
  db.prepare(`DELETE FROM invoices WHERE id = ? AND tenant_id = ?`).run(req.params.id, getTenantId());
  res.json({ ok: true });
});

router.post('/:id(\\d+)/payments/quick', async (req, res) => {
  try {
    const result = await createQuickPayment(req.params.id, req.body);
    res.json(result);
  } catch (err) {
    if (err.status === 404) return res.status(404).json({ error: err.message });
    res.status(400).json({ error: err.message });
  }
});

router.post('/:id(\\d+)/payments', async (req, res) => {
  try {
    const tenantId = getTenantId();
    const invoice = db
      .prepare(`SELECT * FROM invoices WHERE id = ? AND tenant_id = ?`)
      .get(req.params.id, tenantId);
    if (!invoice) return res.status(404).json({ error: 'Rechnung nicht gefunden' });

    const { datum, bank_id, currency = 'EUR', betrag_original, notiz } = req.body;
    if (!datum || !bank_id || betrag_original == null) {
      return res.status(400).json({ error: 'datum, bank_id, betrag_original erforderlich' });
    }

    const { rate: exchange_rate, betrag_eur } = await toEur(datum, currency, Number(betrag_original));

    const info = db
      .prepare(`
      INSERT INTO payments (tenant_id, invoice_id, datum, bank_id, currency, betrag_original, exchange_rate, betrag_eur, notiz)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
      .run(
        tenantId,
        req.params.id,
        datum,
        bank_id,
        currency,
        Number(betrag_original),
        exchange_rate,
        betrag_eur,
        notiz || null
      );

    res.json(db.prepare(`SELECT * FROM payments WHERE id = ? AND tenant_id = ?`).get(info.lastInsertRowid, tenantId));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.delete('/:id(\\d+)/payments/:paymentId(\\d+)', (req, res) => {
  db.prepare(`DELETE FROM payments WHERE id = ? AND invoice_id = ? AND tenant_id = ?`).run(
    req.params.paymentId,
    req.params.id,
    getTenantId()
  );
  res.json({ ok: true });
});

export default router;
