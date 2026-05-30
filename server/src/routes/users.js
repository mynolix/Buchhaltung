import { Router } from 'express';
import { requireOwnerOrAdmin } from '../auth/middleware.js';
import { getTenantId, getUser, isAdmin } from '../auth/context.js';
import {
  listUsers,
  createUser,
  setUserActive,
  deleteUser,
  getUser as getUserById
} from '../services/tenantService.js';

const router = Router();

/** Benutzer des eigenen Mandanten (Admins dürfen via ?tenant_id auch andere sehen). */
router.get('/', (req, res) => {
  const tenantId = isAdmin() && req.query.tenant_id ? Number(req.query.tenant_id) : getTenantId();
  res.json(listUsers(tenantId));
});

router.post('/', requireOwnerOrAdmin, (req, res) => {
  try {
    const { email, password, name, role } = req.body || {};
    const tenantId =
      isAdmin() && req.body?.tenant_id ? Number(req.body.tenant_id) : getTenantId();
    const user = createUser({ tenantId, email, password, name, role: role || 'member' });
    res.json(user);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.patch('/:id(\\d+)/active', requireOwnerOrAdmin, (req, res) => {
  const target = getUserById(Number(req.params.id));
  if (!target) return res.status(404).json({ error: 'Benutzer nicht gefunden' });
  if (!isAdmin() && target.tenant_id !== getTenantId()) {
    return res.status(403).json({ error: 'Kein Zugriff auf diesen Benutzer' });
  }
  if (target.id === getUser().id) {
    return res.status(400).json({ error: 'Eigenes Konto kann nicht deaktiviert werden' });
  }
  res.json(setUserActive(target.id, !!req.body?.active));
});

router.delete('/:id(\\d+)', requireOwnerOrAdmin, (req, res) => {
  const target = getUserById(Number(req.params.id));
  if (!target) return res.status(404).json({ error: 'Benutzer nicht gefunden' });
  if (!isAdmin() && target.tenant_id !== getTenantId()) {
    return res.status(403).json({ error: 'Kein Zugriff auf diesen Benutzer' });
  }
  if (target.id === getUser().id) {
    return res.status(400).json({ error: 'Eigenes Konto kann nicht gelöscht werden' });
  }
  res.json(deleteUser(target.id));
});

export default router;
