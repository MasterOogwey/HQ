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
