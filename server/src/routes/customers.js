import { Router } from 'express';
import { listCustomerBalances, listCustomerInvoices } from '../services/customerBalanceService.js';
import {
  listCustomerMaster,
  upsertCustomerMaster,
  syncCustomersFromInvoices
} from '../services/customerMasterService.js';

const router = Router();

/** GET /api/customers/summary?q=&only_open=1 */
router.get('/summary', (req, res) => {
  const q = req.query.q || '';
  const onlyOpen = req.query.only_open === '1' || req.query.only_open === 'true';
  res.json(listCustomerBalances({ q, onlyOpen }));
});

/** GET /api/customers/invoices?kunde=Muster%20GmbH */
router.get('/invoices', (req, res) => {
  try {
    const kunde = req.query.kunde;
    if (!kunde) return res.status(400).json({ error: 'kunde erforderlich' });
    res.json(listCustomerInvoices(kunde));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.get('/master', (req, res) => {
  syncCustomersFromInvoices();
  res.json(listCustomerMaster());
});

router.put('/master', (req, res) => {
  try {
    res.json(upsertCustomerMaster(req.body));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

export default router;
