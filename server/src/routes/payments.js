import { Router } from 'express';
import multer from 'multer';
import { withTenantContext } from '../auth/middleware.js';
import { listPaymentYears } from '../services/filterYears.js';
import {
  runPaymentImport,
  ZahlungenVorlageHeaders
} from '../services/importPaymentFile.js';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }
});

router.get('/years', (req, res) => {
  res.json(listPaymentYears());
});

router.get('/import/vorlage.csv', (req, res) => {
  const delim = ';';
  const line =
    ZahlungenVorlageHeaders.join(delim) +
    '\nR2024-00017;15.01.2025;Geschäftskonto;500,00;EUR;Überweisung lt. Kontoauszug\n' +
    'R2024-00018;20.01.2025;Geschäftskonto;;EUR;Restzahlung (Betrag leer = offener Rest)\n';
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="zahlungen-import-vorlage.csv"');
  res.send('\ufeff' + line);
});

router.post('/import', upload.single('file'), withTenantContext, async (req, res) => {
  try {
    if (!req.file?.buffer) return res.status(400).json({ error: 'Datei fehlt (Feld „file“)' });
    const result = await runPaymentImport(req.file.buffer, req.file.originalname || '');
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message || String(err) });
  }
});

export default router;
