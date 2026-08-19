import { describe, it, expect, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createDb } from '../db.js';
import { tickersRouter } from './tickers.js';

let app, db;
beforeEach(() => {
  db = createDb(':memory:');
  app = express();
  app.use(express.json());
  app.use('/api/tickers', tickersRouter(db));
});

describe('tickers router', () => {
  it('adds a ticker and lists it with a null price before any refresh', async () => {
    await request(app).post('/api/tickers').send({ symbol: 'aapl' });
    const res = await request(app).get('/api/tickers');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      { symbol: 'AAPL', price: null, changePct: null, updatedAt: null },
    ]);
  });

  it('joins cached price data once present', async () => {
    await request(app).post('/api/tickers').send({ symbol: 'MSFT' });
    db.prepare(
      'INSERT INTO price_cache (symbol, price, change_pct, updated_at) VALUES (?, ?, ?, ?)'
    ).run('MSFT', 410.5, -0.4, '2026-08-19T14:00:00.000Z');
    const res = await request(app).get('/api/tickers');
    expect(res.body[0]).toEqual({
      symbol: 'MSFT', price: 410.5, changePct: -0.4, updatedAt: '2026-08-19T14:00:00.000Z',
    });
  });

  it('rejects duplicate symbols with 409', async () => {
    await request(app).post('/api/tickers').send({ symbol: 'AAPL' });
    const res = await request(app).post('/api/tickers').send({ symbol: 'aapl' });
    expect(res.status).toBe(409);
  });

  it('deletes a ticker', async () => {
    await request(app).post('/api/tickers').send({ symbol: 'AAPL' });
    const del = await request(app).delete('/api/tickers/AAPL');
    expect(del.status).toBe(200);
    const res = await request(app).get('/api/tickers');
    expect(res.body).toEqual([]);
  });
});
