import { describe, it, expect, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createDb } from '../db.js';
import { metricsRouter } from './metrics.js';

let app, db;
beforeEach(() => {
  db = createDb(':memory:');
  app = express();
  app.use(express.json());
  app.use('/api/metrics', metricsRouter(db));
});

describe('metrics router', () => {
  it('computes counts and a live progress percent', async () => {
    db.prepare("INSERT INTO todos (text, done, sort_order) VALUES ('a', 0, 0)").run();
    db.prepare("INSERT INTO todos (text, done, sort_order) VALUES ('b', 1, 1)").run();
    db.prepare("INSERT INTO approvals (title, status) VALUES ('x', 'pending')").run();
    db.prepare("INSERT INTO approvals (title, status) VALUES ('y', 'accepted')").run();
    db.prepare("INSERT INTO projects (name, status) VALUES ('p1', 'scripting')").run();
    db.prepare("INSERT INTO projects (name, status) VALUES ('p2', 'published')").run();

    const res = await request(app).get('/api/metrics');
    expect(res.body).toEqual({
      tasksRemaining: 1,
      approvalsPending: 1,
      activeProjects: 1,
      connectorsLive: 2,
      progressPercent: 50,
    });
  });

  it('returns 0 percent with no tasks or approvals at all', async () => {
    const res = await request(app).get('/api/metrics');
    expect(res.body.progressPercent).toBe(0);
  });

  it('returns 100 percent when all todos and approvals are done', async () => {
    db.prepare("INSERT INTO todos (text, done, sort_order) VALUES ('a', 1, 0)").run();
    db.prepare("INSERT INTO todos (text, done, sort_order) VALUES ('b', 1, 1)").run();
    db.prepare("INSERT INTO approvals (title, status) VALUES ('x', 'accepted')").run();
    db.prepare("INSERT INTO approvals (title, status) VALUES ('y', 'rejected')").run();

    const res = await request(app).get('/api/metrics');
    expect(res.body.progressPercent).toBe(100);
  });

  it('counts only open todos', async () => {
    db.prepare("INSERT INTO todos (text, done, sort_order) VALUES ('a', 0, 0)").run();
    db.prepare("INSERT INTO todos (text, done, sort_order) VALUES ('b', 0, 1)").run();
    db.prepare("INSERT INTO todos (text, done, sort_order) VALUES ('c', 1, 2)").run();

    const res = await request(app).get('/api/metrics');
    expect(res.body.tasksRemaining).toBe(2);
  });

  it('counts only pending approvals', async () => {
    db.prepare("INSERT INTO approvals (title, status) VALUES ('x', 'pending')").run();
    db.prepare("INSERT INTO approvals (title, status) VALUES ('y', 'pending')").run();
    db.prepare("INSERT INTO approvals (title, status) VALUES ('z', 'accepted')").run();

    const res = await request(app).get('/api/metrics');
    expect(res.body.approvalsPending).toBe(2);
  });

  it('counts only active projects', async () => {
    db.prepare("INSERT INTO projects (name, status) VALUES ('p1', 'planning')").run();
    db.prepare("INSERT INTO projects (name, status) VALUES ('p2', 'scripting')").run();
    db.prepare("INSERT INTO projects (name, status) VALUES ('p3', 'published')").run();

    const res = await request(app).get('/api/metrics');
    expect(res.body.activeProjects).toBe(2);
  });

  it('counts live connectors correctly', async () => {
    const res = await request(app).get('/api/metrics');
    // Market Data and News are seeded with is_live=1
    expect(res.body.connectorsLive).toBe(2);
  });
});
