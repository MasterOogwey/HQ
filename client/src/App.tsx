import { useEffect, useState } from 'react';
import { apiGet, setUnauthorizedHandler } from './api';
import Login from './components/Login';
import Header from './components/Header';
import MetricsRow from './components/MetricsRow';
import ProgressRing from './components/ProgressRing';
import MorningBriefing from './components/MorningBriefing';
import FocusAreas from './components/FocusAreas';
import MarketsStrip from './components/MarketsStrip';
import TodoList from './components/TodoList';
import ApprovalsList from './components/ApprovalsList';
import AgentsCard from './components/AgentsCard';
import ProjectsTable from './components/ProjectsTable';
import type { Metrics } from './components/MetricsRow';

export default function App() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [metrics, setMetrics] = useState<Metrics | null>(null);

  // Any API call anywhere in the app that comes back 401 (an expired session)
  // sends us back to the login screen, not just the initial /metrics fetch.
  useEffect(() => {
    setUnauthorizedHandler(() => setAuthed(false));
    return () => setUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    apiGet('/metrics').then(m => { setMetrics(m); setAuthed(true); }).catch(() => setAuthed(false));
  }, []);

  if (authed === null) return null;
  if (!authed) {
    return (
      <Login
        onSuccess={() => apiGet('/metrics')
          .then(m => { setMetrics(m); setAuthed(true); })
          .catch(err => console.error('Failed to load metrics after login', err))}
      />
    );
  }

  return (
    <div className="min-h-screen w-full bg-surface font-body">
      <Header pendingApprovals={metrics?.approvalsPending ?? 0} />
      {metrics && <MetricsRow metrics={metrics} />}
      {metrics && (
        <div className="grid w-full grid-cols-1 gap-4 px-6 py-2 lg:grid-cols-[auto,1fr]">
          <div className="flex items-center justify-center rounded-lg border border-surface-border bg-surface-raised p-6">
            <ProgressRing percent={metrics.progressPercent} label="tasks + approvals handled" />
          </div>
          <MorningBriefing />
        </div>
      )}
      <FocusAreas />
      <MarketsStrip />
      <div className="grid w-full grid-cols-1 gap-4 px-6 py-2 md:grid-cols-3">
        <TodoList />
        <ApprovalsList />
        <AgentsCard />
      </div>
      <ProjectsTable />
    </div>
  );
}
