import { ListChecks, Bell, FolderKanban, Plug } from 'lucide-react';

export type Metrics = {
  tasksRemaining: number;
  approvalsPending: number;
  activeProjects: number;
  connectorsLive: number;
  progressPercent: number;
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
          <div className="mt-2 font-heading text-3xl text-slate-100">{metrics[key as keyof Metrics]}</div>
        </div>
      ))}
    </div>
  );
}
