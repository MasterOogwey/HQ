import { useEffect, useState } from 'react';
import { TrendingUp, X } from 'lucide-react';
import { apiGet, apiPost, apiDelete } from '../api';

type Ticker = { symbol: string; price: number | null; changePct: number | null };

export default function MarketsStrip() {
  const [tickers, setTickers] = useState<Ticker[]>([]);
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = () => apiGet('/tickers')
    .then(setTickers)
    .catch(err => console.error('Failed to load tickers', err));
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
    try {
      await apiDelete(`/tickers/${symbol}`);
      await load();
    } catch (err) {
      console.error('Failed to remove ticker', err);
      setError((err as Error).message);
    }
  }

  return (
    <div className="w-full px-6 py-2">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-y-2">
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
