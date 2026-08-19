const BASE = '/api';

async function handle(res: Response) {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Request failed: ${res.status}`);
  }
  return res.json();
}

export function apiGet(path: string) {
  return fetch(`${BASE}${path}`, { credentials: 'include' }).then(handle);
}

export function apiPost(path: string, body?: unknown) {
  return fetch(`${BASE}${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  }).then(handle);
}

export function apiPatch(path: string, body?: unknown) {
  return fetch(`${BASE}${path}`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  }).then(handle);
}

export function apiDelete(path: string) {
  return fetch(`${BASE}${path}`, { method: 'DELETE', credentials: 'include' }).then(handle);
}
