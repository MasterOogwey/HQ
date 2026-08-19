import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createDb } from './db.js';
import { scheduleJobs, refreshPrices, refreshNews, isMarketHoursNow } from './jobs.js';

// 2026-08-19 is a Wednesday. 14:00Z == 10:00 ET (EDT), mid-session.
const MID_SESSION_WED = new Date('2026-08-19T14:00:00Z');
const BEFORE_OPEN_WED = new Date('2026-08-19T12:00:00Z'); // 08:00 ET
const SATURDAY = new Date('2026-08-22T14:00:00Z');

const OPTS = { apiKey: 'x', maxDaily: 22 };

function seedTickers(db, symbols) {
  const insert = db.prepare('INSERT INTO tickers (symbol, sort_order) VALUES (?, ?)');
  symbols.forEach((s, i) => insert.run(s, i));
}

function quotePayload(price, changePercent) {
  return {
    ok: true,
    json: async () => ({
      'Global Quote': { '05. price': price, '10. change percent': changePercent },
    }),
  };
}

let errorSpy;

beforeEach(() => {
  errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  errorSpy.mockRestore();
});

describe('isMarketHoursNow', () => {
  it('is true during a weekday session', () => {
    vi.useFakeTimers();
    vi.setSystemTime(MID_SESSION_WED);
    expect(isMarketHoursNow()).toBe(true);
  });

  it('is false before the open on a weekday', () => {
    vi.useFakeTimers();
    vi.setSystemTime(BEFORE_OPEN_WED);
    expect(isMarketHoursNow()).toBe(false);
  });

  it('is false on a weekend', () => {
    vi.useFakeTimers();
    vi.setSystemTime(SATURDAY);
    expect(isMarketHoursNow()).toBe(false);
  });
});

describe('refreshPrices', () => {
  it('makes no network call outside market hours', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(SATURDAY);
    const db = createDb(':memory:');
    seedTickers(db, ['AAPL']);
    const fetchImpl = vi.fn();

    await refreshPrices(db, { ...OPTS, fetchImpl });

    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('writes fetched quotes into price_cache during market hours', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(MID_SESSION_WED);
    const db = createDb(':memory:');
    seedTickers(db, ['AAPL']);
    const fetchImpl = vi.fn().mockResolvedValue(quotePayload('123.45', '1.23%'));

    await refreshPrices(db, { ...OPTS, fetchImpl });

    const row = db.prepare('SELECT price, change_pct FROM price_cache WHERE symbol = ?').get('AAPL');
    expect(row.price).toBe(123.45);
    expect(row.change_pct).toBe(1.23);
  });

  it('leaves a previously cached price intact when the API returns a rate-limit payload', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(MID_SESSION_WED);
    const db = createDb(':memory:');
    seedTickers(db, ['AAPL']);
    db.prepare(
      'INSERT INTO price_cache (symbol, price, change_pct, updated_at) VALUES (?, ?, ?, ?)'
    ).run('AAPL', 111.11, 2.5, '2026-08-18T20:00:00.000Z');
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ Information: 'Our standard API rate limit is 25 requests per day.' }),
    });

    await refreshPrices(db, { ...OPTS, fetchImpl });

    const row = db.prepare('SELECT price, change_pct FROM price_cache WHERE symbol = ?').get('AAPL');
    expect(row.price).toBe(111.11);
    expect(row.change_pct).toBe(2.5);
    expect(Number.isNaN(row.price)).toBe(false);
  });

  it('resolves without throwing when the fetch implementation rejects', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(MID_SESSION_WED);
    const db = createDb(':memory:');
    seedTickers(db, ['AAPL']);
    const fetchImpl = vi.fn().mockRejectedValue(new Error('ECONNRESET'));

    await expect(refreshPrices(db, { ...OPTS, fetchImpl })).resolves.toBeUndefined();
    expect(errorSpy).toHaveBeenCalled();
  });
});

describe('refreshNews', () => {
  it('replaces news_cache with the selected headlines', async () => {
    const db = createDb(':memory:');
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        feed: [
          {
            title: 'Fed holds rates steady',
            url: 'https://example.com/fed',
            topics: [{ topic: 'economy_monetary', relevance_score: '0.9' }],
          },
        ],
      }),
    });

    await refreshNews(db, { ...OPTS, fetchImpl });

    const rows = db.prepare('SELECT headline, tag FROM news_cache').all();
    expect(rows).toHaveLength(1);
    expect(rows[0].headline).toBe('Fed holds rates steady');
    expect(rows[0].tag).toBe('macro');
  });

  it('resolves without throwing when the fetch implementation rejects', async () => {
    const db = createDb(':memory:');
    const fetchImpl = vi.fn().mockRejectedValue(new Error('DNS failure'));

    await expect(refreshNews(db, { ...OPTS, fetchImpl })).resolves.toBeUndefined();
    expect(errorSpy).toHaveBeenCalled();
    expect(db.prepare('SELECT COUNT(*) as c FROM news_cache').get().c).toBe(0);
  });
});

describe('scheduleJobs', () => {
  it('derives the price interval from ticker count and the daily budget', () => {
    const db = createDb(':memory:');
    seedTickers(db, ['AAPL', 'MSFT']);
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ feed: [] }) });

    // maxDaily 22 - 3 reserved = 19 price calls / 2 tickers => 9 cycles over a
    // 390 minute session => 44 minute cadence.
    const handle = scheduleJobs(db, { ...OPTS, fetchImpl });

    expect(handle.priceIntervalMs).toBe(44 * 60 * 1000);
    expect(handle.newsIntervalMs).toBe(24 * 60 * 60 * 1000);
    handle.stop();
  });

  it('honours an explicit price interval override', () => {
    const db = createDb(':memory:');
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ feed: [] }) });

    const handle = scheduleJobs(db, { ...OPTS, fetchImpl, priceIntervalMs: 1000 });

    expect(handle.priceIntervalMs).toBe(1000);
    handle.stop();
  });

  it('does not produce an unhandled rejection when scheduled ticks fail', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(MID_SESSION_WED);
    const db = createDb(':memory:');
    seedTickers(db, ['AAPL']);
    const fetchImpl = vi.fn().mockRejectedValue(new Error('DNS failure'));

    const rejections = [];
    const onUnhandled = err => rejections.push(err);
    process.on('unhandledRejection', onUnhandled);

    const handle = scheduleJobs(db, {
      ...OPTS, fetchImpl, priceIntervalMs: 1000, newsIntervalMs: 2000,
    });
    await vi.advanceTimersByTimeAsync(5000);
    handle.stop();
    process.off('unhandledRejection', onUnhandled);

    expect(fetchImpl).toHaveBeenCalled();
    expect(rejections).toEqual([]);
  });

  it('stops both timers when stopped', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(MID_SESSION_WED);
    const db = createDb(':memory:');
    seedTickers(db, ['AAPL']);
    const fetchImpl = vi.fn().mockResolvedValue(quotePayload('10.00', '0.10%'));

    const handle = scheduleJobs(db, {
      ...OPTS, fetchImpl, priceIntervalMs: 1000, newsIntervalMs: 2000,
    });
    await vi.advanceTimersByTimeAsync(2500);
    handle.stop();
    const callsAtStop = fetchImpl.mock.calls.length;
    await vi.advanceTimersByTimeAsync(10000);

    expect(callsAtStop).toBeGreaterThan(0);
    expect(fetchImpl.mock.calls.length).toBe(callsAtStop);
  });
});
