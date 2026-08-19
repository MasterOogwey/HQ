import { describe, it, expect } from 'vitest';
import express from 'express';
import request from 'supertest';
import bcrypt from 'bcrypt';
import { buildSessionMiddleware, loginRouter, requireAuth } from './auth.js';

function buildApp(hash) {
  const app = express();
  app.use(express.json());
  app.use(buildSessionMiddleware('test-secret'));
  app.use('/api', loginRouter(hash));
  app.get('/api/protected', requireAuth, (req, res) => res.json({ ok: true }));
  return app;
}

describe('auth', () => {
  it('rejects protected routes without login', async () => {
    const hash = await bcrypt.hash('correct-horse', 10);
    const app = buildApp(hash);
    const res = await request(app).get('/api/protected');
    expect(res.status).toBe(401);
  });

  it('allows access after a correct login, using the session cookie', async () => {
    const hash = await bcrypt.hash('correct-horse', 10);
    const app = buildApp(hash);
    const agent = request.agent(app);
    const login = await agent.post('/api/login').send({ password: 'correct-horse' });
    expect(login.status).toBe(200);
    const protectedRes = await agent.get('/api/protected');
    expect(protectedRes.status).toBe(200);
  });

  it('rejects a wrong password', async () => {
    const hash = await bcrypt.hash('correct-horse', 10);
    const app = buildApp(hash);
    const res = await request(app).post('/api/login').send({ password: 'wrong' });
    expect(res.status).toBe(401);
  });
});
