import { describe, it, expect } from 'vitest';
import { parseQuickLog } from './quickLog.js';

describe('parseQuickLog', () => {
  const names = ['Idea Council Video', 'HQ Build'];

  it('matches an exact project name case-insensitively', () => {
    expect(parseQuickLog('hq build: pushed the projects table', names)).toEqual({
      projectName: 'HQ Build',
      update: 'pushed the projects table',
    });
  });

  it('returns null when no project matches', () => {
    expect(parseQuickLog('Unrelated Thing: did stuff', names)).toBeNull();
  });

  it('returns null without a colon separator', () => {
    expect(parseQuickLog('HQ Build did stuff', names)).toBeNull();
  });

  it('returns null when the update text is empty', () => {
    expect(parseQuickLog('HQ Build:', names)).toBeNull();
  });
});
