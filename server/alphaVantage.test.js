import { describe, it, expect, vi } from 'vitest';
import { createDb } from './db.js';
import {
  canMakeRequest, recordRequest, fetchQuote, fetchNews, computeCadenceMinutes,
} from './alphaVantage.js';

describe('budget guard', () => {
  it('allows requests under the daily max and blocks at the ceiling', () => {
    const db = createDb(':memory:');
    for (let i = 0; i < 3; i++) {
      expect(canMakeRequest(db, 3)).toBe(true);
      recordRequest(db);
    }
    expect(canMakeRequest(db, 3)).toBe(false);
  });
});

describe('fetchQuote', () => {
  it('records a request and parses price/change on success', async () => {
    const db = createDb(':memory:');
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        'Global Quote': { '05. price': '123.45', '10. change percent': '1.23%' },
      }),
    });
    const result = await fetchQuote(db, 'AAPL', { fetchImpl, apiKey: 'x', maxDaily: 22 });
    expect(result).toEqual({ price: 123.45, changePct: 1.23 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('returns a bad_payload error instead of NaN when rate-limited', async () => {
    const db = createDb(':memory:');
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        Information: 'Thank you for using Alpha Vantage! Our standard API rate limit is 25 requests per day.',
      }),
    });
    const result = await fetchQuote(db, 'AAPL', { fetchImpl, apiKey: 'x', maxDaily: 22 });
    expect(result).toEqual({ error: 'bad_payload' });
    expect(Number.isNaN(result.price)).toBe(false);
    expect(result.changePct).toBeUndefined();
  });

  it('keeps a valid price when only the change percent is unparseable', async () => {
    const db = createDb(':memory:');
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ 'Global Quote': { '05. price': '99.50' } }),
    });
    const result = await fetchQuote(db, 'AAPL', { fetchImpl, apiKey: 'x', maxDaily: 22 });
    expect(result).toEqual({ price: 99.5, changePct: null });
  });

  it('returns a quota_exceeded error and makes no network call when budget is spent', async () => {
    const db = createDb(':memory:');
    for (let i = 0; i < 22; i++) recordRequest(db);
    const fetchImpl = vi.fn();
    const result = await fetchQuote(db, 'AAPL', { fetchImpl, apiKey: 'x', maxDaily: 22 });
    expect(result).toEqual({ error: 'quota_exceeded' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('fetchNews', () => {
  it('records a request and returns the raw feed on success', async () => {
    const db = createDb(':memory:');
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ feed: [{ title: 'Fed holds rates' }] }),
    });
    const result = await fetchNews(db, { fetchImpl, apiKey: 'x', maxDaily: 22 });
    expect(result).toEqual({ articles: [{ title: 'Fed holds rates' }] });
  });
});

describe('computeCadenceMinutes', () => {
  it('spreads cycles across the market session based on ticker count', () => {
    expect(computeCadenceMinutes(2, 19, 390)).toBe(44);
    expect(computeCadenceMinutes(5, 19, 390)).toBe(130);
  });

  it('clamps to the full session when there are no tickers', () => {
    expect(computeCadenceMinutes(0, 19, 390)).toBe(390);
  });

  it('never returns less than 30 minutes', () => {
    expect(computeCadenceMinutes(1, 1000, 390)).toBe(390);
  });
});
