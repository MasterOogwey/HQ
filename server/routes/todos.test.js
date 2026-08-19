import { describe, it, expect, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createDb } from '../db.js';
import { todosRouter } from './todos.js';

let app, db;
beforeEach(() => {
  db = createDb(':memory:');
  app = express();
  app.use(express.json());
  app.use('/api/todos', todosRouter(db));
});

describe('todos router', () => {
  it('creates and lists todos in sort order', async () => {
    await request(app).post('/api/todos').send({ text: 'Email recruiter', dueTime: '09:00' });
    await request(app).post('/api/todos').send({ text: 'Finish problem set' });
    const res = await request(app).get('/api/todos');
    expect(res.body).toHaveLength(2);
    expect(res.body[0]).toMatchObject({ text: 'Email recruiter', dueTime: '09:00', done: false });
  });

  it('toggles done via PATCH', async () => {
    const create = await request(app).post('/api/todos').send({ text: 'Task' });
    const id = create.body.id;
    const patch = await request(app).patch(`/api/todos/${id}`).send({ done: true });
    expect(patch.status).toBe(200);
    const res = await request(app).get('/api/todos');
    expect(res.body[0].done).toBe(true);
  });

  it('deletes a todo', async () => {
    const create = await request(app).post('/api/todos').send({ text: 'Task' });
    await request(app).delete(`/api/todos/${create.body.id}`);
    const res = await request(app).get('/api/todos');
    expect(res.body).toEqual([]);
  });
});
