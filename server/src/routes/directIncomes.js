import { Router } from 'express';
import {
  createDirectIncome,
  listDirectIncomes,
  deleteDirectIncome
} from '../services/directIncomeService.js';

const router = Router();

router.get('/', (req, res) => {
  const { from, to, q } = req.query;
  res.json(listDirectIncomes({ from, to, q }));
});

router.post('/', async (req, res) => {
  try {
    const row = await createDirectIncome(req.body);
    res.json(row);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.delete('/:id(\\d+)', (req, res) => {
  try {
    res.json(deleteDirectIncome(req.params.id));
  } catch (err) {
    if (err.status === 404) return res.status(404).json({ error: err.message });
    res.status(400).json({ error: err.message });
  }
});

export default router;
