import { useState } from 'react';
import { apiPost } from '../api';

export default function Login({ onSuccess }: { onSuccess: () => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiPost('/login', { password });
      onSuccess();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-surface">
      <form onSubmit={handleSubmit} className="w-full max-w-sm rounded-lg border border-surface-border bg-surface-raised p-8">
        <h1 className="mb-6 font-heading text-3xl text-slate-100">HQ</h1>
        <input
          type="password"
          autoFocus
          value={password}
          onChange={e => setPassword(e.target.value)}
          placeholder="Password"
          className="w-full rounded border border-surface-border bg-surface px-3 py-2 text-slate-100 outline-none focus:border-slate-500"
        />
        {error && <p className="mt-2 text-sm text-accent-down">{error}</p>}
        <button
          type="submit"
          disabled={submitting}
          className="mt-4 w-full rounded bg-slate-100 py-2 font-medium text-surface disabled:opacity-50"
        >
          {submitting ? 'Signing in…' : 'Enter'}
        </button>
      </form>
    </div>
  );
}
