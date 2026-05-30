import { Router } from 'express';
import { normalizeCurrency } from '../constants/currencies.js';
import { getRate } from '../services/exchangeRate.js';

const router = Router();

// GET /api/rate?date=2026-01-15&from=USD&to=EUR
router.get('/', async (req, res) => {
  try {
    const { date, from = 'USD', to = 'EUR' } = req.query;
    if (!date) return res.status(400).json({ error: 'date (YYYY-MM-DD) erforderlich' });
    const fromC = normalizeCurrency(from);
    const toC = normalizeCurrency(to);
    const rate = await getRate(date, fromC, toC);
    res.json({ date, from: fromC, to: toC, rate });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

export default router;
