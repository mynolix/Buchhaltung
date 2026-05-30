import { Router } from 'express';
import multer from 'multer';
import { withTenantContext } from '../auth/middleware.js';
import { runGirostarImport, GirostarVorlageHeaders } from '../services/girostarImportService.js';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 }
});

router.get('/vorlage.csv', (req, res) => {
  const delim = ';';
  const example =
    'IN;08.01.2025;R2024-00018;Diana Audi-Kalinka;IT-Leistungen;N26;8400;USt19;EUR;285,60;\n' +
    'IN;10.01.2025;;Digistore24 GmbH;Digistore Provision;N26;8400;USt19;EUR;62,87;\n' +
    'OUT;15.01.2025;;IONOS;Hosting Januar;Wise;4926;VSt19;USD;10,00;\n';
  const line = GirostarVorlageHeaders.join(delim) + '\n' + example;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="girostar-vorlage.csv"');
  res.send('\ufeff' + line);
});

router.post('/preview', upload.single('file'), withTenantContext, async (req, res) => {
  try {
    if (!req.file?.buffer) return res.status(400).json({ error: 'Datei fehlt (Feld „file“)' });
    const defaultOutAccountCode = req.body?.defaultOutAccountCode || req.query?.defaultOutAccountCode || '';
    const result = await runGirostarImport(req.file.buffer, req.file.originalname || '', {
      dryRun: true,
      defaultOutAccountCode
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message || String(err) });
  }
});

router.post('/import', upload.single('file'), withTenantContext, async (req, res) => {
  try {
    if (!req.file?.buffer) return res.status(400).json({ error: 'Datei fehlt (Feld „file“)' });
    const defaultOutAccountCode = req.body?.defaultOutAccountCode || req.query?.defaultOutAccountCode || '';
    const result = await runGirostarImport(req.file.buffer, req.file.originalname || '', {
      dryRun: false,
      defaultOutAccountCode
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message || String(err) });
  }
});

export default router;
