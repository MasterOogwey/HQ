import { useEffect, useState } from 'react';
import { apiGet } from './api';
import Login from './components/Login';

export default function App() {
  const [authed, setAuthed] = useState<boolean | null>(null);

  useEffect(() => {
    apiGet('/metrics').then(() => setAuthed(true)).catch(() => setAuthed(false));
  }, []);

  if (authed === null) return null;
  if (!authed) return <Login onSuccess={() => setAuthed(true)} />;

  return (
    <div className="min-h-screen w-full bg-surface font-body">
      <div className="mx-auto w-full max-w-none px-6 py-4">
        <h1 className="font-heading text-2xl">HQ</h1>
      </div>
    </div>
  );
}
