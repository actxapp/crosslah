import { describe, expect, it } from 'vitest';
import { LIVE_PARTS, liveBundle } from './live';

describe('liveBundle', () => {
  it('puts the four live files in one JSON document, keyed by name, as published', () => {
    expect(LIVE_PARTS).toEqual(['snapshot', 'stops', 'cameras', 'advisories']);
    const doc = JSON.parse(liveBundle(['{"a":1}', '{"b":2}', '{"c":3}', '{"d":4}']));
    expect(doc).toEqual({ snapshot: { a: 1 }, stops: { b: 2 }, cameras: { c: 3 }, advisories: { d: 4 } });
  });
  it('a file that could not be read is null, so the page keeps its last copy of that part', () => {
    expect(JSON.parse(liveBundle(['{"a":1}', null, '{"c":3}', 'not json']))).toEqual({ snapshot: { a: 1 }, stops: null, cameras: { c: 3 }, advisories: null });
  });
});
