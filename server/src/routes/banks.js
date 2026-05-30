import { Router } from 'express';
import { db } from '../db.js';
import { getTenantId } from '../auth/context.js';

const router = Router();

router.get('/', (req, res) => {
  const rows = db
    .prepare(`SELECT id, name, account_code, active FROM banks WHERE tenant_id = ? AND active = 1 ORDER BY name`)
    .all(getTenantId());
  res.json(rows);
});

router.post('/', (req, res) => {
  const tenantId = getTenantId();
  const rawName = String(req.body?.name || '').trim();
  const account_code = req.body?.account_code ? String(req.body.account_code).trim() : null;
  if (!rawName) return res.status(400).json({ error: 'name erforderlich' });
  try {
    const inactive = db.prepare(
      `SELECT id FROM banks WHERE tenant_id = ? AND name = ? AND active = 0 ORDER BY id DESC LIMIT 1`
    ).get(tenantId, rawName);
    if (inactive) {
      db.prepare(`UPDATE banks SET active = 1, account_code = ? WHERE id = ? AND tenant_id = ?`).run(
        account_code || null,
        inactive.id,
        tenantId
      );
      return res.json({ id: inactive.id, name: rawName, account_code, reactivated: true });
    }
    const info = db.prepare(`INSERT INTO banks (tenant_id, name, account_code) VALUES (?, ?, ?)`).run(
      tenantId,
      rawName,
      account_code || null
    );
    res.json({ id: info.lastInsertRowid, name: rawName, account_code });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.delete('/:id', (req, res) => {
  db.prepare(`UPDATE banks SET active = 0 WHERE id = ? AND tenant_id = ?`).run(req.params.id, getTenantId());
  res.json({ ok: true });
});

export default router;
