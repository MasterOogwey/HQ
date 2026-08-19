import { useEffect, useState } from 'react';
import { apiGet, apiPatch, apiPost } from '../api';

type Project = { id: number; name: string; status: string; nextStep: string | null; lastUpdated: string | null };

const STATUSES = ['planning', 'scripting', 'rendering', 'review', 'published'] as const;
const STATUS_STYLES: Record<string, string> = {
  planning: 'bg-slate-400/10 text-slate-300 border-slate-400/30',
  scripting: 'bg-sky-400/10 text-sky-400 border-sky-400/30',
  rendering: 'bg-amber-400/10 text-amber-400 border-amber-400/30',
  review: 'bg-violet-400/10 text-violet-400 border-violet-400/30',
  published: 'bg-emerald-400/10 text-emerald-400 border-emerald-400/30',
};

export default function ProjectsTable() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [logText, setLogText] = useState('');
  const [logResult, setLogResult] = useState<string | null>(null);

  const load = () => apiGet('/projects')
    .then(setProjects)
    .catch(err => console.error('Failed to load projects', err));
  useEffect(() => { load(); }, []);

  async function updateStatus(id: number, status: string) {
    setProjects(prev => prev.map(p => (p.id === id ? { ...p, status } : p)));
    try {
      await apiPatch(`/projects/${id}`, { status });
    } catch (err) {
      console.error('Failed to update project status', err);
      await load(); // roll the optimistic status change back to true server state
    }
  }

  async function submitLog(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiPost('/projects/quick-log', { text: logText });
      setLogResult(res.matched ? `Updated ${res.projectName}` : 'No matching project found');
      setLogText('');
      await load();
    } catch (err) {
      console.error('Failed to submit quick log', err);
      setLogResult('Could not save that log — please try again.');
    }
  }

  return (
    <div className="w-full px-6 py-2 pb-6">
      <h2 className="mb-2 font-heading text-sm uppercase tracking-wide text-slate-400">Active Projects</h2>
      <div className="w-full overflow-x-auto rounded-lg border border-surface-border">
        <table className="w-full text-left text-sm">
          <thead className="bg-surface-raised text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-2">Project</th>
              <th className="px-4 py-2">Status</th>
              <th className="px-4 py-2">Next Step</th>
              <th className="px-4 py-2">Last Updated</th>
            </tr>
          </thead>
          <tbody>
            {projects.map(p => (
              <tr key={p.id} className="border-t border-surface-border">
                <td className="px-4 py-2 text-slate-200">{p.name}</td>
                <td className="px-4 py-2">
                  <select
                    value={p.status}
                    onChange={e => updateStatus(p.id, e.target.value)}
                    className={`rounded-full border px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[p.status]}`}
                  >
                    {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </td>
                <td className="px-4 py-2 text-slate-300">{p.nextStep || '—'}</td>
                <td className="px-4 py-2 font-mono text-xs text-slate-500">
                  {p.lastUpdated ? new Date(p.lastUpdated).toLocaleString() : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form onSubmit={submitLog} className="mt-3 flex gap-2">
        <input
          value={logText}
          onChange={e => setLogText(e.target.value)}
          placeholder='Quick log — "Project Name: update"'
          className="flex-1 rounded border border-surface-border bg-surface-raised px-3 py-2 text-sm outline-none focus:border-slate-500"
        />
        <button type="submit" className="rounded bg-slate-100 px-4 py-2 text-sm font-medium text-surface">Log</button>
      </form>
      {logResult && <p className="mt-1 text-xs text-slate-500">{logResult}</p>}
    </div>
  );
}
