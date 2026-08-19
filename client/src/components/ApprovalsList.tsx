import { useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import { apiGet, apiPatch } from '../api';

type Approval = { id: number; title: string; description: string | null; status: string };

export default function ApprovalsList() {
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const load = () => apiGet('/approvals')
    .then(setApprovals)
    .catch(err => console.error('Failed to load approvals', err));
  useEffect(() => { load(); }, []);

  async function resolve(id: number, status: 'accepted' | 'rejected') {
    try {
      await apiPatch(`/approvals/${id}`, { status });
      await load();
    } catch (err) {
      console.error('Failed to resolve approval', err);
    }
  }

  const pending = approvals.filter(a => a.status === 'pending');

  return (
    <div className="flex h-full flex-col rounded-lg border border-surface-border bg-surface-raised p-4">
      <h2 className="font-heading text-sm uppercase tracking-wide text-slate-400">Approvals</h2>
      <ul className="mt-3 flex-1 space-y-2">
        {pending.length === 0 && <li className="text-sm text-slate-500">Nothing pending.</li>}
        {pending.map(a => (
          <li key={a.id} className="flex items-center justify-between gap-2 text-sm text-slate-200">
            <span>{a.title}</span>
            <span className="flex gap-1">
              <button onClick={() => resolve(a.id, 'accepted')} className="rounded bg-accent-up/10 p-1 text-accent-up hover:bg-accent-up/20">
                <Check size={14} />
              </button>
              <button onClick={() => resolve(a.id, 'rejected')} className="rounded bg-accent-down/10 p-1 text-accent-down hover:bg-accent-down/20">
                <X size={14} />
              </button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
