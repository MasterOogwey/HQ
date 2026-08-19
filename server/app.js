import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { buildSessionMiddleware, loginRouter, requireAuth } from './auth.js';
import { tickersRouter } from './routes/tickers.js';
import { todosRouter } from './routes/todos.js';
import { approvalsRouter } from './routes/approvals.js';
import { focusAreasRouter } from './routes/focusAreas.js';
import { projectsRouter } from './routes/projects.js';
import { newsRouter } from './routes/news.js';
import { metricsRouter } from './routes/metrics.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp(db, { passwordHash, sessionSecret, sessionStore } = {}) {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());
  app.use(buildSessionMiddleware(sessionSecret, sessionStore));

  app.get('/api/health', (req, res) => res.json({ ok: true }));
  app.use('/api', loginRouter(passwordHash));

  app.use('/api/tickers', requireAuth, tickersRouter(db));
  app.use('/api/todos', requireAuth, todosRouter(db));
  app.use('/api/approvals', requireAuth, approvalsRouter(db));
  app.use('/api/focus-areas', requireAuth, focusAreasRouter(db));
  app.use('/api/projects', requireAuth, projectsRouter(db));
  app.use('/api/news', requireAuth, newsRouter(db));
  app.use('/api/metrics', requireAuth, metricsRouter(db));

  const clientDist = path.join(__dirname, '..', 'client', 'dist');
  app.use(express.static(clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(clientDist, 'index.html'));
  });

  return app;
}
