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
