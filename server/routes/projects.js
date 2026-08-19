import express from 'express';
import { parseQuickLog } from '../quickLog.js';

const VALID_STATUSES = new Set(['planning', 'scripting', 'rendering', 'review', 'published']);

export function projectsRouter(db) {
  const router = express.Router();

  router.get('/', (req, res) => {
    const rows = db.prepare('SELECT * FROM projects ORDER BY id ASC').all();
    res.json(rows.map(r => ({
      id: r.id, name: r.name, status: r.status,
      nextStep: r.next_step, lastUpdated: r.last_updated,
    })));
  });

  router.post('/', (req, res) => {
    const name = String(req.body?.name || '').trim();
    if (!name) return res.status(400).json({ error: 'name is required' });
    const status = req.body?.status || 'planning';
    if (!VALID_STATUSES.has(status)) return res.status(400).json({ error: 'invalid status' });
    const nextStep = req.body?.nextStep || null;
    const now = new Date().toISOString();
    const info = db.prepare(
      'INSERT INTO projects (name, status, next_step, last_updated) VALUES (?, ?, ?, ?)'
    ).run(name, status, nextStep, now);
    res.status(201).json({ id: info.lastInsertRowid, name, status, nextStep, lastUpdated: now });
  });

  router.patch('/:id', (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM projects WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'not found' });
    const status = req.body?.status ?? existing.status;
    if (!VALID_STATUSES.has(status)) return res.status(400).json({ error: 'invalid status' });
    const nextStep = req.body?.nextStep ?? existing.next_step;
    db.prepare('UPDATE projects SET status = ?, next_step = ?, last_updated = ? WHERE id = ?')
      .run(status, nextStep, new Date().toISOString(), id);
    res.json({ ok: true });
  });

  router.post('/quick-log', (req, res) => {
    const text = String(req.body?.text || '');
    const names = db.prepare('SELECT name FROM projects').all().map(r => r.name);
    const parsed = parseQuickLog(text, names);
    if (!parsed) return res.json({ matched: false });
    const project = db.prepare('SELECT * FROM projects WHERE name = ?').get(parsed.projectName);
    const now = new Date().toISOString();
    db.prepare('UPDATE projects SET next_step = ?, last_updated = ? WHERE id = ?')
      .run(parsed.update, now, project.id);
    db.prepare('INSERT INTO project_logs (project_id, raw_text, created_at) VALUES (?, ?, ?)')
      .run(project.id, text, now);
    res.json({ matched: true, projectName: parsed.projectName });
  });

  return router;
}
