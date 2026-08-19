import { useEffect, useState } from 'react';
import { apiGet, apiPost, apiPatch } from '../api';

type Todo = { id: number; text: string; dueTime: string | null; done: boolean };

export default function TodoList() {
  const [todos, setTodos] = useState<Todo[]>([]);
  const [text, setText] = useState('');
  const [dueTime, setDueTime] = useState('');

  const load = () => apiGet('/todos')
    .then(setTodos)
    .catch(err => console.error('Failed to load todos', err));
  useEffect(() => { load(); }, []);

  async function addTodo(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    try {
      await apiPost('/todos', { text: text.trim(), dueTime: dueTime || undefined });
      setText(''); setDueTime('');
      await load();
    } catch (err) {
      console.error('Failed to add todo', err);
    }
  }

  async function toggle(id: number, done: boolean) {
    setTodos(prev => prev.map(t => (t.id === id ? { ...t, done } : t)));
    try {
      await apiPatch(`/todos/${id}`, { done });
    } catch (err) {
      console.error('Failed to update todo', err);
      await load(); // roll the optimistic toggle back to true server state
    }
  }

  return (
    <div className="flex h-full flex-col rounded-lg border border-surface-border bg-surface-raised p-4">
      <h2 className="font-heading text-sm uppercase tracking-wide text-slate-400">To-Do / Calendar</h2>
      <ul className="mt-3 flex-1 space-y-2">
        {todos.map(t => (
          <li key={t.id} className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={t.done} onChange={e => toggle(t.id, e.target.checked)} className="accent-emerald-500" />
            <span className={t.done ? 'flex-1 text-slate-500 line-through' : 'flex-1 text-slate-200'}>{t.text}</span>
            {t.dueTime && <span className="font-mono text-xs text-slate-500">{t.dueTime}</span>}
          </li>
        ))}
      </ul>
      <form onSubmit={addTodo} className="mt-3 flex flex-wrap gap-2">
        <input value={text} onChange={e => setText(e.target.value)} placeholder="New task"
          className="min-w-0 flex-1 rounded border border-surface-border bg-surface px-2 py-1 text-sm outline-none focus:border-slate-500" />
        <input type="time" value={dueTime} onChange={e => setDueTime(e.target.value)}
          className="w-28 rounded border border-surface-border bg-surface px-2 py-1 text-sm outline-none focus:border-slate-500" />
        <button type="submit" className="rounded bg-slate-100 px-3 py-1 text-sm font-medium text-surface">Add</button>
      </form>
    </div>
  );
}
