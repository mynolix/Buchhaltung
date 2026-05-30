import { Router } from 'express';
import { db } from '../db.js';
import { getTenantId } from '../auth/context.js';

const router = Router();

router.get('/', (req, res) => {
  const rows = db.prepare(`SELECT key, value FROM settings WHERE tenant_id = ?`).all(getTenantId());
  const out = {};
  for (const r of rows) out[r.key] = r.value;
  res.json(out);
});

router.put('/', (req, res) => {
  const tenantId = getTenantId();
  const body = req.body || {};
  const stmt = db.prepare(`
    INSERT INTO settings (tenant_id, key, value) VALUES (?, ?, ?)
    ON CONFLICT(tenant_id, key) DO UPDATE SET value = excluded.value
  `);
  const tx = db.transaction((entries) => {
    for (const [k, v] of entries) stmt.run(tenantId, k, String(v ?? ''));
  });
  tx(Object.entries(body));
  res.json({ ok: true });
});

export default router;
