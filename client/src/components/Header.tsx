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
    <header className="flex w-full flex-wrap items-center justify-between gap-y-2 border-b border-surface-border px-6 py-4">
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
