import { describe, it, expect, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createDb } from '../db.js';
import { newsRouter } from './news.js';

let app, db;
beforeEach(() => {
  db = createDb(':memory:');
  app = express();
  app.use(express.json());
  app.use('/api/news', newsRouter(db));
});

describe('news router', () => {
  it('returns cached headlines ordered most-recent first', async () => {
    db.prepare('INSERT INTO news_cache (headline, tag, url, fetched_at) VALUES (?, ?, ?, ?)')
      .run('Older story', 'macro', null, '2026-08-18T08:00:00.000Z');
    db.prepare('INSERT INTO news_cache (headline, tag, url, fetched_at) VALUES (?, ?, ?, ?)')
      .run('Newer story', 'equity', null, '2026-08-19T08:00:00.000Z');
    const res = await request(app).get('/api/news');
    expect(res.body.map(a => a.headline)).toEqual(['Newer story', 'Older story']);
  });

  it('returns empty array when cache is empty', async () => {
    const res = await request(app).get('/api/news');
    expect(res.body).toEqual([]);
  });

  it('returns single cached headline', async () => {
    db.prepare('INSERT INTO news_cache (headline, tag, url, fetched_at) VALUES (?, ?, ?, ?)')
      .run('Single story', 'macro', 'http://example.com', '2026-08-19T08:00:00.000Z');
    const res = await request(app).get('/api/news');
    expect(res.body).toHaveLength(1);
    expect(res.body[0].headline).toBe('Single story');
    expect(res.body[0].tag).toBe('macro');
    expect(res.body[0].url).toBe('http://example.com');
  });

  it('respects LIMIT 5 when more than 5 rows exist', async () => {
    for (let i = 0; i < 10; i++) {
      db.prepare('INSERT INTO news_cache (headline, tag, url, fetched_at) VALUES (?, ?, ?, ?)')
        .run(`Story ${i}`, 'macro', null, new Date(2026, 7, 10 + i).toISOString());
    }
    const res = await request(app).get('/api/news');
    expect(res.body).toHaveLength(5);
  });

  it('returns correct response structure with all fields', async () => {
    db.prepare('INSERT INTO news_cache (headline, tag, url, fetched_at) VALUES (?, ?, ?, ?)')
      .run('Test story', 'jobs', 'http://test.com', '2026-08-19T08:00:00.000Z');
    const res = await request(app).get('/api/news');
    expect(res.body[0]).toHaveProperty('headline');
    expect(res.body[0]).toHaveProperty('tag');
    expect(res.body[0]).toHaveProperty('url');
    expect(res.body[0]).not.toHaveProperty('fetched_at');
  });
});
