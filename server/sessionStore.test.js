import { describe, it, expect, vi } from 'vitest';
import { createDb } from './db.js';
import { createSessionStore } from './sessionStore.js';

describe('createSessionStore', () => {
  it('round-trips a session through set/get', () => {
    const db = createDb(':memory:');
    const store = createSessionStore(db);
    const sess = { cookie: { expires: new Date(Date.now() + 60000) }, authenticated: true };
    store.set('sid1', sess, (err) => {
      expect(err).toBeFalsy();
      store.get('sid1', (err2, loaded) => {
        expect(err2).toBeFalsy();
        expect(loaded).toEqual(sess);
      });
    });
  });

  it('returns null for a missing session', () => {
    const db = createDb(':memory:');
    const store = createSessionStore(db);
    const cb = vi.fn();
    store.get('missing', cb);
    expect(cb).toHaveBeenCalledWith(null, null);
  });

  it('removes a session on destroy', () => {
    const db = createDb(':memory:');
    const store = createSessionStore(db);
    const sess = { cookie: {}, authenticated: true };
    store.set('sid2', sess, () => {
      store.destroy('sid2', () => {
        const cb = vi.fn();
        store.get('sid2', cb);
        expect(cb).toHaveBeenCalledWith(null, null);
      });
    });
  });

  it('treats an expired session as missing', () => {
    const db = createDb(':memory:');
    const store = createSessionStore(db);
    const sess = { cookie: { expires: new Date(Date.now() - 1000) }, authenticated: true };
    store.set('sid3', sess, () => {
      const cb = vi.fn();
      store.get('sid3', cb);
      expect(cb).toHaveBeenCalledWith(null, null);
    });
  });
});
