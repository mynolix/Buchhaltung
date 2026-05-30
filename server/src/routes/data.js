import { Router } from 'express';
import multer from 'multer';
import { requireOwnerOrAdmin, withTenantContext } from '../auth/middleware.js';
import { exportTenantData, importTenantData } from '../services/dataTransfer.js';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 }
});

/** Vollständiger Datenexport des aktuellen Mandanten als JSON-Download. */
router.get('/export', (req, res) => {
  const payload = exportTenantData();
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="buchhaltung-export-${stamp}.json"`
  );
  res.send(JSON.stringify(payload, null, 2));
});

/**
 * Import einer Export-Datei in den aktuellen Mandanten.
 * Achtung: ersetzt die vorhandenen Daten des Mandanten (Restore). Nur Inhaber/Admin.
 */
router.post('/import', requireOwnerOrAdmin, upload.single('file'), withTenantContext, (req, res) => {
  try {
    let json;
    if (req.file?.buffer) {
      json = JSON.parse(req.file.buffer.toString('utf-8'));
    } else if (req.body && req.body.format) {
      json = req.body;
    } else {
      return res.status(400).json({ error: 'Keine Importdatei (Feld „file“) gefunden.' });
    }
    const counts = importTenantData(json, { replace: true });
    res.json({ ok: true, imported: counts });
  } catch (err) {
    res.status(400).json({ error: err.message || String(err) });
  }
});

export default router;
