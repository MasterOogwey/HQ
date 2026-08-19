import express from 'express';

const VALID_STATUSES = new Set(['pending', 'accepted', 'rejected']);

export function approvalsRouter(db) {
  const router = express.Router();

  router.get('/', (req, res) => {
    const rows = db.prepare('SELECT * FROM approvals ORDER BY id DESC').all();
    res.json(rows.map(r => ({
      id: r.id, title: r.title, description: r.description,
      status: r.status, resolvedAt: r.resolved_at,
    })));
  });

  router.post('/', (req, res) => {
    const title = String(req.body?.title || '').trim();
    if (!title) return res.status(400).json({ error: 'title is required' });
    const description = req.body?.description || null;
    const info = db.prepare(
      "INSERT INTO approvals (title, description, status) VALUES (?, ?, 'pending')"
    ).run(title, description);
    res.status(201).json({
      id: info.lastInsertRowid, title, description, status: 'pending', resolvedAt: null,
    });
  });

  router.patch('/:id', (req, res) => {
    const status = req.body?.status;
    if (!VALID_STATUSES.has(status) || status === 'pending') {
      return res.status(400).json({ error: 'status must be accepted or rejected' });
    }
    db.prepare('UPDATE approvals SET status = ?, resolved_at = ? WHERE id = ?')
      .run(status, new Date().toISOString(), Number(req.params.id));
    res.json({ ok: true });
  });

  return router;
}
