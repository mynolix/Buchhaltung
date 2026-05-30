import { Router } from 'express';
import { requireAdmin } from '../auth/middleware.js';
import { listTenants, createTenantWithOwner } from '../services/tenantService.js';

const router = Router();

// Mandantenverwaltung ist Administratoren vorbehalten.
router.use(requireAdmin);

router.get('/', (req, res) => {
  res.json(listTenants());
});

router.post('/', (req, res) => {
  try {
    const { tenantName, email, password, name } = req.body || {};
    const result = createTenantWithOwner({ tenantName, email, password, name, role: 'owner' });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

export default router;
