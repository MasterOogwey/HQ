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
  // A rate-limit / error payload has no 'Global Quote', so the parse yields NaN.
  // Returning an error keeps NaN (which node:sqlite binds as NULL) out of
  // price_cache, so the last known-good cached price survives.
  if (Number.isNaN(price)) return { error: 'bad_payload' };
  return { price, changePct: Number.isNaN(changePct) ? null : changePct };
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
  if (interval < 30) return marketSessionMinutes;
  return Math.min(marketSessionMinutes, interval);
}
