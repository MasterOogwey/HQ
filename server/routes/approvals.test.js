import { describe, it, expect, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createDb } from '../db.js';
import { approvalsRouter } from './approvals.js';

let app, db;
beforeEach(() => {
  db = createDb(':memory:');
  app = express();
  app.use(express.json());
  app.use('/api/approvals', approvalsRouter(db));
});

describe('approvals router', () => {
  it('creates an approval as pending', async () => {
    const res = await request(app).post('/api/approvals').send({ title: 'Sign offer letter' });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('pending');
  });

  it('resolves an approval and records resolved_at', async () => {
    const create = await request(app).post('/api/approvals').send({ title: 'Approve budget' });
    const patch = await request(app).patch(`/api/approvals/${create.body.id}`).send({ status: 'accepted' });
    expect(patch.status).toBe(200);
    const res = await request(app).get('/api/approvals');
    expect(res.body[0].status).toBe('accepted');
    expect(res.body[0].resolvedAt).not.toBeNull();
  });

  it('rejects an invalid status value', async () => {
    const create = await request(app).post('/api/approvals').send({ title: 'X' });
    const patch = await request(app).patch(`/api/approvals/${create.body.id}`).send({ status: 'maybe' });
    expect(patch.status).toBe(400);
  });

  it('rejects creation without a title', async () => {
    const res = await request(app).post('/api/approvals').send({});
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('title is required');
  });

  it('rejects creation with empty title', async () => {
    const res = await request(app).post('/api/approvals').send({ title: '   ' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('title is required');
  });

  it('rejects pending status in patch', async () => {
    const create = await request(app).post('/api/approvals').send({ title: 'X' });
    const patch = await request(app).patch(`/api/approvals/${create.body.id}`).send({ status: 'pending' });
    expect(patch.status).toBe(400);
    expect(patch.body.error).toBe('status must be accepted or rejected');
  });
});
