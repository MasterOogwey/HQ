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
