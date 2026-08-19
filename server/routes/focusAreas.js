import express from 'express';

export function focusAreasRouter(db) {
  const router = express.Router();

  router.get('/', (req, res) => {
    const rows = db.prepare('SELECT * FROM focus_areas ORDER BY id ASC').all();
    res.json(rows);
  });

  router.patch('/:id', (req, res) => {
    const percent = Number(req.body?.percent);
    if (!Number.isInteger(percent) || percent < 0 || percent > 100) {
      return res.status(400).json({ error: 'percent must be an integer 0-100' });
    }
    db.prepare('UPDATE focus_areas SET percent = ? WHERE id = ?')
      .run(percent, Number(req.params.id));
    res.json({ ok: true });
  });

  return router;
}
