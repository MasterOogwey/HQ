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
