import { Router } from 'express';
import {
  createChecklistNote,
  deleteChecklistNote,
  getChecklistNote,
  listChecklistNotes,
  listChecklistYears,
  patchChecklistNote,
  updateChecklistNote
} from '../services/checklistNotesService.js';

const router = Router();

router.get('/years', (req, res) => {
  res.json(listChecklistYears());
});

router.get('/', (req, res) => {
  try {
    res.json(listChecklistNotes(req.query.year));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.get('/:id(\\d+)', (req, res) => {
  try {
    res.json(getChecklistNote(req.params.id));
  } catch (err) {
    if (err.status === 404) return res.status(404).json({ error: err.message });
    res.status(400).json({ error: err.message });
  }
});

router.post('/', (req, res) => {
  try {
    res.json(createChecklistNote(req.body));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.put('/:id(\\d+)', (req, res) => {
  try {
    res.json(updateChecklistNote(req.params.id, req.body));
  } catch (err) {
    if (err.status === 404) return res.status(404).json({ error: err.message });
    res.status(400).json({ error: err.message });
  }
});

router.patch('/:id(\\d+)', (req, res) => {
  try {
    res.json(patchChecklistNote(req.params.id, req.body));
  } catch (err) {
    if (err.status === 404) return res.status(404).json({ error: err.message });
    res.status(400).json({ error: err.message });
  }
});

router.delete('/:id(\\d+)', (req, res) => {
  try {
    res.json(deleteChecklistNote(req.params.id));
  } catch (err) {
    if (err.status === 404) return res.status(404).json({ error: err.message });
    res.status(400).json({ error: err.message });
  }
});

export default router;
