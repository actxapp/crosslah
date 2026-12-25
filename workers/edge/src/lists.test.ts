import { describe, expect, it, vi } from 'vitest';
import { docVersion, listVersions, reread, versioned } from './lists';

describe('listVersions: which version of the lists is published, and whether a newer one waits', () => {
  it('reads both from the snapshot the database just built', () => {
    expect(listVersions('{"net":"v1","net_next":null,"zones":{}}')).toEqual({ live: 'v1', next: null });
    expect(listVersions('{"net":"v1","net_next":"v2"}')).toEqual({ live: 'v1', next: 'v2' });
  });
  it('a snapshot without them, or a broken one, asks for nothing', () => {
    expect(listVersions('{"zones":{}}')).toEqual({ live: null, next: null });
    expect(listVersions('not json')).toEqual({ live: null, next: null });
  });
});

describe('versioned: a list kept in memory until its version changes', () => {
  it('loads once per version, and again after an edit', async () => {
    const load = vi.fn().mockResolvedValueOnce('a').mockResolvedValueOnce('b');
    const get = versioned(load);
    expect(await get('v1')).toBe('a');
    expect(await get('v1')).toBe('a');
    expect(load).toHaveBeenCalledTimes(1);
    expect(await get('v2')).toBe('b');
    expect(load).toHaveBeenCalledTimes(2);
  });
  it('never trusts the kept copy when the version is unknown', async () => {
    const load = vi.fn().mockResolvedValueOnce('a').mockResolvedValueOnce('b').mockResolvedValueOnce('c');
    const get = versioned(load);
    expect(await get(null)).toBe('a');
    expect(await get(null)).toBe('b');
    expect(await get('v1')).toBe('c');
  });
  it('a failed load is not kept', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce('a');
    const get = versioned(load);
    await expect(get('v1')).rejects.toThrow('down');
    expect(await get('v1')).toBe('a');
  });
});

describe('reread: when an edge copy of a list is read again before it runs out', () => {
  const now = 1_000_000;
  const h = (v: string | null, at: number | null) => new Headers({ ...(v ? { 'x-list-version': v } : {}), ...(at != null ? { 'x-read-at': String(at) } : {}) });
  it('keeps the copy when the page asks for no version or for the one it holds', () => {
    expect(reread(h('v1', 0), null, now)).toBe(false);
    expect(reread(h('v1', 0), 'v1', now)).toBe(false);
  });
  it('reads again when the page knows of another version', () => {
    expect(reread(h('v1', now - 60_000), 'v2', now)).toBe(true);
    expect(reread(h(null, null), 'v2', now)).toBe(true); // a copy from before this release
  });
  it('at most once a minute, so made-up versions cannot send every request to storage', () => {
    expect(reread(h('v1', now - 59_000), 'nonsense', now)).toBe(false);
  });
});

describe('docVersion', () => {
  it('is the version inside the published file', () => {
    expect(docVersion('{"k":{"v":"no"},"v":"v7"}')).toBe('v7');
    expect(docVersion('{"k":1}')).toBeNull();
    expect(docVersion('oops')).toBeNull();
  });
});
