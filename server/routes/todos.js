import express from 'express';

export function todosRouter(db) {
  const router = express.Router();

  router.get('/', (req, res) => {
    const rows = db.prepare('SELECT * FROM todos ORDER BY sort_order ASC').all();
    res.json(rows.map(r => ({
      id: r.id, text: r.text, dueTime: r.due_time, done: !!r.done,
    })));
  });

  router.post('/', (req, res) => {
    const text = String(req.body?.text || '').trim();
    if (!text) return res.status(400).json({ error: 'text is required' });
    const dueTime = req.body?.dueTime || null;
    const { max } = db.prepare('SELECT MAX(sort_order) as max FROM todos').get();
    const info = db.prepare(
      'INSERT INTO todos (text, due_time, done, sort_order) VALUES (?, ?, 0, ?)'
    ).run(text, dueTime, (max ?? -1) + 1);
    res.status(201).json({ id: info.lastInsertRowid, text, dueTime, done: false });
  });

  router.patch('/:id', (req, res) => {
    const id = Number(req.params.id);
    if (typeof req.body?.done !== 'boolean') {
      return res.status(400).json({ error: 'done must be boolean' });
    }
    db.prepare('UPDATE todos SET done = ? WHERE id = ?').run(req.body.done ? 1 : 0, id);
    res.json({ ok: true });
  });

  router.delete('/:id', (req, res) => {
    db.prepare('DELETE FROM todos WHERE id = ?').run(Number(req.params.id));
    res.json({ ok: true });
  });

  return router;
}
