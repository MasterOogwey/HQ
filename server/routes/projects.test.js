import { describe, it, expect, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createDb } from '../db.js';
import { projectsRouter } from './projects.js';

let app, db;
beforeEach(() => {
  db = createDb(':memory:');
  app = express();
  app.use(express.json());
  app.use('/api/projects', projectsRouter(db));
});

describe('projects router', () => {
  it('creates a project defaulting to planning status', async () => {
    const res = await request(app).post('/api/projects').send({ name: 'HQ Build' });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('planning');
  });

  it('rejects missing name on create', async () => {
    const res = await request(app).post('/api/projects').send({ status: 'planning' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('name is required');
  });

  it('rejects an invalid status on create', async () => {
    const res = await request(app).post('/api/projects').send({ name: 'X', status: 'bogus' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('invalid status');
  });

  it('creates a project with optional nextStep', async () => {
    const res = await request(app).post('/api/projects').send({ name: 'Test', nextStep: 'do something' });
    expect(res.status).toBe(201);
    expect(res.body.nextStep).toBe('do something');
    const get = await request(app).get('/api/projects');
    expect(get.body[0].nextStep).toBe('do something');
  });

  it('updates status via PATCH', async () => {
    const create = await request(app).post('/api/projects').send({ name: 'HQ Build' });
    const patch = await request(app).patch(`/api/projects/${create.body.id}`).send({ status: 'scripting' });
    expect(patch.status).toBe(200);
    const res = await request(app).get('/api/projects');
    expect(res.body[0].status).toBe('scripting');
  });

  it('returns 404 when patching non-existent project', async () => {
    const res = await request(app).patch('/api/projects/999').send({ status: 'planning' });
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('not found');
  });

  it('rejects invalid status on PATCH', async () => {
    const create = await request(app).post('/api/projects').send({ name: 'HQ Build' });
    const res = await request(app).patch(`/api/projects/${create.body.id}`).send({ status: 'invalid' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('invalid status');
  });

  it('updates nextStep via PATCH without changing status', async () => {
    const create = await request(app).post('/api/projects').send({ name: 'HQ Build', status: 'rendering' });
    const patch = await request(app).patch(`/api/projects/${create.body.id}`).send({ nextStep: 'export final video' });
    expect(patch.status).toBe(200);
    const res = await request(app).get('/api/projects');
    expect(res.body[0].nextStep).toBe('export final video');
    expect(res.body[0].status).toBe('rendering');
  });

  it('applies a matching quick-log line to next_step and logs it, without touching status', async () => {
    const create = await request(app).post('/api/projects').send({ name: 'HQ Build', status: 'scripting' });
    const log = await request(app).post('/api/projects/quick-log').send({ text: 'HQ Build: wired up the API budget guard' });
    expect(log.status).toBe(200);
    expect(log.body.matched).toBe(true);
    const res = await request(app).get('/api/projects');
    expect(res.body[0].nextStep).toBe('wired up the API budget guard');
    expect(res.body[0].status).toBe('scripting');
  });

  it('reports no match for an unrecognized project name', async () => {
    await request(app).post('/api/projects').send({ name: 'HQ Build' });
    const log = await request(app).post('/api/projects/quick-log').send({ text: 'Nonexistent: did a thing' });
    expect(log.status).toBe(200);
    expect(log.body.matched).toBe(false);
  });
});
