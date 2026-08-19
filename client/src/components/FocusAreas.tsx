import { useEffect, useState } from 'react';
import { apiGet, apiPatch } from '../api';
import ProgressRing from './ProgressRing';

type Area = { id: number; name: string; percent: number };

export default function FocusAreas() {
  const [areas, setAreas] = useState<Area[]>([]);

  useEffect(() => { apiGet('/focus-areas').then(setAreas); }, []);

  async function updatePercent(id: number, percent: number) {
    setAreas(prev => prev.map(a => (a.id === id ? { ...a, percent } : a)));
    await apiPatch(`/focus-areas/${id}`, { percent });
  }

  return (
    <div className="grid w-full grid-cols-2 gap-4 px-6 py-2 sm:grid-cols-4">
      {areas.map(area => (
        <div key={area.id} className="flex flex-col items-center gap-2 rounded-lg border border-surface-border bg-surface-raised p-4">
          <ProgressRing percent={area.percent} size={96} strokeWidth={8} />
          <span className="text-sm text-slate-300">{area.name}</span>
          <input
            type="range" min={0} max={100} value={area.percent}
            onChange={e => updatePercent(area.id, Number(e.target.value))}
            className="w-full accent-emerald-500"
          />
        </div>
      ))}
    </div>
  );
}
