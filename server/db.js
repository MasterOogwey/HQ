import { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS tickers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  symbol TEXT NOT NULL UNIQUE,
  sort_order INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS price_cache (
  symbol TEXT PRIMARY KEY,
  price REAL,
  change_pct REAL,
  updated_at TEXT
);
CREATE TABLE IF NOT EXISTS todos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  text TEXT NOT NULL,
  due_time TEXT,
  done INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS approvals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  resolved_at TEXT
);
CREATE TABLE IF NOT EXISTS focus_areas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  percent INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'planning',
  next_step TEXT,
  last_updated TEXT
);
CREATE TABLE IF NOT EXISTS project_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL,
  raw_text TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (project_id) REFERENCES projects(id)
);
CREATE TABLE IF NOT EXISTS news_cache (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  headline TEXT NOT NULL,
  tag TEXT NOT NULL,
  url TEXT,
  fetched_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS connectors (
  name TEXT PRIMARY KEY,
  is_live INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS api_usage (
  date TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0
);
`;

const FOCUS_AREAS = ['Recruiting', 'Coursework', 'HQ Build', 'Content Ideas'];
const CONNECTORS = [
  ['Market Data', 1],
  ['News', 1],
  ['Akari', 0],
  ['Idea Council', 0],
];

export function createDb(path) {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec(SCHEMA);

  const insertArea = db.prepare(
    'INSERT OR IGNORE INTO focus_areas (name, percent) VALUES (?, 0)'
  );
  for (const name of FOCUS_AREAS) insertArea.run(name);

  const insertConnector = db.prepare(
    'INSERT OR IGNORE INTO connectors (name, is_live) VALUES (?, ?)'
  );
  for (const [name, isLive] of CONNECTORS) insertConnector.run(name, isLive);

  return db;
}
