import { Router } from 'express';
import { db } from '../db.js';

const router = Router();

router.get('/', (req, res) => {
  const rows = db.prepare(`SELECT code, label, rate, kind, active FROM tax_codes WHERE active = 1 ORDER BY kind, rate DESC`).all();
  res.json(rows);
});

export default router;
