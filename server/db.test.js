import { describe, it, expect } from 'vitest';
import { createDb } from './db.js';

describe('createDb', () => {
  it('creates all tables and seeds focus_areas + connectors', () => {
    const db = createDb(':memory:');
    const tables = db.prepare(
      "SELECT name FROM sqlite_master WHERE type='table'"
    ).all().map(r => r.name);
    for (const t of ['tickers', 'price_cache', 'todos', 'approvals',
      'focus_areas', 'projects', 'project_logs', 'news_cache',
      'connectors', 'api_usage']) {
      expect(tables).toContain(t);
    }
    const areas = db.prepare('SELECT name FROM focus_areas ORDER BY name').all();
    expect(areas.map(a => a.name)).toEqual(
      ['Content Ideas', 'Coursework', 'HQ Build', 'Recruiting']
    );
    const connectors = db.prepare('SELECT name, is_live FROM connectors ORDER BY name').all();
    expect(connectors).toEqual([
      { name: 'Akari', is_live: 0 },
      { name: 'Idea Council', is_live: 0 },
      { name: 'Market Data', is_live: 1 },
      { name: 'News', is_live: 1 },
    ]);
  });
});
