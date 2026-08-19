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
