# HQ Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and deploy HQ, a real full-stack personal dashboard (React/Tailwind frontend, Express/SQLite backend) covering recruiting/coursework/side-project tracking, live-ish market data, and daily finance news — reachable at a real URL with all data persisted server-side.

**Architecture:** Single repo, two workspaces (`client/`, `server/`). Express serves `/api/*` and the built client from one process; SQLite (via Node's built-in `node:sqlite` module — see amendment below) is the only datastore, accessed through an injectable `db` instance so routes are testable without touching disk. All external Alpha Vantage calls funnel through one budget-guarded wrapper. Deployed as a single Render Web Service with a persistent disk for the DB file, running Node 24.

**Tech Stack:** Node.js 24 (`node:sqlite` built-in — no native module), Express, express-session with a custom SQLite-backed store, bcrypt, Vitest + Supertest (backend tests), Vite, React, TypeScript, Tailwind CSS, lucide-react, Vitest (frontend unit tests where noted). Alpha Vantage REST API for quotes + news.

> **Amendment (ruling, recorded during execution):** the plan originally specified `better-sqlite3` + `better-sqlite3-session-store`. `better-sqlite3` requires native compilation (Python + MSVC) and no prebuilt binary exists for this environment's Node version — confirmed via `prebuild-install` failure. Node 24 ships a built-in `node:sqlite` module (`DatabaseSync`) with an API compatible enough with the plan's `.prepare(sql).run()/.get()/.all()`/`.exec()` usage that no route code changes — only `db.js`'s connection setup changes. This also requires `engines.node >= "24.0.0"` in `server/package.json` and a `.node-version` file for Render (added to Task 22). Every task below reflects this amendment already; where a step still shows `better-sqlite3` in surrounding prose, `node:sqlite` is the binding choice.
>
> **Amendment 2 (ruling, recorded during Task 2):** `vitest@^2.1.1` (the version originally pinned in Task 1's `server/package.json`) cannot resolve `node:sqlite` at all — its Vite-based SSR module resolver strips the `node:` prefix and throws `Failed to load url sqlite`, confirmed by direct reproduction. `vitest@^4.1.11` resolves it correctly out of the box, no extra config needed (verified by removing a config file an implementer had added while troubleshooting — the newer version alone is sufficient). Ruling: bump to `vitest@^4.1.11` rather than switch test runners; every remaining task's vitest/`vi.fn()`-based test code stays valid as written. `server/package.json`'s `vitest` devDependency version above already reflects this.

**Spec:** [docs/superpowers/specs/2026-08-19-hq-dashboard-design.md](../specs/2026-08-19-hq-dashboard-design.md)

## Global Constraints

- Single shared-password auth only — no multi-user accounts (spec: Auth).
- `MAX_DAILY_REQUESTS` env var, default `22` — hard ceiling on Alpha Vantage calls/day, enforced in one wrapper (spec: Shared API budget).
- News capped at 3-5 bullets/day, finance-first, no flooding (spec: News).
- Quick-log parser updates `next_step`/`last_updated` only — never infers `status` (spec: Quick-log parser).
- Fonts: Space Grotesk (headings/numbers), Inter (body), JetBrains Mono (price figures) — dark, professional analytics aesthetic, no literal "AI dashboard" styling, no emoji icons (spec: Tech Stack / Visual direction).
- Layout fills full desktop width; collapses to one column below ~700px (spec: Testing).
- All user-editable data (tickers, todos, approvals, focus %, project status, quick-log) persists server-side — never local-only component state (spec: Purpose).

---

## Task 1: Repo & tooling scaffold

**Files:**
- Create: `package.json` (root), `server/package.json`, `client/` (via `npm create vite@latest`), `.gitignore`, `.env.example`, `README.md`

**Interfaces:**
- Produces: root `npm run build` (builds client), root `npm start` (runs server), `server/` and `client/` as independent npm workspaces.

- [ ] **Step 1: Scaffold the client with Vite**

```bash
npm create vite@latest client -- --template react-ts
```

- [ ] **Step 2: Init the server package**

Create `server/package.json`:

```json
{
  "name": "hq-server",
  "version": "1.0.0",
  "main": "index.js",
  "type": "module",
  "engines": {
    "node": ">=24.0.0"
  },
  "scripts": {
    "test": "vitest run",
    "start": "node index.js"
  },
  "dependencies": {
    "bcrypt": "^5.1.1",
    "express": "^4.19.2",
    "express-session": "^1.18.0"
  },
  "devDependencies": {
    "vitest": "^4.1.11",
    "supertest": "^7.0.0"
  }
}
```

No SQLite package dependency — `node:sqlite` is a Node 24 built-in (`import { DatabaseSync } from 'node:sqlite'`), and `node-fetch` is dropped since Node 24 has a global `fetch`.

- [ ] **Step 3: Create root orchestration package.json**

```json
{
  "name": "hq",
  "private": true,
  "scripts": {
    "build": "npm install --prefix client && npm run build --prefix client",
    "start": "npm install --prefix server && node server/index.js",
    "dev:client": "npm run dev --prefix client",
    "dev:server": "node server/index.js",
    "test:server": "npm test --prefix server"
  }
}
```

- [ ] **Step 4: Create `.gitignore`**

```
node_modules/
client/dist/
server/data/
.env
```

- [ ] **Step 5: Create `.env.example`**

```
APP_PASSWORD_HASH=
SESSION_SECRET=
ALPHA_VANTAGE_API_KEY=
MAX_DAILY_REQUESTS=22
DB_PATH=./server/data/hq.db
PORT=3000
```

- [ ] **Step 6: Install dependencies and commit**

```bash
npm install --prefix server
npm install --prefix client
git add -A
git commit -m "chore: scaffold client/server workspaces"
```

---

## Task 2: SQLite schema & connection module

**Files:**
- Create: `server/db.js`
- Test: `server/db.test.js`

**Interfaces:**
- Produces: `createDb(path)` → `node:sqlite` `DatabaseSync` instance with schema applied and seed rows inserted. `path === ':memory:'` for tests.

- [ ] **Step 1: Write the failing test**

```js
// server/db.test.js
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test --prefix server -- db.test.js`
Expected: FAIL — `createDb` is not defined / module not found.

- [ ] **Step 3: Implement `server/db.js`**

```js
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test --prefix server -- db.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/db.js server/db.test.js
git commit -m "feat: add SQLite schema and connection module"
```

---

## Task 3: Auth (session + login + requireAuth middleware)

**Files:**
- Create: `server/auth.js`, `server/sessionStore.js`
- Test: `server/auth.test.js`, `server/sessionStore.test.js`

**Interfaces:**
- Consumes: `createDb` from Task 2 (for test setup, and `sessionStore.js`'s own table creation).
- Produces: `buildSessionMiddleware(secret, store)` → express-session middleware; `loginRouter(passwordHash)` → Express router with `POST /login`; `requireAuth(req, res, next)` middleware that 401s without a valid session; `createSessionStore(db)` → an `express-session`-compatible `Store` backed by a `sessions` table on the same SQLite db, so sessions survive server restarts (spec: Auth — "SQLite session store so sessions survive server restarts"). No external session-store package — `node:sqlite`'s `DatabaseSync` needs nothing beyond the `prepare/run/get` calls already used elsewhere.

- [ ] **Step 1: Write the failing test**

```js
// server/auth.test.js
import { describe, it, expect } from 'vitest';
import express from 'express';
import request from 'supertest';
import bcrypt from 'bcrypt';
import { buildSessionMiddleware, loginRouter, requireAuth } from './auth.js';

function buildApp(hash) {
  const app = express();
  app.use(express.json());
  app.use(buildSessionMiddleware('test-secret'));
  app.use('/api', loginRouter(hash));
  app.get('/api/protected', requireAuth, (req, res) => res.json({ ok: true }));
  return app;
}

describe('auth', () => {
  it('rejects protected routes without login', async () => {
    const hash = await bcrypt.hash('correct-horse', 10);
    const app = buildApp(hash);
    const res = await request(app).get('/api/protected');
    expect(res.status).toBe(401);
  });

  it('allows access after a correct login, using the session cookie', async () => {
    const hash = await bcrypt.hash('correct-horse', 10);
    const app = buildApp(hash);
    const agent = request.agent(app);
    const login = await agent.post('/api/login').send({ password: 'correct-horse' });
    expect(login.status).toBe(200);
    const protectedRes = await agent.get('/api/protected');
    expect(protectedRes.status).toBe(200);
  });

  it('rejects a wrong password', async () => {
    const hash = await bcrypt.hash('correct-horse', 10);
    const app = buildApp(hash);
    const res = await request(app).post('/api/login').send({ password: 'wrong' });
    expect(res.status).toBe(401);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test --prefix server -- auth.test.js`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `server/auth.js`**

```js
import session from 'express-session';
import bcrypt from 'bcrypt';
import express from 'express';

export function buildSessionMiddleware(secret, store) {
  return session({
    secret,
    resave: false,
    saveUninitialized: false,
    store,
    cookie: { httpOnly: true, maxAge: 1000 * 60 * 60 * 24 * 30 },
  });
}

export function loginRouter(passwordHash) {
  const router = express.Router();
  router.post('/login', async (req, res) => {
    const { password } = req.body || {};
    if (!password || !(await bcrypt.compare(password, passwordHash))) {
      return res.status(401).json({ error: 'Invalid password' });
    }
    req.session.authenticated = true;
    res.json({ ok: true });
  });
  return router;
}

export function requireAuth(req, res, next) {
  if (req.session && req.session.authenticated) return next();
  res.status(401).json({ error: 'Not authenticated' });
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test --prefix server -- auth.test.js`
Expected: PASS

- [ ] **Step 5: Write the failing session-store test**

```js
// server/sessionStore.test.js
import { describe, it, expect, vi } from 'vitest';
import { createDb } from './db.js';
import { createSessionStore } from './sessionStore.js';

describe('createSessionStore', () => {
  it('round-trips a session through set/get', () => {
    const db = createDb(':memory:');
    const store = createSessionStore(db);
    const sess = { cookie: { expires: new Date(Date.now() + 60000) }, authenticated: true };
    store.set('sid1', sess, (err) => {
      expect(err).toBeFalsy();
      store.get('sid1', (err2, loaded) => {
        expect(err2).toBeFalsy();
        expect(loaded).toEqual(sess);
      });
    });
  });

  it('returns null for a missing session', () => {
    const db = createDb(':memory:');
    const store = createSessionStore(db);
    const cb = vi.fn();
    store.get('missing', cb);
    expect(cb).toHaveBeenCalledWith(null, null);
  });

  it('removes a session on destroy', () => {
    const db = createDb(':memory:');
    const store = createSessionStore(db);
    const sess = { cookie: {}, authenticated: true };
    store.set('sid2', sess, () => {
      store.destroy('sid2', () => {
        const cb = vi.fn();
        store.get('sid2', cb);
        expect(cb).toHaveBeenCalledWith(null, null);
      });
    });
  });

  it('treats an expired session as missing', () => {
    const db = createDb(':memory:');
    const store = createSessionStore(db);
    const sess = { cookie: { expires: new Date(Date.now() - 1000) }, authenticated: true };
    store.set('sid3', sess, () => {
      const cb = vi.fn();
      store.get('sid3', cb);
      expect(cb).toHaveBeenCalledWith(null, null);
    });
  });
});
```

- [ ] **Step 6: Run test to verify it fails**

Run: `npm test --prefix server -- sessionStore.test.js`
Expected: FAIL — module not found.

- [ ] **Step 7: Implement `server/sessionStore.js`**

```js
import session from 'express-session';

class SqliteSessionStore extends session.Store {
  constructor(db) {
    super();
    this.db = db;
    db.exec(`CREATE TABLE IF NOT EXISTS sessions (
      sid TEXT PRIMARY KEY,
      sess TEXT NOT NULL,
      expires INTEGER
    )`);
  }

  get(sid, cb) {
    try {
      const row = this.db.prepare('SELECT sess, expires FROM sessions WHERE sid = ?').get(sid);
      if (!row) return cb(null, null);
      if (row.expires && row.expires < Date.now()) {
        this.db.prepare('DELETE FROM sessions WHERE sid = ?').run(sid);
        return cb(null, null);
      }
      cb(null, JSON.parse(row.sess));
    } catch (err) {
      cb(err);
    }
  }

  set(sid, sess, cb) {
    try {
      const expires = sess.cookie && sess.cookie.expires
        ? new Date(sess.cookie.expires).getTime()
        : Date.now() + 1000 * 60 * 60 * 24;
      const json = JSON.stringify(sess);
      this.db.prepare(
        `INSERT INTO sessions (sid, sess, expires) VALUES (?, ?, ?)
         ON CONFLICT(sid) DO UPDATE SET sess = excluded.sess, expires = excluded.expires`
      ).run(sid, json, expires);
      cb(null);
    } catch (err) {
      cb(err);
    }
  }

  destroy(sid, cb) {
    try {
      this.db.prepare('DELETE FROM sessions WHERE sid = ?').run(sid);
      cb(null);
    } catch (err) {
      cb(err);
    }
  }
}

export function createSessionStore(db) {
  return new SqliteSessionStore(db);
}
```

- [ ] **Step 8: Run test to verify it passes**

Run: `npm test --prefix server -- sessionStore.test.js`
Expected: PASS

- [ ] **Step 9: Commit**

```bash
git add server/auth.js server/auth.test.js server/sessionStore.js server/sessionStore.test.js
git commit -m "feat: add password-gate auth with SQLite-backed session store"
```

---

## Task 4: API budget guard + Alpha Vantage client

**Files:**
- Create: `server/alphaVantage.js`
- Test: `server/alphaVantage.test.js`

**Interfaces:**
- Consumes: `createDb` from Task 2.
- Produces: `canMakeRequest(db, maxDaily)`, `recordRequest(db)`, `fetchQuote(db, symbol, { fetchImpl, apiKey, maxDaily })` → `{ price, changePct } | { error: 'quota_exceeded' }`, `fetchNews(db, { fetchImpl, apiKey, maxDaily })` → `{ articles } | { error: 'quota_exceeded' }`, `computeCadenceMinutes(tickerCount, dailyBudgetForPrices, marketSessionMinutes)`.

- [ ] **Step 1: Write the failing tests**

```js
// server/alphaVantage.test.js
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test --prefix server -- alphaVantage.test.js`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `server/alphaVantage.js`**

```js
function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

export function getUsage(db) {
  const row = db.prepare('SELECT count FROM api_usage WHERE date = ?').get(todayKey());
  return row ? row.count : 0;
}

export function canMakeRequest(db, maxDaily) {
  return getUsage(db) < maxDaily;
}

export function recordRequest(db) {
  const date = todayKey();
  db.prepare(
    `INSERT INTO api_usage (date, count) VALUES (?, 1)
     ON CONFLICT(date) DO UPDATE SET count = count + 1`
  ).run(date);
}

export async function fetchQuote(db, symbol, { fetchImpl, apiKey, maxDaily }) {
  if (!canMakeRequest(db, maxDaily)) return { error: 'quota_exceeded' };
  const url = `https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=${encodeURIComponent(symbol)}&apikey=${apiKey}`;
  const res = await fetchImpl(url);
  recordRequest(db);
  const data = await res.json();
  const quote = data['Global Quote'] || {};
  const price = parseFloat(quote['05. price']);
  const changePct = parseFloat(String(quote['10. change percent'] || '').replace('%', ''));
  return { price, changePct };
}

export async function fetchNews(db, { fetchImpl, apiKey, maxDaily }) {
  if (!canMakeRequest(db, maxDaily)) return { error: 'quota_exceeded' };
  const url = `https://www.alphavantage.co/query?function=NEWS_SENTIMENT&apikey=${apiKey}`;
  const res = await fetchImpl(url);
  recordRequest(db);
  const data = await res.json();
  return { articles: data.feed || [] };
}

export function computeCadenceMinutes(tickerCount, dailyBudgetForPrices, marketSessionMinutes = 390) {
  if (tickerCount <= 0) return marketSessionMinutes;
  const cyclesPerDay = Math.max(1, Math.floor(dailyBudgetForPrices / tickerCount));
  const interval = Math.ceil(marketSessionMinutes / cyclesPerDay);
  return Math.min(marketSessionMinutes, Math.max(30, interval));
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test --prefix server -- alphaVantage.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/alphaVantage.js server/alphaVantage.test.js
git commit -m "feat: add Alpha Vantage client with shared daily budget guard"
```

---

## Task 5: Tickers + price routes

**Files:**
- Create: `server/routes/tickers.js`
- Test: `server/routes/tickers.test.js`

**Interfaces:**
- Consumes: `createDb` (Task 2).
- Produces: `tickersRouter(db)` mounted at `/api/tickers` — `GET /` (list with cached price joined), `POST /` `{symbol}` (add, appends to sort order), `DELETE /:symbol`.

- [ ] **Step 1: Write the failing test**

```js
// server/routes/tickers.test.js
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test --prefix server -- routes/tickers.test.js`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `server/routes/tickers.js`**

```js
import express from 'express';

export function tickersRouter(db) {
  const router = express.Router();

  router.get('/', (req, res) => {
    const rows = db.prepare(
      `SELECT t.symbol, p.price, p.change_pct, p.updated_at
       FROM tickers t LEFT JOIN price_cache p ON p.symbol = t.symbol
       ORDER BY t.sort_order ASC`
    ).all();
    res.json(rows.map(r => ({
      symbol: r.symbol,
      price: r.price ?? null,
      changePct: r.change_pct ?? null,
      updatedAt: r.updated_at ?? null,
    })));
  });

  router.post('/', (req, res) => {
    const symbol = String(req.body?.symbol || '').trim().toUpperCase();
    if (!symbol) return res.status(400).json({ error: 'symbol is required' });
    const existing = db.prepare('SELECT 1 FROM tickers WHERE symbol = ?').get(symbol);
    if (existing) return res.status(409).json({ error: 'symbol already tracked' });
    const { max } = db.prepare('SELECT MAX(sort_order) as max FROM tickers').get();
    db.prepare('INSERT INTO tickers (symbol, sort_order) VALUES (?, ?)')
      .run(symbol, (max ?? -1) + 1);
    res.status(201).json({ symbol });
  });

  router.delete('/:symbol', (req, res) => {
    const symbol = req.params.symbol.toUpperCase();
    db.prepare('DELETE FROM tickers WHERE symbol = ?').run(symbol);
    db.prepare('DELETE FROM price_cache WHERE symbol = ?').run(symbol);
    res.json({ ok: true });
  });

  return router;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test --prefix server -- routes/tickers.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/routes/tickers.js server/routes/tickers.test.js
git commit -m "feat: add tickers CRUD route with cached price join"
```

---

## Task 6: Todos routes

**Files:**
- Create: `server/routes/todos.js`
- Test: `server/routes/todos.test.js`

**Interfaces:**
- Produces: `todosRouter(db)` at `/api/todos` — `GET /`, `POST /` `{text, dueTime}`, `PATCH /:id` `{done}`, `DELETE /:id`.

- [ ] **Step 1: Write the failing test**

```js
// server/routes/todos.test.js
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test --prefix server -- routes/todos.test.js`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `server/routes/todos.js`**

```js
import express from 'express';

export function todosRouter(db) {
  const router = express.Router();

  router.get('/', (req, res) => {
    const rows = db.prepare('SELECT * FROM todos ORDER BY sort_order ASC').all();
    res.json(rows.map(r => ({
      id: r.id, text: r.text, dueTime: r.due_time, done: !!r.done,
    })));
  });

  router.post('/', (req, res) => {
    const text = String(req.body?.text || '').trim();
    if (!text) return res.status(400).json({ error: 'text is required' });
    const dueTime = req.body?.dueTime || null;
    const { max } = db.prepare('SELECT MAX(sort_order) as max FROM todos').get();
    const info = db.prepare(
      'INSERT INTO todos (text, due_time, done, sort_order) VALUES (?, ?, 0, ?)'
    ).run(text, dueTime, (max ?? -1) + 1);
    res.status(201).json({ id: info.lastInsertRowid, text, dueTime, done: false });
  });

  router.patch('/:id', (req, res) => {
    const id = Number(req.params.id);
    if (typeof req.body?.done !== 'boolean') {
      return res.status(400).json({ error: 'done must be boolean' });
    }
    db.prepare('UPDATE todos SET done = ? WHERE id = ?').run(req.body.done ? 1 : 0, id);
    res.json({ ok: true });
  });

  router.delete('/:id', (req, res) => {
    db.prepare('DELETE FROM todos WHERE id = ?').run(Number(req.params.id));
    res.json({ ok: true });
  });

  return router;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test --prefix server -- routes/todos.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/routes/todos.js server/routes/todos.test.js
git commit -m "feat: add todos CRUD route"
```

---

## Task 7: Approvals routes

**Files:**
- Create: `server/routes/approvals.js`
- Test: `server/routes/approvals.test.js`

**Interfaces:**
- Produces: `approvalsRouter(db)` at `/api/approvals` — `GET /`, `POST /` `{title, description}`, `PATCH /:id` `{status: 'accepted'|'rejected'}`.

- [ ] **Step 1: Write the failing test**

```js
// server/routes/approvals.test.js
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
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test --prefix server -- routes/approvals.test.js`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `server/routes/approvals.js`**

```js
import express from 'express';

const VALID_STATUSES = new Set(['pending', 'accepted', 'rejected']);

export function approvalsRouter(db) {
  const router = express.Router();

  router.get('/', (req, res) => {
    const rows = db.prepare('SELECT * FROM approvals ORDER BY id DESC').all();
    res.json(rows.map(r => ({
      id: r.id, title: r.title, description: r.description,
      status: r.status, resolvedAt: r.resolved_at,
    })));
  });

  router.post('/', (req, res) => {
    const title = String(req.body?.title || '').trim();
    if (!title) return res.status(400).json({ error: 'title is required' });
    const description = req.body?.description || null;
    const info = db.prepare(
      "INSERT INTO approvals (title, description, status) VALUES (?, ?, 'pending')"
    ).run(title, description);
    res.status(201).json({
      id: info.lastInsertRowid, title, description, status: 'pending', resolvedAt: null,
    });
  });

  router.patch('/:id', (req, res) => {
    const status = req.body?.status;
    if (!VALID_STATUSES.has(status) || status === 'pending') {
      return res.status(400).json({ error: 'status must be accepted or rejected' });
    }
    db.prepare('UPDATE approvals SET status = ?, resolved_at = ? WHERE id = ?')
      .run(status, new Date().toISOString(), Number(req.params.id));
    res.json({ ok: true });
  });

  return router;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test --prefix server -- routes/approvals.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/routes/approvals.js server/routes/approvals.test.js
git commit -m "feat: add approvals route with accept/reject"
```

---

## Task 8: Focus areas routes

**Files:**
- Create: `server/routes/focusAreas.js`
- Test: `server/routes/focusAreas.test.js`

**Interfaces:**
- Produces: `focusAreasRouter(db)` at `/api/focus-areas` — `GET /`, `PATCH /:id` `{percent}` (0-100).

- [ ] **Step 1: Write the failing test**

```js
// server/routes/focusAreas.test.js
import { describe, it, expect, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createDb } from '../db.js';
import { focusAreasRouter } from './focusAreas.js';

let app, db;
beforeEach(() => {
  db = createDb(':memory:');
  app = express();
  app.use(express.json());
  app.use('/api/focus-areas', focusAreasRouter(db));
});

describe('focus areas router', () => {
  it('lists the four seeded areas at 0 percent', async () => {
    const res = await request(app).get('/api/focus-areas');
    expect(res.body).toHaveLength(4);
    expect(res.body.every(a => a.percent === 0)).toBe(true);
  });

  it('updates percent for one area', async () => {
    const list = await request(app).get('/api/focus-areas');
    const recruiting = list.body.find(a => a.name === 'Recruiting');
    const patch = await request(app).patch(`/api/focus-areas/${recruiting.id}`).send({ percent: 65 });
    expect(patch.status).toBe(200);
    const after = await request(app).get('/api/focus-areas');
    expect(after.body.find(a => a.id === recruiting.id).percent).toBe(65);
  });

  it('rejects an out-of-range percent', async () => {
    const list = await request(app).get('/api/focus-areas');
    const id = list.body[0].id;
    const patch = await request(app).patch(`/api/focus-areas/${id}`).send({ percent: 150 });
    expect(patch.status).toBe(400);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test --prefix server -- routes/focusAreas.test.js`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `server/routes/focusAreas.js`**

```js
import express from 'express';

export function focusAreasRouter(db) {
  const router = express.Router();

  router.get('/', (req, res) => {
    const rows = db.prepare('SELECT * FROM focus_areas ORDER BY id ASC').all();
    res.json(rows);
  });

  router.patch('/:id', (req, res) => {
    const percent = Number(req.body?.percent);
    if (!Number.isInteger(percent) || percent < 0 || percent > 100) {
      return res.status(400).json({ error: 'percent must be an integer 0-100' });
    }
    db.prepare('UPDATE focus_areas SET percent = ? WHERE id = ?')
      .run(percent, Number(req.params.id));
    res.json({ ok: true });
  });

  return router;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test --prefix server -- routes/focusAreas.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/routes/focusAreas.js server/routes/focusAreas.test.js
git commit -m "feat: add focus areas route with editable percent"
```

---

## Task 9: Projects routes + quick-log parser

**Files:**
- Create: `server/routes/projects.js`, `server/quickLog.js`
- Test: `server/quickLog.test.js`, `server/routes/projects.test.js`

**Interfaces:**
- Produces: `parseQuickLog(input, projectNames)` → `{ projectName, update } | null`; `projectsRouter(db)` at `/api/projects` — `GET /`, `POST /` `{name, status?, nextStep?}`, `PATCH /:id` `{status?, nextStep?}`, `POST /quick-log` `{text}`.

- [ ] **Step 1: Write the failing parser test**

```js
// server/quickLog.test.js
import { describe, it, expect } from 'vitest';
import { parseQuickLog } from './quickLog.js';

describe('parseQuickLog', () => {
  const names = ['Idea Council Video', 'HQ Build'];

  it('matches an exact project name case-insensitively', () => {
    expect(parseQuickLog('hq build: pushed the projects table', names)).toEqual({
      projectName: 'HQ Build',
      update: 'pushed the projects table',
    });
  });

  it('returns null when no project matches', () => {
    expect(parseQuickLog('Unrelated Thing: did stuff', names)).toBeNull();
  });

  it('returns null without a colon separator', () => {
    expect(parseQuickLog('HQ Build did stuff', names)).toBeNull();
  });

  it('returns null when the update text is empty', () => {
    expect(parseQuickLog('HQ Build:', names)).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test --prefix server -- quickLog.test.js`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `server/quickLog.js`**

```js
export function parseQuickLog(input, projectNames) {
  const idx = input.indexOf(':');
  if (idx === -1) return null;
  const namePart = input.slice(0, idx).trim();
  const updatePart = input.slice(idx + 1).trim();
  if (!namePart || !updatePart) return null;
  const match = projectNames.find(n => n.toLowerCase() === namePart.toLowerCase());
  if (!match) return null;
  return { projectName: match, update: updatePart };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test --prefix server -- quickLog.test.js`
Expected: PASS

- [ ] **Step 5: Write the failing projects route test**

```js
// server/routes/projects.test.js
import { describe, it, expect, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createDb } from '../db.js';
import { projectsRouter } from './projects.js';

let app, db;
beforeEach(() => {
  db = createDb(':memory:');
  app = express();
  app.use(express.json());
  app.use('/api/projects', projectsRouter(db));
});

describe('projects router', () => {
  it('creates a project defaulting to planning status', async () => {
    const res = await request(app).post('/api/projects').send({ name: 'HQ Build' });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('planning');
  });

  it('rejects an invalid status on create', async () => {
    const res = await request(app).post('/api/projects').send({ name: 'X', status: 'bogus' });
    expect(res.status).toBe(400);
  });

  it('updates status via PATCH', async () => {
    const create = await request(app).post('/api/projects').send({ name: 'HQ Build' });
    const patch = await request(app).patch(`/api/projects/${create.body.id}`).send({ status: 'scripting' });
    expect(patch.status).toBe(200);
    const res = await request(app).get('/api/projects');
    expect(res.body[0].status).toBe('scripting');
  });

  it('applies a matching quick-log line to next_step and logs it, without touching status', async () => {
    const create = await request(app).post('/api/projects').send({ name: 'HQ Build', status: 'scripting' });
    const log = await request(app).post('/api/projects/quick-log').send({ text: 'HQ Build: wired up the API budget guard' });
    expect(log.status).toBe(200);
    expect(log.body.matched).toBe(true);
    const res = await request(app).get('/api/projects');
    expect(res.body[0].nextStep).toBe('wired up the API budget guard');
    expect(res.body[0].status).toBe('scripting');
  });

  it('reports no match for an unrecognized project name', async () => {
    await request(app).post('/api/projects').send({ name: 'HQ Build' });
    const log = await request(app).post('/api/projects/quick-log').send({ text: 'Nonexistent: did a thing' });
    expect(log.status).toBe(200);
    expect(log.body.matched).toBe(false);
  });
});
```

- [ ] **Step 6: Run test to verify it fails**

Run: `npm test --prefix server -- routes/projects.test.js`
Expected: FAIL — module not found.

- [ ] **Step 7: Implement `server/routes/projects.js`**

```js
import express from 'express';
import { parseQuickLog } from '../quickLog.js';

const VALID_STATUSES = new Set(['planning', 'scripting', 'rendering', 'review', 'published']);

export function projectsRouter(db) {
  const router = express.Router();

  router.get('/', (req, res) => {
    const rows = db.prepare('SELECT * FROM projects ORDER BY id ASC').all();
    res.json(rows.map(r => ({
      id: r.id, name: r.name, status: r.status,
      nextStep: r.next_step, lastUpdated: r.last_updated,
    })));
  });

  router.post('/', (req, res) => {
    const name = String(req.body?.name || '').trim();
    if (!name) return res.status(400).json({ error: 'name is required' });
    const status = req.body?.status || 'planning';
    if (!VALID_STATUSES.has(status)) return res.status(400).json({ error: 'invalid status' });
    const nextStep = req.body?.nextStep || null;
    const now = new Date().toISOString();
    const info = db.prepare(
      'INSERT INTO projects (name, status, next_step, last_updated) VALUES (?, ?, ?, ?)'
    ).run(name, status, nextStep, now);
    res.status(201).json({ id: info.lastInsertRowid, name, status, nextStep, lastUpdated: now });
  });

  router.patch('/:id', (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM projects WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'not found' });
    const status = req.body?.status ?? existing.status;
    if (!VALID_STATUSES.has(status)) return res.status(400).json({ error: 'invalid status' });
    const nextStep = req.body?.nextStep ?? existing.next_step;
    db.prepare('UPDATE projects SET status = ?, next_step = ?, last_updated = ? WHERE id = ?')
      .run(status, nextStep, new Date().toISOString(), id);
    res.json({ ok: true });
  });

  router.post('/quick-log', (req, res) => {
    const text = String(req.body?.text || '');
    const names = db.prepare('SELECT name FROM projects').all().map(r => r.name);
    const parsed = parseQuickLog(text, names);
    if (!parsed) return res.json({ matched: false });
    const project = db.prepare('SELECT * FROM projects WHERE name = ?').get(parsed.projectName);
    const now = new Date().toISOString();
    db.prepare('UPDATE projects SET next_step = ?, last_updated = ? WHERE id = ?')
      .run(parsed.update, now, project.id);
    db.prepare('INSERT INTO project_logs (project_id, raw_text, created_at) VALUES (?, ?, ?)')
      .run(project.id, text, now);
    res.json({ matched: true, projectName: parsed.projectName });
  });

  return router;
}
```

- [ ] **Step 8: Run test to verify it passes**

Run: `npm test --prefix server -- routes/projects.test.js`
Expected: PASS

- [ ] **Step 9: Commit**

```bash
git add server/quickLog.js server/quickLog.test.js server/routes/projects.js server/routes/projects.test.js
git commit -m "feat: add projects route with quick-log parser"
```

---

## Task 10: News route + finance-first tag/selection logic

**Files:**
- Create: `server/news.js`, `server/routes/news.js`
- Test: `server/news.test.js`, `server/routes/news.test.js`

**Interfaces:**
- Produces: `classifyTag(topics)` → `'macro'|'equity'|'jobs'|null`; `selectTopNews(articles, maxCount)` → `[{headline, tag, url}]`; `newsRouter(db)` at `/api/news` — `GET /` (reads `news_cache`).

- [ ] **Step 1: Write the failing selection-logic test**

```js
// server/news.test.js
import { describe, it, expect } from 'vitest';
import { classifyTag, selectTopNews } from './news.js';

describe('classifyTag', () => {
  it('tags macro topics', () => {
    expect(classifyTag([{ topic: 'economy_macro', relevance_score: '0.9' }])).toBe('macro');
  });
  it('tags equity topics', () => {
    expect(classifyTag([{ topic: 'earnings', relevance_score: '0.8' }])).toBe('equity');
  });
  it('returns null for unrelated topics', () => {
    expect(classifyTag([{ topic: 'lifestyle', relevance_score: '0.5' }])).toBeNull();
  });
});

describe('selectTopNews', () => {
  it('prioritizes finance articles and caps the total', () => {
    const articles = [
      { title: 'Fed holds rates steady', topics: [{ topic: 'economy_monetary', relevance_score: '0.95' }], overall_sentiment_score: 0.1 },
      { title: 'Local bakery wins award', topics: [], overall_sentiment_score: 0.05, relevance_score_overall: 0.2 },
      { title: 'Big tech earnings beat', topics: [{ topic: 'earnings', relevance_score: '0.9' }], overall_sentiment_score: 0.3 },
      { title: 'Minor blog post', topics: [], overall_sentiment_score: 0.01, relevance_score_overall: 0.1 },
    ];
    const result = selectTopNews(articles, 5);
    expect(result.length).toBeLessThanOrEqual(5);
    expect(result[0].headline).toBe('Fed holds rates steady');
    expect(result.some(a => a.headline === 'Local bakery wins award')).toBe(false);
  });

  it('never returns more than maxCount items', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({
      title: `Story ${i}`,
      topics: [{ topic: 'financial_markets', relevance_score: '0.5' }],
      overall_sentiment_score: 0.1,
    }));
    expect(selectTopNews(many, 5)).toHaveLength(5);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test --prefix server -- news.test.js`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `server/news.js`**

```js
const FINANCE_TOPICS = [
  'financial_markets', 'economy_macro', 'economy_monetary',
  'earnings', 'ipo', 'mergers_and_acquisitions',
];
const MACRO_TOPICS = ['economy_macro', 'economy_monetary'];
const EQUITY_TOPICS = ['earnings', 'financial_markets', 'ipo', 'mergers_and_acquisitions'];
const JOBS_TOPICS = ['economy_fiscal', 'manufacturing'];

export function classifyTag(topics) {
  const names = (topics || []).map(t => t.topic);
  if (names.some(t => MACRO_TOPICS.includes(t))) return 'macro';
  if (names.some(t => EQUITY_TOPICS.includes(t))) return 'equity';
  if (names.some(t => JOBS_TOPICS.includes(t))) return 'jobs';
  return null;
}

export function selectTopNews(articles, maxCount = 5) {
  const scored = articles.map(a => {
    const topics = a.topics || [];
    const tag = classifyTag(topics);
    const financeRelevance = topics
      .filter(t => FINANCE_TOPICS.includes(t.topic))
      .reduce((sum, t) => sum + parseFloat(t.relevance_score || 0), 0);
    return { ...a, tag, financeRelevance };
  });

  const finance = scored
    .filter(a => a.tag)
    .sort((a, b) => b.financeRelevance - a.financeRelevance);

  const major = scored
    .filter(a => !a.tag && (a.relevance_score_overall || 0) > 0.6);

  return [...finance, ...major]
    .slice(0, maxCount)
    .map(a => ({ headline: a.title, tag: a.tag || 'macro', url: a.url || null }));
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test --prefix server -- news.test.js`
Expected: PASS

- [ ] **Step 5: Write the failing news route test**

```js
// server/routes/news.test.js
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
});
```

- [ ] **Step 6: Run test to verify it fails**

Run: `npm test --prefix server -- routes/news.test.js`
Expected: FAIL — module not found.

- [ ] **Step 7: Implement `server/routes/news.js`**

```js
import express from 'express';

export function newsRouter(db) {
  const router = express.Router();
  router.get('/', (req, res) => {
    const rows = db.prepare(
      'SELECT headline, tag, url, fetched_at FROM news_cache ORDER BY fetched_at DESC LIMIT 5'
    ).all();
    res.json(rows.map(r => ({ headline: r.headline, tag: r.tag, url: r.url })));
  });
  return router;
}
```

- [ ] **Step 8: Run test to verify it passes**

Run: `npm test --prefix server -- routes/news.test.js`
Expected: PASS

- [ ] **Step 9: Commit**

```bash
git add server/news.js server/news.test.js server/routes/news.js server/routes/news.test.js
git commit -m "feat: add finance-first news selection and serving route"
```

---

## Task 11: Connectors + metrics aggregation route

**Files:**
- Create: `server/routes/metrics.js`
- Test: `server/routes/metrics.test.js`

**Interfaces:**
- Produces: `metricsRouter(db)` at `/api/metrics` — `GET /` → `{ tasksRemaining, approvalsPending, activeProjects, connectorsLive, progressPercent }`.

- [ ] **Step 1: Write the failing test**

```js
// server/routes/metrics.test.js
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
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test --prefix server -- routes/metrics.test.js`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `server/routes/metrics.js`**

```js
import express from 'express';

export function metricsRouter(db) {
  const router = express.Router();
  router.get('/', (req, res) => {
    const { total: totalTodos } = db.prepare('SELECT COUNT(*) as total FROM todos').get();
    const { open: openTodos } = db.prepare('SELECT COUNT(*) as open FROM todos WHERE done = 0').get();
    const { total: totalApprovals } = db.prepare('SELECT COUNT(*) as total FROM approvals').get();
    const { pending: pendingApprovals } = db.prepare(
      "SELECT COUNT(*) as pending FROM approvals WHERE status = 'pending'"
    ).get();
    const { active } = db.prepare(
      "SELECT COUNT(*) as active FROM projects WHERE status != 'published'"
    ).get();
    const { live } = db.prepare('SELECT COUNT(*) as live FROM connectors WHERE is_live = 1').get();

    const totalUnits = totalTodos + totalApprovals;
    const doneUnits = (totalTodos - openTodos) + (totalApprovals - pendingApprovals);
    const progressPercent = totalUnits === 0 ? 0 : Math.round((doneUnits / totalUnits) * 100);

    res.json({
      tasksRemaining: openTodos,
      approvalsPending: pendingApprovals,
      activeProjects: active,
      connectorsLive: live,
      progressPercent,
    });
  });
  return router;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test --prefix server -- routes/metrics.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/routes/metrics.js server/routes/metrics.test.js
git commit -m "feat: add metrics aggregation route"
```

---

## Task 12: Background jobs + server entrypoint wiring

**Files:**
- Create: `server/jobs.js`, `server/app.js`, `server/index.js`
- Test: `server/app.test.js`

**Interfaces:**
- Consumes: every router/module from Tasks 2-11.
- Produces: `createApp(db, opts)` → Express app (used by tests and by `index.js`); `scheduleJobs(db, opts)` → starts price-refresh and daily-news timers, returns a `stop()` handle; `index.js` is the process entrypoint (not unit tested directly — covered by Task 22's deploy smoke test).

- [ ] **Step 1: Write the failing test for `createApp`**

```js
// server/app.test.js
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';
import { createDb } from './db.js';
import { createApp } from './app.js';

describe('createApp', () => {
  it('exposes a health check with no auth required', async () => {
    const db = createDb(':memory:');
    const app = createApp(db, { passwordHash: await bcrypt.hash('pw', 10), sessionSecret: 's' });
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
  });

  it('gates /api/metrics behind auth', async () => {
    const db = createDb(':memory:');
    const app = createApp(db, { passwordHash: await bcrypt.hash('pw', 10), sessionSecret: 's' });
    const res = await request(app).get('/api/metrics');
    expect(res.status).toBe(401);
  });

  it('serves metrics after login', async () => {
    const db = createDb(':memory:');
    const app = createApp(db, { passwordHash: await bcrypt.hash('pw', 10), sessionSecret: 's' });
    const agent = request.agent(app);
    await agent.post('/api/login').send({ password: 'pw' });
    const res = await agent.get('/api/metrics');
    expect(res.status).toBe(200);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test --prefix server -- app.test.js`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `server/app.js`**

```js
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { buildSessionMiddleware, loginRouter, requireAuth } from './auth.js';
import { tickersRouter } from './routes/tickers.js';
import { todosRouter } from './routes/todos.js';
import { approvalsRouter } from './routes/approvals.js';
import { focusAreasRouter } from './routes/focusAreas.js';
import { projectsRouter } from './routes/projects.js';
import { newsRouter } from './routes/news.js';
import { metricsRouter } from './routes/metrics.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp(db, { passwordHash, sessionSecret, sessionStore } = {}) {
  const app = express();
  app.use(express.json());
  app.use(buildSessionMiddleware(sessionSecret, sessionStore));

  app.get('/api/health', (req, res) => res.json({ ok: true }));
  app.use('/api', loginRouter(passwordHash));

  app.use('/api/tickers', requireAuth, tickersRouter(db));
  app.use('/api/todos', requireAuth, todosRouter(db));
  app.use('/api/approvals', requireAuth, approvalsRouter(db));
  app.use('/api/focus-areas', requireAuth, focusAreasRouter(db));
  app.use('/api/projects', requireAuth, projectsRouter(db));
  app.use('/api/news', requireAuth, newsRouter(db));
  app.use('/api/metrics', requireAuth, metricsRouter(db));

  const clientDist = path.join(__dirname, '..', 'client', 'dist');
  app.use(express.static(clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(clientDist, 'index.html'));
  });

  return app;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test --prefix server -- app.test.js`
Expected: PASS

- [ ] **Step 5: Implement `server/jobs.js`**

```js
import { fetchQuote, fetchNews, computeCadenceMinutes } from './alphaVantage.js';
import { selectTopNews } from './news.js';

function isMarketHoursNow() {
  const now = new Date();
  const et = new Date(now.toLocaleString('en-US', { timeZone: 'America/New_York' }));
  const day = et.getDay();
  if (day === 0 || day === 6) return false;
  const minutes = et.getHours() * 60 + et.getMinutes();
  return minutes >= 9 * 60 + 30 && minutes < 16 * 60;
}

async function refreshPrices(db, { apiKey, maxDaily, fetchImpl }) {
  if (!isMarketHoursNow()) return;
  const tickers = db.prepare('SELECT symbol FROM tickers').all().map(r => r.symbol);
  for (const symbol of tickers) {
    const result = await fetchQuote(db, symbol, { fetchImpl, apiKey, maxDaily });
    if (result.error) break;
    db.prepare(
      `INSERT INTO price_cache (symbol, price, change_pct, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(symbol) DO UPDATE SET price = ?, change_pct = ?, updated_at = ?`
    ).run(symbol, result.price, result.changePct, new Date().toISOString(),
          result.price, result.changePct, new Date().toISOString());
  }
}

async function refreshNews(db, { apiKey, maxDaily, fetchImpl }) {
  const result = await fetchNews(db, { fetchImpl, apiKey, maxDaily });
  if (result.error) return;
  const top = selectTopNews(result.articles, 5);
  const now = new Date().toISOString();
  db.prepare('DELETE FROM news_cache').run();
  const insert = db.prepare(
    'INSERT INTO news_cache (headline, tag, url, fetched_at) VALUES (?, ?, ?, ?)'
  );
  for (const item of top) insert.run(item.headline, item.tag, item.url, now);
}

export function scheduleJobs(db, { apiKey, maxDaily, fetchImpl = fetch, priceIntervalMs, newsIntervalMs = 24 * 60 * 60 * 1000 }) {
  const tickerCount = db.prepare('SELECT COUNT(*) as c FROM tickers').get().c;
  const priceBudget = Math.max(1, maxDaily - 3);
  const interval = priceIntervalMs ?? computeCadenceMinutes(tickerCount, priceBudget) * 60 * 1000;

  const priceTimer = setInterval(() => refreshPrices(db, { apiKey, maxDaily, fetchImpl }), interval);
  const newsTimer = setInterval(() => refreshNews(db, { apiKey, maxDaily, fetchImpl }), newsIntervalMs);
  refreshNews(db, { apiKey, maxDaily, fetchImpl });

  return {
    stop: () => { clearInterval(priceTimer); clearInterval(newsTimer); },
  };
}
```

- [ ] **Step 6: Implement `server/index.js`**

```js
import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { createDb } from './db.js';
import { createApp } from './app.js';
import { scheduleJobs } from './jobs.js';
import { createSessionStore } from './sessionStore.js';

const dbPath = process.env.DB_PATH || './data/hq.db';
if (dbPath !== ':memory:') {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
}
const db = createDb(dbPath);
const app = createApp(db, {
  passwordHash: process.env.APP_PASSWORD_HASH,
  sessionSecret: process.env.SESSION_SECRET,
  sessionStore: createSessionStore(db),
});

scheduleJobs(db, {
  apiKey: process.env.ALPHA_VANTAGE_API_KEY,
  maxDaily: parseInt(process.env.MAX_DAILY_REQUESTS || '22', 10),
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`HQ server listening on :${port}`));
```

- [ ] **Step 7: Add `dotenv` dependency**

```bash
npm install dotenv --prefix server
```

- [ ] **Step 8: Commit**

```bash
git add server/jobs.js server/app.js server/index.js server/app.test.js server/package.json server/package-lock.json
git commit -m "feat: wire background jobs and server entrypoint"
```

---

## Task 13: Client scaffold — Tailwind, fonts, API wrapper, App shell

**Files:**
- Modify: `client/index.html`, `client/src/main.tsx`, `client/src/App.tsx`
- Create: `client/tailwind.config.js`, `client/postcss.config.js`, `client/src/index.css`, `client/src/api.ts`

**Interfaces:**
- Produces: `api.ts` exports `apiGet(path)`, `apiPost(path, body)`, `apiPatch(path, body)`, `apiDelete(path)` — all `fetch` with `credentials: 'include'`, throwing on non-2xx with the server's `error` message.

- [ ] **Step 1: Install Tailwind and lucide-react**

```bash
npm install -D tailwindcss postcss autoprefixer --prefix client
npm install lucide-react --prefix client
```

- [ ] **Step 2: Configure Tailwind (`client/tailwind.config.js`)**

```js
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        heading: ['"Space Grotesk"', 'sans-serif'],
        body: ['Inter', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
      colors: {
        surface: { DEFAULT: '#0d1117', raised: '#151b23', border: '#232b36' },
        accent: { up: '#3fb950', down: '#f85149', neutral: '#8b949e' },
      },
    },
  },
  plugins: [],
};
```

- [ ] **Step 3: `client/postcss.config.js`**

```js
export default { plugins: { tailwindcss: {}, autoprefixer: {} } };
```

- [ ] **Step 4: `client/src/index.css`**

```css
@import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;700&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap');
@tailwind base;
@tailwind components;
@tailwind utilities;

body {
  @apply bg-surface text-slate-200 font-body;
}
```

- [ ] **Step 5: `client/src/api.ts`**

```ts
const BASE = '/api';

async function handle(res: Response) {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Request failed: ${res.status}`);
  }
  return res.json();
}

export function apiGet(path: string) {
  return fetch(`${BASE}${path}`, { credentials: 'include' }).then(handle);
}

export function apiPost(path: string, body?: unknown) {
  return fetch(`${BASE}${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  }).then(handle);
}

export function apiPatch(path: string, body?: unknown) {
  return fetch(`${BASE}${path}`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  }).then(handle);
}

export function apiDelete(path: string) {
  return fetch(`${BASE}${path}`, { method: 'DELETE', credentials: 'include' }).then(handle);
}
```

- [ ] **Step 6: Wire `App.tsx` to check auth on load and show a placeholder shell**

```tsx
// client/src/App.tsx
import { useEffect, useState } from 'react';
import { apiGet } from './api';
import Login from './components/Login';

export default function App() {
  const [authed, setAuthed] = useState<boolean | null>(null);

  useEffect(() => {
    apiGet('/metrics').then(() => setAuthed(true)).catch(() => setAuthed(false));
  }, []);

  if (authed === null) return null;
  if (!authed) return <Login onSuccess={() => setAuthed(true)} />;

  return (
    <div className="min-h-screen w-full bg-surface font-body">
      <div className="mx-auto w-full max-w-none px-6 py-4">
        <h1 className="font-heading text-2xl">HQ</h1>
      </div>
    </div>
  );
}
```

- [ ] **Step 7: Verify in browser**

Run `npm run dev --prefix client` (with the server running separately on :3000 and Vite proxying `/api` — add `server: { proxy: { '/api': 'http://localhost:3000' } }` to `client/vite.config.ts`). Confirm the page loads without console errors and shows the login form (Task 14 will build it out).

- [ ] **Step 8: Commit**

```bash
git add client/tailwind.config.js client/postcss.config.js client/src/index.css client/src/api.ts client/src/App.tsx client/vite.config.ts client/package.json client/package-lock.json
git commit -m "feat: scaffold Tailwind, fonts, and API client on the frontend"
```

---

## Task 14: Login screen

**Files:**
- Create: `client/src/components/Login.tsx`

**Interfaces:**
- Consumes: `apiPost` from `api.ts` (Task 13).
- Produces: `<Login onSuccess={() => void} />`.

- [ ] **Step 1: Implement `client/src/components/Login.tsx`**

```tsx
import { useState } from 'react';
import { apiPost } from '../api';

export default function Login({ onSuccess }: { onSuccess: () => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiPost('/login', { password });
      onSuccess();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-surface">
      <form onSubmit={handleSubmit} className="w-full max-w-sm rounded-lg border border-surface-border bg-surface-raised p-8">
        <h1 className="mb-6 font-heading text-3xl text-slate-100">HQ</h1>
        <input
          type="password"
          autoFocus
          value={password}
          onChange={e => setPassword(e.target.value)}
          placeholder="Password"
          className="w-full rounded border border-surface-border bg-surface px-3 py-2 text-slate-100 outline-none focus:border-slate-500"
        />
        {error && <p className="mt-2 text-sm text-accent-down">{error}</p>}
        <button
          type="submit"
          disabled={submitting}
          className="mt-4 w-full rounded bg-slate-100 py-2 font-medium text-surface disabled:opacity-50"
        >
          {submitting ? 'Signing in…' : 'Enter'}
        </button>
      </form>
    </div>
  );
}
```

- [ ] **Step 2: Verify in browser**

With the server running (set `APP_PASSWORD_HASH` via a quick `node -e "console.log(require('bcrypt').hashSync('test123', 10))"` and put it in `server/.env`), load the client, submit the wrong password (see inline error), then the right one (form disappears, blank shell shows).

- [ ] **Step 3: Commit**

```bash
git add client/src/components/Login.tsx
git commit -m "feat: add login screen"
```

---

## Task 15: Header + Metrics row

**Files:**
- Create: `client/src/components/Header.tsx`, `client/src/components/MetricsRow.tsx`, `client/src/lib/marketHours.ts`
- Modify: `client/src/App.tsx`

**Interfaces:**
- Consumes: `apiGet` (Task 13).
- Produces: `isMarketOpen(date: Date) => boolean` in `marketHours.ts`; `<Header pendingApprovals={number} />`; `<MetricsRow metrics={Metrics} />`.

- [ ] **Step 1: Implement `client/src/lib/marketHours.ts`**

```ts
export function isMarketOpen(date: Date): boolean {
  const et = new Date(date.toLocaleString('en-US', { timeZone: 'America/New_York' }));
  const day = et.getDay();
  if (day === 0 || day === 6) return false;
  const minutes = et.getHours() * 60 + et.getMinutes();
  return minutes >= 9 * 60 + 30 && minutes < 16 * 60;
}
```

- [ ] **Step 2: Implement `client/src/components/Header.tsx`**

```tsx
import { useEffect, useState } from 'react';
import { CircleDot, Bell } from 'lucide-react';
import { isMarketOpen } from '../lib/marketHours';

export default function Header({ pendingApprovals }: { pendingApprovals: number }) {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const open = isMarketOpen(now);

  return (
    <header className="flex w-full items-center justify-between border-b border-surface-border px-6 py-4">
      <div className="flex items-baseline gap-3">
        <span className="font-heading text-2xl tracking-tight text-slate-100">HQ</span>
        <span className="font-mono text-sm text-slate-400">
          {now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
        </span>
        <span className="text-sm text-slate-500">
          {now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <span className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
          open ? 'border-accent-up/30 bg-accent-up/10 text-accent-up' : 'border-accent-down/30 bg-accent-down/10 text-accent-down'
        }`}>
          <CircleDot size={12} />
          {open ? 'Market Open' : 'Market Closed'}
        </span>
        <span className="flex items-center gap-1.5 rounded-full border border-surface-border bg-surface-raised px-3 py-1 text-xs font-medium text-slate-300">
          <Bell size={12} />
          {pendingApprovals} pending
        </span>
      </div>
    </header>
  );
}
```

- [ ] **Step 3: Implement `client/src/components/MetricsRow.tsx`**

```tsx
import { ListChecks, Bell, FolderKanban, Plug } from 'lucide-react';

export type Metrics = {
  tasksRemaining: number;
  approvalsPending: number;
  activeProjects: number;
  connectorsLive: number;
};

const CARDS = [
  { key: 'tasksRemaining', label: 'Tasks Remaining', icon: ListChecks, color: 'text-sky-400' },
  { key: 'approvalsPending', label: 'Approvals Pending', icon: Bell, color: 'text-amber-400' },
  { key: 'activeProjects', label: 'Active Projects', icon: FolderKanban, color: 'text-violet-400' },
  { key: 'connectorsLive', label: 'Connectors Live', icon: Plug, color: 'text-emerald-400' },
] as const;

export default function MetricsRow({ metrics }: { metrics: Metrics }) {
  return (
    <div className="grid w-full grid-cols-2 gap-3 px-6 py-4 sm:grid-cols-4">
      {CARDS.map(({ key, label, icon: Icon, color }) => (
        <div key={key} className="rounded-lg border border-surface-border bg-surface-raised p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs uppercase tracking-wide text-slate-500">{label}</span>
            <Icon size={16} className={color} />
          </div>
          <div className="mt-2 font-heading text-3xl text-slate-100">{metrics[key]}</div>
        </div>
      ))}
    </div>
  );
}
```

- [ ] **Step 4: Wire both into `App.tsx`**

```tsx
// client/src/App.tsx
import { useEffect, useState } from 'react';
import { apiGet } from './api';
import Login from './components/Login';
import Header from './components/Header';
import MetricsRow, { Metrics } from './components/MetricsRow';

export default function App() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [metrics, setMetrics] = useState<Metrics | null>(null);

  useEffect(() => {
    apiGet('/metrics').then(m => { setMetrics(m); setAuthed(true); }).catch(() => setAuthed(false));
  }, []);

  if (authed === null) return null;
  if (!authed) return <Login onSuccess={() => apiGet('/metrics').then(m => { setMetrics(m); setAuthed(true); })} />;

  return (
    <div className="min-h-screen w-full bg-surface font-body">
      <Header pendingApprovals={metrics?.approvalsPending ?? 0} />
      {metrics && <MetricsRow metrics={metrics} />}
    </div>
  );
}
```

- [ ] **Step 5: Verify in browser**

Confirm the clock ticks every second, the market chip flips color correctly relative to current ET time, and the four metric cards render real counts from the API (seed a todo/approval via `curl` against `/api/todos` to see the numbers move).

- [ ] **Step 6: Commit**

```bash
git add client/src/components/Header.tsx client/src/components/MetricsRow.tsx client/src/lib/marketHours.ts client/src/App.tsx
git commit -m "feat: add header and metrics row"
```

---

## Task 16: Hero section — progress ring + morning briefing

**Files:**
- Create: `client/src/components/ProgressRing.tsx`, `client/src/components/MorningBriefing.tsx`
- Modify: `client/src/App.tsx`

**Interfaces:**
- Consumes: `apiGet('/news')`, `metrics.progressPercent`.
- Produces: `<ProgressRing percent={number} size={number} label={string} />` (reusable — also used by Task 17's donuts); `<MorningBriefing />`.

- [ ] **Step 1: Implement `client/src/components/ProgressRing.tsx`**

```tsx
export default function ProgressRing({
  percent, size = 200, strokeWidth = 14, label,
}: { percent: number; size?: number; strokeWidth?: number; label?: string }) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - percent / 100);

  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2} cy={size / 2} r={radius}
          strokeWidth={strokeWidth} className="stroke-surface-border" fill="none"
        />
        <circle
          cx={size / 2} cy={size / 2} r={radius}
          strokeWidth={strokeWidth} fill="none"
          className="stroke-accent-up" strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 0.6s ease' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-heading text-slate-100" style={{ fontSize: Math.round(size * 0.15) }}>
          {Math.round(percent)}%
        </span>
        {label && <span className="mt-1 text-xs text-slate-500">{label}</span>}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Implement `client/src/components/MorningBriefing.tsx`**

```tsx
import { useEffect, useState } from 'react';
import { apiGet } from '../api';

type NewsItem = { headline: string; tag: 'macro' | 'equity' | 'jobs'; url: string | null };

const TAG_STYLES: Record<NewsItem['tag'], string> = {
  macro: 'bg-sky-400/10 text-sky-400 border-sky-400/30',
  equity: 'bg-emerald-400/10 text-emerald-400 border-emerald-400/30',
  jobs: 'bg-amber-400/10 text-amber-400 border-amber-400/30',
};

export default function MorningBriefing() {
  const [items, setItems] = useState<NewsItem[]>([]);

  useEffect(() => { apiGet('/news').then(setItems); }, []);

  return (
    <div className="rounded-lg border border-surface-border bg-surface-raised p-5">
      <h2 className="font-heading text-sm uppercase tracking-wide text-slate-400">Morning Briefing</h2>
      <ul className="mt-3 space-y-2.5">
        {items.length === 0 && <li className="text-sm text-slate-500">No briefing yet today.</li>}
        {items.map((item, i) => (
          <li key={i} className="flex items-start gap-2 text-sm text-slate-200">
            <span className={`mt-0.5 shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-medium uppercase ${TAG_STYLES[item.tag]}`}>
              {item.tag}
            </span>
            <span>{item.headline}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
```

- [ ] **Step 3: Wire the hero row into `App.tsx`**

```tsx
// add to imports
import ProgressRing from './components/ProgressRing';
import MorningBriefing from './components/MorningBriefing';

// add below <MetricsRow />
{metrics && (
  <div className="grid w-full grid-cols-1 gap-4 px-6 py-2 lg:grid-cols-[auto,1fr]">
    <div className="flex items-center justify-center rounded-lg border border-surface-border bg-surface-raised p-6">
      <ProgressRing percent={metrics.progressPercent} label="tasks + approvals handled" />
    </div>
    <MorningBriefing />
  </div>
)}
```

- [ ] **Step 4: Verify in browser**

Confirm the ring animates its stroke-dashoffset on load, the percent matches `/api/metrics`, and briefing bullets show with correct tag colors (seed `news_cache` rows manually via SQL for now — the real daily job fills it in production).

- [ ] **Step 5: Commit**

```bash
git add client/src/components/ProgressRing.tsx client/src/components/MorningBriefing.tsx client/src/App.tsx
git commit -m "feat: add hero progress ring and morning briefing"
```

---

## Task 17: Focus areas donuts

**Files:**
- Create: `client/src/components/FocusAreas.tsx`
- Modify: `client/src/App.tsx`

**Interfaces:**
- Consumes: `apiGet('/focus-areas')`, `apiPatch`, reuses `<ProgressRing>` from Task 16.
- Produces: `<FocusAreas />`.

- [ ] **Step 1: Implement `client/src/components/FocusAreas.tsx`**

```tsx
import { useEffect, useState } from 'react';
import { apiGet, apiPatch } from '../api';
import ProgressRing from './ProgressRing';

type Area = { id: number; name: string; percent: number };

export default function FocusAreas() {
  const [areas, setAreas] = useState<Area[]>([]);

  useEffect(() => { apiGet('/focus-areas').then(setAreas); }, []);

  async function updatePercent(id: number, percent: number) {
    setAreas(prev => prev.map(a => (a.id === id ? { ...a, percent } : a)));
    await apiPatch(`/focus-areas/${id}`, { percent });
  }

  return (
    <div className="grid w-full grid-cols-2 gap-4 px-6 py-2 sm:grid-cols-4">
      {areas.map(area => (
        <div key={area.id} className="flex flex-col items-center gap-2 rounded-lg border border-surface-border bg-surface-raised p-4">
          <ProgressRing percent={area.percent} size={96} strokeWidth={8} />
          <span className="text-sm text-slate-300">{area.name}</span>
          <input
            type="range" min={0} max={100} value={area.percent}
            onChange={e => updatePercent(area.id, Number(e.target.value))}
            className="w-full accent-emerald-500"
          />
        </div>
      ))}
    </div>
  );
}
```

- [ ] **Step 2: Wire into `App.tsx`** (add `<FocusAreas />` below the hero row)

- [ ] **Step 3: Verify in browser**

Drag a slider, confirm the ring updates immediately and the value persists across a page reload (refetch from `/api/focus-areas`).

- [ ] **Step 4: Commit**

```bash
git add client/src/components/FocusAreas.tsx client/src/App.tsx
git commit -m "feat: add editable focus area donut rings"
```

---

## Task 18: Markets strip

**Files:**
- Create: `client/src/components/MarketsStrip.tsx`
- Modify: `client/src/App.tsx`

**Interfaces:**
- Consumes: `apiGet('/tickers')`, `apiPost`, `apiDelete`.
- Produces: `<MarketsStrip />`.

- [ ] **Step 1: Implement `client/src/components/MarketsStrip.tsx`**

```tsx
import { useEffect, useState } from 'react';
import { TrendingUp, X } from 'lucide-react';
import { apiGet, apiPost, apiDelete } from '../api';

type Ticker = { symbol: string; price: number | null; changePct: number | null };

export default function MarketsStrip() {
  const [tickers, setTickers] = useState<Ticker[]>([]);
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = () => apiGet('/tickers').then(setTickers);
  useEffect(() => { load(); }, []);

  async function addTicker(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiPost('/tickers', { symbol: input.trim() });
      setInput('');
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function removeTicker(symbol: string) {
    await apiDelete(`/tickers/${symbol}`);
    await load();
  }

  return (
    <div className="w-full px-6 py-2">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="font-heading text-sm uppercase tracking-wide text-slate-400">Markets</h2>
        <form onSubmit={addTicker} className="flex items-center gap-2">
          <input
            value={input}
            onChange={e => setInput(e.target.value)}
            placeholder="Add ticker (e.g. AAPL)"
            className="w-40 rounded border border-surface-border bg-surface-raised px-2 py-1 text-sm text-slate-100 outline-none focus:border-slate-500"
          />
          <button type="submit" className="rounded bg-slate-100 px-3 py-1 text-sm font-medium text-surface">Add</button>
        </form>
      </div>
      {error && <p className="mb-2 text-sm text-accent-down">{error}</p>}
      <div className="flex w-full gap-3 overflow-x-auto pb-2">
        {tickers.map(t => (
          <div key={t.symbol} className="group relative flex min-w-[140px] shrink-0 flex-col gap-1 rounded-lg border border-surface-border bg-surface-raised p-3">
            <button
              onClick={() => removeTicker(t.symbol)}
              className="absolute right-2 top-2 hidden text-slate-500 hover:text-accent-down group-hover:block"
            >
              <X size={14} />
            </button>
            <div className="flex items-center gap-1.5 text-slate-300">
              <TrendingUp size={14} />
              <span className="font-medium">{t.symbol}</span>
            </div>
            <span className="font-mono text-lg text-slate-100">
              {t.price !== null ? `$${t.price.toFixed(2)}` : '—'}
            </span>
            <span className={`font-mono text-sm ${
              t.changePct === null ? 'text-slate-500' : t.changePct >= 0 ? 'text-accent-up' : 'text-accent-down'
            }`}>
              {t.changePct !== null ? `${t.changePct >= 0 ? '+' : ''}${t.changePct.toFixed(2)}%` : 'no data yet'}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Wire into `App.tsx`** (add `<MarketsStrip />` below focus areas)

- [ ] **Step 3: Verify in browser**

Add a ticker, confirm it appears immediately with "no data yet" (no price job has run), reload the page and confirm it's still there; delete it and confirm it's gone after reload too. Try adding a duplicate and confirm the 409 error message shows inline.

- [ ] **Step 4: Commit**

```bash
git add client/src/components/MarketsStrip.tsx client/src/App.tsx
git commit -m "feat: add scrollable markets strip with add/remove tickers"
```

---

## Task 19: Three-column row — To-Do, Approvals, Agents

**Files:**
- Create: `client/src/components/TodoList.tsx`, `client/src/components/ApprovalsList.tsx`, `client/src/components/AgentsCard.tsx`
- Modify: `client/src/App.tsx`

**Interfaces:**
- Consumes: `apiGet/Post/Patch` for `/todos` and `/approvals`.
- Produces: `<TodoList />`, `<ApprovalsList />`, `<AgentsCard />`.

- [ ] **Step 1: Implement `client/src/components/TodoList.tsx`**

```tsx
import { useEffect, useState } from 'react';
import { apiGet, apiPost, apiPatch } from '../api';

type Todo = { id: number; text: string; dueTime: string | null; done: boolean };

export default function TodoList() {
  const [todos, setTodos] = useState<Todo[]>([]);
  const [text, setText] = useState('');
  const [dueTime, setDueTime] = useState('');

  const load = () => apiGet('/todos').then(setTodos);
  useEffect(() => { load(); }, []);

  async function addTodo(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    await apiPost('/todos', { text: text.trim(), dueTime: dueTime || undefined });
    setText(''); setDueTime('');
    await load();
  }

  async function toggle(id: number, done: boolean) {
    setTodos(prev => prev.map(t => (t.id === id ? { ...t, done } : t)));
    await apiPatch(`/todos/${id}`, { done });
  }

  return (
    <div className="flex h-full flex-col rounded-lg border border-surface-border bg-surface-raised p-4">
      <h2 className="font-heading text-sm uppercase tracking-wide text-slate-400">To-Do / Calendar</h2>
      <ul className="mt-3 flex-1 space-y-2">
        {todos.map(t => (
          <li key={t.id} className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={t.done} onChange={e => toggle(t.id, e.target.checked)} className="accent-emerald-500" />
            <span className={t.done ? 'flex-1 text-slate-500 line-through' : 'flex-1 text-slate-200'}>{t.text}</span>
            {t.dueTime && <span className="font-mono text-xs text-slate-500">{t.dueTime}</span>}
          </li>
        ))}
      </ul>
      <form onSubmit={addTodo} className="mt-3 flex flex-wrap gap-2">
        <input value={text} onChange={e => setText(e.target.value)} placeholder="New task"
          className="min-w-0 flex-1 rounded border border-surface-border bg-surface px-2 py-1 text-sm outline-none focus:border-slate-500" />
        <input type="time" value={dueTime} onChange={e => setDueTime(e.target.value)}
          className="w-28 rounded border border-surface-border bg-surface px-2 py-1 text-sm outline-none focus:border-slate-500" />
        <button type="submit" className="rounded bg-slate-100 px-3 py-1 text-sm font-medium text-surface">Add</button>
      </form>
    </div>
  );
}
```

- [ ] **Step 2: Implement `client/src/components/ApprovalsList.tsx`**

```tsx
import { useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import { apiGet, apiPatch } from '../api';

type Approval = { id: number; title: string; description: string | null; status: string };

export default function ApprovalsList() {
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const load = () => apiGet('/approvals').then(setApprovals);
  useEffect(() => { load(); }, []);

  async function resolve(id: number, status: 'accepted' | 'rejected') {
    await apiPatch(`/approvals/${id}`, { status });
    await load();
  }

  const pending = approvals.filter(a => a.status === 'pending');

  return (
    <div className="flex h-full flex-col rounded-lg border border-surface-border bg-surface-raised p-4">
      <h2 className="font-heading text-sm uppercase tracking-wide text-slate-400">Approvals</h2>
      <ul className="mt-3 flex-1 space-y-2">
        {pending.length === 0 && <li className="text-sm text-slate-500">Nothing pending.</li>}
        {pending.map(a => (
          <li key={a.id} className="flex items-center justify-between gap-2 text-sm text-slate-200">
            <span>{a.title}</span>
            <span className="flex gap-1">
              <button onClick={() => resolve(a.id, 'accepted')} className="rounded bg-accent-up/10 p-1 text-accent-up hover:bg-accent-up/20">
                <Check size={14} />
              </button>
              <button onClick={() => resolve(a.id, 'rejected')} className="rounded bg-accent-down/10 p-1 text-accent-down hover:bg-accent-down/20">
                <X size={14} />
              </button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
```

- [ ] **Step 3: Implement `client/src/components/AgentsCard.tsx`**

```tsx
import { Sparkle, Users } from 'lucide-react';

const AGENTS = [
  { name: 'Akari', href: '#', icon: Sparkle, color: 'text-sky-400' },
  { name: 'Idea Council', href: '#', icon: Users, color: 'text-violet-400' },
];

export default function AgentsCard() {
  return (
    <div className="flex h-full flex-col rounded-lg border border-surface-border bg-surface-raised p-4">
      <h2 className="font-heading text-sm uppercase tracking-wide text-slate-400">Agents</h2>
      <div className="mt-3 flex flex-1 flex-col justify-center gap-3">
        {AGENTS.map(agent => (
          <a key={agent.name} href={agent.href}
            className="flex items-center gap-3 rounded-lg border border-surface-border bg-surface p-3 hover:border-slate-500">
            <span className={`flex h-10 w-10 items-center justify-center rounded-full bg-surface-raised ${agent.color}`}>
              <agent.icon size={18} />
            </span>
            <span className="text-sm font-medium text-slate-200">{agent.name}</span>
          </a>
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Wire the three-column row into `App.tsx`**

```tsx
// add to imports
import TodoList from './components/TodoList';
import ApprovalsList from './components/ApprovalsList';
import AgentsCard from './components/AgentsCard';

// add below <MarketsStrip />
<div className="grid w-full grid-cols-1 gap-4 px-6 py-2 md:grid-cols-3">
  <TodoList />
  <ApprovalsList />
  <AgentsCard />
</div>
```

- [ ] **Step 5: Verify in browser**

Add a todo with a due time, check it off, reload, confirm it stays checked. Accept one approval and reject another, confirm both drop out of the pending list and stay resolved after reload. Confirm the two agent cards render as rounded avatar links.

- [ ] **Step 6: Commit**

```bash
git add client/src/components/TodoList.tsx client/src/components/ApprovalsList.tsx client/src/components/AgentsCard.tsx client/src/App.tsx
git commit -m "feat: add to-do, approvals, and agents three-column row"
```

---

## Task 20: Active projects table + quick-log input

**Files:**
- Create: `client/src/components/ProjectsTable.tsx`
- Modify: `client/src/App.tsx`

**Interfaces:**
- Consumes: `apiGet('/projects')`, `apiPatch`, `apiPost('/projects/quick-log', ...)`.
- Produces: `<ProjectsTable />`.

- [ ] **Step 1: Implement `client/src/components/ProjectsTable.tsx`**

```tsx
import { useEffect, useState } from 'react';
import { apiGet, apiPatch, apiPost } from '../api';

type Project = { id: number; name: string; status: string; nextStep: string | null; lastUpdated: string | null };

const STATUSES = ['planning', 'scripting', 'rendering', 'review', 'published'] as const;
const STATUS_STYLES: Record<string, string> = {
  planning: 'bg-slate-400/10 text-slate-300 border-slate-400/30',
  scripting: 'bg-sky-400/10 text-sky-400 border-sky-400/30',
  rendering: 'bg-amber-400/10 text-amber-400 border-amber-400/30',
  review: 'bg-violet-400/10 text-violet-400 border-violet-400/30',
  published: 'bg-emerald-400/10 text-emerald-400 border-emerald-400/30',
};

export default function ProjectsTable() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [logText, setLogText] = useState('');
  const [logResult, setLogResult] = useState<string | null>(null);

  const load = () => apiGet('/projects').then(setProjects);
  useEffect(() => { load(); }, []);

  async function updateStatus(id: number, status: string) {
    setProjects(prev => prev.map(p => (p.id === id ? { ...p, status } : p)));
    await apiPatch(`/projects/${id}`, { status });
  }

  async function submitLog(e: React.FormEvent) {
    e.preventDefault();
    const res = await apiPost('/projects/quick-log', { text: logText });
    setLogResult(res.matched ? `Updated ${res.projectName}` : 'No matching project found');
    setLogText('');
    await load();
  }

  return (
    <div className="w-full px-6 py-2 pb-6">
      <h2 className="mb-2 font-heading text-sm uppercase tracking-wide text-slate-400">Active Projects</h2>
      <div className="w-full overflow-x-auto rounded-lg border border-surface-border">
        <table className="w-full text-left text-sm">
          <thead className="bg-surface-raised text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-2">Project</th>
              <th className="px-4 py-2">Status</th>
              <th className="px-4 py-2">Next Step</th>
              <th className="px-4 py-2">Last Updated</th>
            </tr>
          </thead>
          <tbody>
            {projects.map(p => (
              <tr key={p.id} className="border-t border-surface-border">
                <td className="px-4 py-2 text-slate-200">{p.name}</td>
                <td className="px-4 py-2">
                  <select
                    value={p.status}
                    onChange={e => updateStatus(p.id, e.target.value)}
                    className={`rounded-full border px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[p.status]}`}
                  >
                    {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </td>
                <td className="px-4 py-2 text-slate-300">{p.nextStep || '—'}</td>
                <td className="px-4 py-2 font-mono text-xs text-slate-500">
                  {p.lastUpdated ? new Date(p.lastUpdated).toLocaleString() : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form onSubmit={submitLog} className="mt-3 flex gap-2">
        <input
          value={logText}
          onChange={e => setLogText(e.target.value)}
          placeholder='Quick log — "Project Name: update"'
          className="flex-1 rounded border border-surface-border bg-surface-raised px-3 py-2 text-sm outline-none focus:border-slate-500"
        />
        <button type="submit" className="rounded bg-slate-100 px-4 py-2 text-sm font-medium text-surface">Log</button>
      </form>
      {logResult && <p className="mt-1 text-xs text-slate-500">{logResult}</p>}
    </div>
  );
}
```

- [ ] **Step 2: Wire into `App.tsx`** (add `<ProjectsTable />` at the bottom)

- [ ] **Step 3: Verify in browser**

Create two projects via `curl` against `/api/projects`, change one's status from the dropdown and confirm the pill color updates and persists on reload. Submit a quick-log line matching one project's name and confirm its Next Step + Last Updated update without touching status; submit one with a non-matching name and confirm the inline "No matching project found" message.

- [ ] **Step 4: Commit**

```bash
git add client/src/components/ProjectsTable.tsx client/src/App.tsx
git commit -m "feat: add active projects table with quick-log input"
```

---

## Task 21: Responsive pass + full-page integration check

**Files:**
- Modify: `client/src/App.tsx` and any component whose layout breaks under review

**Interfaces:**
- None new — this task verifies and adjusts existing components.

- [ ] **Step 1: Review `App.tsx`'s outer container for full-width desktop layout**

Confirm no wrapping element uses a `max-w-*` + `mx-auto` combination that centers content with large empty margins — the outer div should be `w-full` with only horizontal padding (`px-6`), as already used in Header/MetricsRow/etc.

- [ ] **Step 2: Verify in browser at a full desktop width (≥1440px)**

Confirm the dashboard fills the viewport width edge-to-edge (minus the `px-6` gutters), not centered in a narrow column.

- [ ] **Step 3: Verify in browser at <700px width**

Confirm: MetricsRow drops from 4 to a smaller grid (already `grid-cols-2 sm:grid-cols-4`), the hero row stacks (already `grid-cols-1 lg:grid-cols-[auto,1fr]`), focus areas stack to 2-then-1 per row, the three-column row stacks to one column (already `grid-cols-1 md:grid-cols-3`), and MarketsStrip remains horizontally scrollable without breaking page layout. Fix any component found not to collapse correctly by adjusting its Tailwind breakpoint classes.

- [ ] **Step 4: Commit any fixes**

```bash
git add -A
git commit -m "fix: responsive layout adjustments for full-width desktop and mobile collapse"
```

(Skip the commit if Steps 1-3 found nothing to change.)

---

## Task 22: Render deployment config

**Files:**
- Create: `render.yaml`, `.node-version`
- Modify: `README.md`

**Interfaces:**
- None — this is deployment configuration, not application code.

- [ ] **Step 1: Create `.node-version` (pins Node 24 so `node:sqlite`, used since the Task 1/2 amendment, is available on Render)**

```
24
```

- [ ] **Step 2: Create `render.yaml`**

```yaml
services:
  - type: web
    name: hq
    runtime: node
    plan: starter
    buildCommand: npm run build
    startCommand: npm start
    envVars:
      - key: APP_PASSWORD_HASH
        sync: false
      - key: SESSION_SECRET
        generateValue: true
      - key: ALPHA_VANTAGE_API_KEY
        sync: false
      - key: MAX_DAILY_REQUESTS
        value: "22"
      - key: DB_PATH
        value: /data/hq.db
    disk:
      name: hq-data
      mountPath: /data
      sizeGB: 1
```

- [ ] **Step 3: Write deployment steps into `README.md`**

```markdown
## Deploying to Render

1. Push this repo to GitHub.
2. In Render, "New +" → "Blueprint", point it at the repo — it will read `render.yaml`.
3. Get a free Alpha Vantage API key at https://www.alphavantage.co/support/#api-key.
4. Generate a password hash locally: `node -e "console.log(require('bcrypt').hashSync('YOUR_PASSWORD', 10))"` (run inside `server/` after `npm install`).
5. In the Render dashboard, set the `APP_PASSWORD_HASH` and `ALPHA_VANTAGE_API_KEY` env vars (the ones marked `sync: false` above) to the values from steps 3-4.
6. Deploy. The persistent disk at `/data` keeps `hq.db` across redeploys.

## Local development

```bash
npm install --prefix server
npm install --prefix client
cp .env.example server/.env   # fill in APP_PASSWORD_HASH, SESSION_SECRET, ALPHA_VANTAGE_API_KEY
npm run dev:server            # terminal 1
npm run dev:client            # terminal 2, proxies /api to :3000
```
```

- [ ] **Step 4: Verify the production build runs locally**

```bash
npm run build
npm start
```

Visit `http://localhost:3000`, confirm the built client loads and logs in successfully against the real server (not the Vite dev server).

- [ ] **Step 5: Commit**

```bash
git add render.yaml .node-version README.md
git commit -m "chore: add Render deployment config and setup docs"
```

- [ ] **Step 6: Hand off to the user for the actual Render account steps**

Steps 1-2 and 5 of the README's deploy section (GitHub push, Render blueprint creation, env var entry) require the user's own GitHub/Render accounts — flag this back to the user rather than attempting it, per the deployment being an external-account action.

---

## Self-Review Notes

- **Spec coverage:** Header (Task 15), metrics row (15), hero ring + briefing (16), focus donuts (17), markets strip (18), three-column row (19), projects table + quick-log (20), persistence for every editable field (Tasks 5-9 routes, consumed by 15-20), icons via lucide-react throughout (no emoji), responsive collapse (21), deployment (22), API budget fix (Task 4/12). All spec sections have a task.
- **Type consistency checked:** `Metrics` type (Task 15) matches the `/api/metrics` response shape from Task 11 — Task 15's dispatch carries the pre-flight ruling to include `progressPercent` in the type. `Ticker`/`Todo`/`Approval`/`Area`/`Project` client-side types match each route's JSON response field names (`camelCase` on the wire, mapped from `snake_case` columns in each router).
- **No placeholders:** every step has literal, runnable code; the only "TBD"-shaped item is Task 22 Step 6, which is explicitly an external-account action for the user, not a deferred implementation detail.
- **Execution amendment:** `better-sqlite3` → `node:sqlite` swap recorded at the top of this document and in the SDD ledger; Tasks 1-3 and 12 reflect it directly in their code blocks.
