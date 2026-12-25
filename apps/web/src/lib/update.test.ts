import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkForUpdate, holdUpdates, updateAction } from './update';

describe('updateAction (forced update)', () => {
  const now = 1_000_000;
  it('does nothing when the server build is ours or unknown', () => {
    expect(updateAction('1.0.2+aaa', '1.0.2+aaa', null, now)).toBe('none');
    expect(updateAction('1.0.2+aaa', null, null, now)).toBe('none');
  });
  it('reloads when the server has a different build', () => {
    expect(updateAction('1.0.2+aaa', '1.0.3+bbb', null, now)).toBe('reload');
  });
  it('waits instead of looping when it just reloaded for that build and still runs the old one', () => {
    expect(updateAction('1.0.2+aaa', '1.0.3+bbb', { id: '1.0.3+bbb', at: now - 30_000 }, now)).toBe('wait');
  });
  it('tries again once the wait is over, or for a newer build', () => {
    expect(updateAction('1.0.2+aaa', '1.0.3+bbb', { id: '1.0.3+bbb', at: now - 3 * 60_000 }, now)).toBe('reload');
    expect(updateAction('1.0.2+aaa', '1.0.4+ccc', { id: '1.0.3+bbb', at: now - 30_000 }, now)).toBe('reload');
  });
});

describe('holdUpdates', () => {
  afterEach(() => { holdUpdates(() => false); vi.unstubAllGlobals(); });
  it('does not look for a new version while feedback is on its way', async () => {
    const get = vi.fn(async () => new Response('{}'));
    vi.stubGlobal('fetch', get);
    vi.stubGlobal('document', { visibilityState: 'visible' });
    holdUpdates(() => true);
    await checkForUpdate();
    expect(get).not.toHaveBeenCalled();
    holdUpdates(() => false);
    await checkForUpdate();
    expect(get).toHaveBeenCalledTimes(1);
  });
});
