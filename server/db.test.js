import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './db.js';

test('createDb creates all tables and seeds focus_areas + connectors', () => {
  const db = createDb(':memory:');
  const tables = db.prepare(
    "SELECT name FROM sqlite_master WHERE type='table'"
  ).all().map(r => r.name);
  for (const t of ['tickers', 'price_cache', 'todos', 'approvals',
    'focus_areas', 'projects', 'project_logs', 'news_cache',
    'connectors', 'api_usage']) {
    assert(tables.includes(t), `Table ${t} should exist`);
  }
  const areas = db.prepare('SELECT name FROM focus_areas ORDER BY name').all();
  assert.deepEqual(areas.map(a => a.name),
    ['Content Ideas', 'Coursework', 'HQ Build', 'Recruiting']);
  const connectors = db.prepare('SELECT name, is_live FROM connectors ORDER BY name').all();
  assert.deepEqual(connectors.map(c => Object.assign({}, c)), [
    { name: 'Akari', is_live: 0 },
    { name: 'Idea Council', is_live: 0 },
    { name: 'Market Data', is_live: 1 },
    { name: 'News', is_live: 1 },
  ]);
});
