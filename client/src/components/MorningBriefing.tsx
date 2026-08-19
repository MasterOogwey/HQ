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

  useEffect(() => {
    apiGet('/news')
      .then(setItems)
      .catch(err => console.error('Failed to load morning briefing', err));
  }, []);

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
