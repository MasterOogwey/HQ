import { describe, it, expect } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';
import { createDb } from './db.js';
import { createApp } from './app.js';

describe('createApp', () => {
  it('exposes a health check with no auth required', async () => {
    const db = createDb(':memory:');
    const app = createApp(db, { passwordHash: await bcrypt.hash('pw', 10), sessionSecret: 's' });
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
  });

  it('gates /api/metrics behind auth', async () => {
    const db = createDb(':memory:');
    const app = createApp(db, { passwordHash: await bcrypt.hash('pw', 10), sessionSecret: 's' });
    const res = await request(app).get('/api/metrics');
    expect(res.status).toBe(401);
  });

  it('gates every authenticated API route behind a session', async () => {
    const db = createDb(':memory:');
    const app = createApp(db, { passwordHash: await bcrypt.hash('pw', 10), sessionSecret: 's' });
    const paths = [
      '/api/tickers', '/api/todos', '/api/approvals', '/api/focus-areas',
      '/api/projects', '/api/news', '/api/metrics',
    ];
    for (const path of paths) {
      const res = await request(app).get(path);
      expect(res.status, `${path} should require auth`).toBe(401);
    }
  });

  it('serves metrics after login', async () => {
    const db = createDb(':memory:');
    const app = createApp(db, { passwordHash: await bcrypt.hash('pw', 10), sessionSecret: 's' });
    const agent = request.agent(app);
    await agent.post('/api/login').send({ password: 'pw' });
    const res = await agent.get('/api/metrics');
    expect(res.status).toBe(200);
  });
});
