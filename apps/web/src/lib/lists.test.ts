import { describe, expect, it, vi } from 'vitest';
import { keptList, listPath, listStale, oneTimer } from './lists';

const doc = { v: 'v1' };

describe('listStale: when the places and routes files are fetched', () => {
  it('nothing kept: at once, without waiting for the live data', () => {
    expect(listStale({ doc: null, net: undefined, answered: false, tries: 0 })).toBe(true);
  });
  it('kept and still the published version: no download', () => {
    expect(listStale({ doc, net: 'v1', answered: true, tries: 0 })).toBe(false);
  });
  it('waits for the live data to say which version is published', () => {
    expect(listStale({ doc, net: undefined, answered: false, tries: 0 })).toBe(false);
  });
  it('edited: fetched again', () => {
    expect(listStale({ doc, net: 'v2', answered: true, tries: 0 })).toBe(true);
  });
  it('a server that sends no version: once a visit, as before', () => {
    expect(listStale({ doc, net: undefined, answered: true, tries: 0 })).toBe(true);
    expect(listStale({ doc, net: undefined, answered: true, tries: 1 })).toBe(false);
  });
  it('stops asking for a version that never comes', () => {
    expect(listStale({ doc, net: 'v2', answered: true, tries: 4 })).toBe(true);
    expect(listStale({ doc, net: 'v2', answered: true, tries: 5 })).toBe(false);
  });
});

describe('keptList: the copy saved on the phone', () => {
  it('is used by the app build that saved it', () => {
    expect(keptList({ b: '1.7.0+abc', d: doc }, '1.7.0+abc')).toEqual(doc);
  });
  it('not by another build (its shape may differ), nor when it is broken', () => {
    expect(keptList({ b: '1.6.9+abc', d: doc }, '1.7.0+abc')).toBeNull();
    expect(keptList(null, 'x')).toBeNull();
    expect(keptList({ b: 'x' }, 'x')).toBeNull();
    expect(keptList('text', 'x')).toBeNull();
  });
});

describe('listPath', () => {
  it('names the version, so the server knows a newer file is wanted', () => {
    expect(listPath('network.json', '2026-12-12 15:06:21+00')).toBe('network.json?v=2026-12-12%2015%3A06%3A21%2B00');
    expect(listPath('network.json', undefined)).toBe('network.json');
  });
});

describe('oneTimer (a list that cannot be downloaded)', () => {
  it('has one retry waiting however many downloads fail, so an outage never makes a page ask more and more often', () => {
    vi.useFakeTimers();
    const run = vi.fn();
    const again = oneTimer(run, 30_000);
    again(); again();
    vi.advanceTimersByTime(20_000);
    again(); // the minute's poll failed as well
    vi.advanceTimersByTime(29_000);
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1_000);
    expect(run).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(300_000);
    expect(run).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});
