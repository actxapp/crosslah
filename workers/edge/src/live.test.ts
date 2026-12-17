import { describe, expect, it } from 'vitest';
import { LIVE_PARTS, liveBundle } from './live';

describe('liveBundle', () => {
  it('puts the five live files in one JSON document, keyed by name, as published', () => {
    expect(LIVE_PARTS).toEqual(['snapshot', 'stops', 'cameras', 'advisories', 'community']);
    const doc = JSON.parse(liveBundle(['{"a":1}', '{"b":2}', '{"c":3}', '{"d":4}', '{"e":5}']));
    expect(doc).toEqual({ snapshot: { a: 1 }, stops: { b: 2 }, cameras: { c: 3 }, advisories: { d: 4 }, community: { e: 5 } });
  });
  it('a file that could not be read is null, so the page keeps its last copy of that part', () => {
    expect(JSON.parse(liveBundle(['{"a":1}', null, '{"c":3}', 'not json', null]))).toEqual({ snapshot: { a: 1 }, stops: null, cameras: { c: 3 }, advisories: null, community: null });
  });
});
