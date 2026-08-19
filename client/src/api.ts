const BASE = '/api';

let onUnauthorized: (() => void) | null = null;

/**
 * Registers a callback invoked whenever any API call comes back 401, so the
 * app can drop back to the login screen when a session expires mid-session.
 */
export function setUnauthorizedHandler(fn: (() => void) | null) {
  onUnauthorized = fn;
}

async function handle(res: Response) {
  if (!res.ok) {
    if (res.status === 401) onUnauthorized?.();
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
