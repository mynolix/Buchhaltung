import { Router } from 'express';
import multer from 'multer';
import { db } from '../db.js';
import { createExpense, updateExpense } from '../services/expenseService.js';
import {
  runExpenseImport,
  AusgabenVorlageHeaders
} from '../services/importExpenseFile.js';
import { listExpenseYears } from '../services/filterYears.js';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }
});

router.get('/years', (req, res) => {
  res.json(listExpenseYears());
});

router.get('/', (req, res) => {
  const { from, to, q } = req.query;
  const where = [];
  const params = [];
  if (from) {
    where.push('e.datum >= ?');
    params.push(from);
  }
  if (to) {
    where.push('e.datum <= ?');
    params.push(to);
  }
  if (q) {
    where.push('(e.buchungstext LIKE ? OR e.beleg_nr LIKE ?)');
    params.push(`%${q}%`, `%${q}%`);
  }
  const sql = `
    SELECT e.*, b.name AS bank_name, a.name AS account_name, t.label AS tax_label
    FROM expenses e
    JOIN banks b      ON b.id   = e.bank_id
    JOIN accounts a   ON a.code = e.account_code
    JOIN tax_codes t  ON t.code = e.tax_code
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY e.datum DESC, e.id DESC
  `;
  res.json(db.prepare(sql).all(...params));
});

router.get('/import/vorlage.csv', (req, res) => {
  const delim = ';';
  const line =
    AusgabenVorlageHeaders.join(delim) +
    '\n2026-01-15;R-INV-9001;Strom Januar;Geschäftskonto;4240;VSt19;EUR;129,99;Import-Beispiel\n' +
    '2026-01-20;AWS-01;Cloud Hosting;Geschäftskonto;4926;VSt19;USD;49,00;USD-Beispiel\n';
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="ausgaben-import-vorlage.csv"');
  res.send('\ufeff' + line);
});

router.post('/import', upload.single('file'), async (req, res) => {
  try {
    if (!req.file?.buffer) return res.status(400).json({ error: 'Datei fehlt (Feld „file“)' });
    const result = await runExpenseImport(req.file.buffer, req.file.originalname || '');
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message || String(err) });
  }
});

router.get('/:id(\\d+)', (req, res) => {
  const row = db.prepare(`SELECT * FROM expenses WHERE id = ?`).get(req.params.id);
  if (!row) return res.status(404).json({ error: 'nicht gefunden' });
  res.json(row);
});

router.post('/', async (req, res) => {
  try {
    const row = await createExpense({
      ...req.body,
      bank_id: Number(req.body.bank_id)
    });
    res.json(row);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.put('/:id(\\d+)', async (req, res) => {
  try {
    const row = await updateExpense(req.params.id, req.body);
    res.json(row);
  } catch (err) {
    if (err.status === 404) return res.status(404).json({ error: err.message });
    res.status(400).json({ error: err.message });
  }
});

router.delete('/:id(\\d+)', (req, res) => {
  db.prepare(`DELETE FROM expenses WHERE id = ?`).run(req.params.id);
  res.json({ ok: true });
});

export default router;
