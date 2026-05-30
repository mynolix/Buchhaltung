import { Router } from 'express';
import { db } from '../db.js';
import { getTenantId } from '../auth/context.js';

const router = Router();

/** SKR03: Anzeige und Dropdowns nach Kontonummer (aufsteigend). */
const ACCOUNT_ORDER = `ORDER BY CAST(code AS INTEGER) ASC, code ASC`;

function sortForAccountCode(code, explicitSort) {
  const n = parseInt(String(code).trim(), 10);
  if (Number.isFinite(n)) return n;
  const s = Number(explicitSort);
  return Number.isFinite(s) ? s : 999;
}

router.get('/', (req, res) => {
  const tenantId = getTenantId();
  const rows = db.prepare(`
    SELECT code, name, type, sort, active FROM accounts
    WHERE tenant_id = ? AND active = 1 ${ACCOUNT_ORDER}
  `).all(tenantId);
  res.json(rows);
});

router.post('/', (req, res) => {
  const tenantId = getTenantId();
  const { code: rawCode, name: rawName, type, sort: sortBody } = req.body;
  const code = String(rawCode || '').trim();
  const name = String(rawName || '').trim();
  const sortVal = sortForAccountCode(code, sortBody);
  if (!code || !name || !['einnahme', 'ausgabe', 'bestand'].includes(type)) {
    return res.status(400).json({ error: 'code, name und type (einnahme|ausgabe|bestand) erforderlich' });
  }
  const existing = db
    .prepare(`SELECT active FROM accounts WHERE tenant_id = ? AND code = ?`)
    .get(tenantId, code);
  if (existing && existing.active === 1) {
    return res.status(400).json({ error: `Konto ${code} ist bereits aktiv` });
  }
  try {
    db.prepare(`
      INSERT INTO accounts (tenant_id, code, name, type, sort, active) VALUES (?, ?, ?, ?, ?, 1)
      ON CONFLICT(tenant_id, code) DO UPDATE SET
        name = excluded.name,
        type = excluded.type,
        sort = excluded.sort,
        active = 1
    `).run(tenantId, code, name, type, sortVal);
    res.json({ code, name, type, sort: sortVal });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.put('/:code', (req, res) => {
  const tenantId = getTenantId();
  const codeParam = decodeURIComponent(String(req.params.code || '')).trim();
  const row = db
    .prepare(`SELECT * FROM accounts WHERE tenant_id = ? AND code = ?`)
    .get(tenantId, codeParam);
  if (!row) return res.status(404).json({ error: 'Konto nicht gefunden' });
  if (!row.active) return res.status(404).json({ error: 'Konto ist nicht aktiv' });

  let name =
    req.body?.name !== undefined ? String(req.body.name).trim() : String(row.name ?? '').trim();
  const typeRaw = req.body?.type !== undefined ? req.body.type : row.type;
  const sortVal =
    req.body?.sort !== undefined ? Number(req.body.sort) : Number(row.sort ?? 999);

  if (!name) return res.status(400).json({ error: 'Name darf nicht leer sein' });
  if (!['einnahme', 'ausgabe', 'bestand'].includes(typeRaw)) {
    return res.status(400).json({ error: 'type muss einnahme|ausgabe|bestand sein' });
  }
  if (!Number.isFinite(sortVal)) return res.status(400).json({ error: 'sort muss eine Zahl sein' });

  db.prepare(`UPDATE accounts SET name = ?, type = ?, sort = ? WHERE tenant_id = ? AND code = ?`).run(
    name,
    typeRaw,
    sortVal,
    tenantId,
    codeParam
  );
  res.json({ code: codeParam, name, type: typeRaw, sort: sortVal });
});

router.delete('/:code', (req, res) => {
  const tenantId = getTenantId();
  db.prepare(`UPDATE accounts SET active = 0 WHERE tenant_id = ? AND code = ?`).run(
    tenantId,
    req.params.code
  );
  res.json({ ok: true });
});

export default router;
