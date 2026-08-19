import { useEffect, useState } from 'react';
import { apiGet } from './api';
import Login from './components/Login';
import Header from './components/Header';
import MetricsRow from './components/MetricsRow';
import type { Metrics } from './components/MetricsRow';

export default function App() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [metrics, setMetrics] = useState<Metrics | null>(null);

  useEffect(() => {
    apiGet('/metrics').then(m => { setMetrics(m); setAuthed(true); }).catch(() => setAuthed(false));
  }, []);

  if (authed === null) return null;
  if (!authed) return <Login onSuccess={() => apiGet('/metrics').then(m => { setMetrics(m); setAuthed(true); })} />;

  return (
    <div className="min-h-screen w-full bg-surface font-body">
      <Header pendingApprovals={metrics?.approvalsPending ?? 0} />
      {metrics && <MetricsRow metrics={metrics} />}
    </div>
  );
}
