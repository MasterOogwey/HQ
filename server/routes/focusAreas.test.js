import { describe, it, expect, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createDb } from '../db.js';
import { focusAreasRouter } from './focusAreas.js';

let app, db;
beforeEach(() => {
  db = createDb(':memory:');
  app = express();
  app.use(express.json());
  app.use('/api/focus-areas', focusAreasRouter(db));
});

describe('focus areas router', () => {
  it('lists the four seeded areas at 0 percent', async () => {
    const res = await request(app).get('/api/focus-areas');
    expect(res.body).toHaveLength(4);
    expect(res.body.every(a => a.percent === 0)).toBe(true);
  });

  it('updates percent for one area', async () => {
    const list = await request(app).get('/api/focus-areas');
    const recruiting = list.body.find(a => a.name === 'Recruiting');
    const patch = await request(app).patch(`/api/focus-areas/${recruiting.id}`).send({ percent: 65 });
    expect(patch.status).toBe(200);
    expect(patch.body).toEqual({ ok: true });
    const after = await request(app).get('/api/focus-areas');
    expect(after.body.find(a => a.id === recruiting.id).percent).toBe(65);
  });

  it('rejects an out-of-range percent (too high)', async () => {
    const list = await request(app).get('/api/focus-areas');
    const id = list.body[0].id;
    const patch = await request(app).patch(`/api/focus-areas/${id}`).send({ percent: 150 });
    expect(patch.status).toBe(400);
    expect(patch.body).toHaveProperty('error');
  });

  it('rejects a negative percent', async () => {
    const list = await request(app).get('/api/focus-areas');
    const id = list.body[0].id;
    const patch = await request(app).patch(`/api/focus-areas/${id}`).send({ percent: -5 });
    expect(patch.status).toBe(400);
    expect(patch.body).toHaveProperty('error');
  });

  it('rejects a non-integer percent', async () => {
    const list = await request(app).get('/api/focus-areas');
    const id = list.body[0].id;
    const patch = await request(app).patch(`/api/focus-areas/${id}`).send({ percent: 50.5 });
    expect(patch.status).toBe(400);
    expect(patch.body).toHaveProperty('error');
  });

  it('rejects a non-numeric percent', async () => {
    const list = await request(app).get('/api/focus-areas');
    const id = list.body[0].id;
    const patch = await request(app).patch(`/api/focus-areas/${id}`).send({ percent: 'abc' });
    expect(patch.status).toBe(400);
    expect(patch.body).toHaveProperty('error');
  });

  it('rejects a missing percent field', async () => {
    const list = await request(app).get('/api/focus-areas');
    const id = list.body[0].id;
    const patch = await request(app).patch(`/api/focus-areas/${id}`).send({});
    expect(patch.status).toBe(400);
    expect(patch.body).toHaveProperty('error');
  });

  it('allows boundary values 0 and 100', async () => {
    const list = await request(app).get('/api/focus-areas');
    const id1 = list.body[0].id;
    const id2 = list.body[1].id;

    const patch0 = await request(app).patch(`/api/focus-areas/${id1}`).send({ percent: 0 });
    expect(patch0.status).toBe(200);

    const patch100 = await request(app).patch(`/api/focus-areas/${id2}`).send({ percent: 100 });
    expect(patch100.status).toBe(200);

    const after = await request(app).get('/api/focus-areas');
    expect(after.body.find(a => a.id === id1).percent).toBe(0);
    expect(after.body.find(a => a.id === id2).percent).toBe(100);
  });
});
