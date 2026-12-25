import { describe, expect, it } from 'vitest';
import { boothNote, busPlanCell, checkpoints, clearer, freshTrip, planCell, roadChange, roadPartsFor, usualCell, worstRoad } from './roads';
import type { RoadCell, RoadRead, Snapshot } from './types';

const NOW = Date.parse('2026-12-25T10:00:00Z');
const iso = (minAgo: number) => new Date(NOW - minAgo * 60_000).toISOString();
const snap = (trips: Record<string, { at: string; r: RoadRead[] }> | null): Snapshot =>
  ({ roads: trips ? { trips } : null } as unknown as Snapshot);
const read = (age: number, ...l: (0 | 1 | 2 | 3 | null)[]): RoadRead => [age, l[0]!, l[1]!, l[2]!, l[3]!, l[4]!] as RoadRead;

describe('freshTrip', () => {
  const r = [read(0, 0, 3, 1, 0, 3)];
  it('returns the trip when its newest read is 19 minutes old', () => {
    expect(freshTrip(snap({ causeway_sg_to_jb: { at: iso(19), r } }), 'causeway', 'sg_to_jb', NOW)).toEqual({ at: NOW - 19 * 60_000, r });
  });
  it('drops a read over 20 minutes old (a phone holding an old snapshot)', () => {
    expect(freshTrip(snap({ causeway_sg_to_jb: { at: iso(21), r } }), 'causeway', 'sg_to_jb', NOW)).toBeNull();
  });
  it('drops a read more than a minute in the future', () => {
    expect(freshTrip(snap({ causeway_sg_to_jb: { at: iso(-2), r } }), 'causeway', 'sg_to_jb', NOW)).toBeNull();
  });
  it('is null with no roads, no trip, a bad time or no reads', () => {
    expect(freshTrip(snap(null), 'causeway', 'sg_to_jb', NOW)).toBeNull();
    expect(freshTrip(undefined, 'causeway', 'sg_to_jb', NOW)).toBeNull();
    expect(freshTrip(snap({ causeway_jb_to_sg: { at: iso(1), r } }), 'causeway', 'sg_to_jb', NOW)).toBeNull();
    expect(freshTrip(snap({ causeway_sg_to_jb: { at: 'nope', r } }), 'causeway', 'sg_to_jb', NOW)).toBeNull();
    expect(freshTrip(snap({ causeway_sg_to_jb: { at: iso(1), r: [] } }), 'causeway', 'sg_to_jb', NOW)).toBeNull();
  });
});

describe('usualCell', () => {
  const fri: RoadCell = [5, 18, 3, 4, 4, 3, 3];
  const all: RoadCell = [7, 18, 2, 6, 4, 3, 2];
  it('prefers the exact weekday', () => {
    expect(usualCell([fri, all], 5, 18, true)).toEqual(fri);
  });
  it('falls back to all days only when asked', () => {
    expect(usualCell([all], 5, 18, true)).toEqual(all);
    expect(usualCell([all], 5, 18, false)).toBeNull();
    expect(usualCell(null, 5, 18, true)).toBeNull();
  });
});

describe('boothNote', () => {
  it('says busier or quieter only when the level differs from the usual', () => {
    expect(boothNote(3, 3)).toBeNull();
    expect(boothNote(2, 3)).toBe('quieter');
    expect(boothNote(3, 2)).toBe('busier');
    expect(boothNote(3, null)).toBeNull();
    expect(boothNote(null, 3)).toBeNull();
  });
});

describe('worstRoad', () => {
  it('names the slowest road part, booths not counted', () => {
    expect(worstRoad(read(0, 0, 3, 2, 1, 3))).toEqual({ part: 3, level: 2 });
  });
  it('is clear when every road part is clear', () => {
    expect(worstRoad(read(0, 0, 3, 0, 0, 3))).toBe('clear');
  });
  it('is null when no road part was read', () => {
    expect(worstRoad(read(0, null, 3, null, null, 3))).toBeNull();
  });
  it('ties go to the later part in driving order', () => {
    expect(worstRoad(read(0, 2, 3, 2, 2, 3))).toEqual({ part: 4, level: 2 });
  });
});

describe('roadChange', () => {
  it('reports a level held for two reads, minutes from the oldest read at the new level', () => {
    const r = [read(0, 0, 3, 2, 0, 3), read(5, 0, 3, 2, 0, 3), read(10, 0, 3, 1, 0, 3), read(15, 0, 3, 1, 0, 3)];
    expect(roadChange(r)).toEqual({ part: 3, from: 1, to: 2, ago: 5 });
  });
  it('ignores a one-read blip', () => {
    expect(roadChange([read(0, 0, 3, 3, 0, 3), read(5, 0, 3, 1, 0, 3), read(10, 0, 3, 1, 0, 3)])).toBeNull();
  });
  it('is null when nothing changed', () => {
    expect(roadChange([read(0, 1, 3, 1, 1, 3), read(5, 1, 3, 1, 1, 3)])).toBeNull();
  });
  it('picks the bigger jump of two changes', () => {
    const r = [read(0, 3, 3, 2, 0, 3), read(5, 3, 3, 2, 0, 3), read(10, 0, 3, 1, 0, 3)];
    expect(roadChange(r)).toEqual({ part: 1, from: 0, to: 3, ago: 5 });
  });
  it('picks the more recent change when the jumps are equal', () => {
    const r = [read(0, 1, 3, 2, 0, 3), read(5, 1, 3, 2, 0, 3), read(10, 1, 3, 1, 0, 3), read(15, 0, 3, 1, 0, 3)];
    expect(roadChange(r)).toEqual({ part: 3, from: 1, to: 2, ago: 5 });
  });
  it('reports easing too', () => {
    const r = [read(0, 0, 3, 0, 0, 3), read(5, 0, 3, 0, 0, 3), read(10, 0, 3, 0, 0, 3), read(15, 0, 3, 2, 0, 3)];
    expect(roadChange(r)).toEqual({ part: 3, from: 2, to: 0, ago: 10 });
  });
  it('ignores the booths changing', () => {
    expect(roadChange([read(0, 0, 1, 0, 0, 1), read(5, 0, 1, 0, 0, 1), read(10, 0, 3, 0, 0, 3)])).toBeNull();
  });
  it('skips a part with an unread step in the run', () => {
    expect(roadChange([read(0, 0, 3, 2, 0, 3), read(5, 0, 3, null, 0, 3), read(10, 0, 3, 1, 0, 3)])).toBeNull();
  });
});

describe('clearer', () => {
  it('compares the road parts of both crossings', () => {
    expect(clearer(read(0, 2, 3, 2, 2, 3), read(0, 0, 3, 1, 0, 3))).toBe('b');
    expect(clearer(read(0, 0, 3, 0, 0, 3), read(0, 1, 3, 0, 0, 3))).toBe('a');
    expect(clearer(read(0, 1, 3, 0, 0, 3), read(0, 0, 3, 1, 0, 3))).toBe('same');
  });
  it('is null when a road part was not read', () => {
    expect(clearer(read(0, null, 3, 0, 0, 3), read(0, 0, 3, 1, 0, 3))).toBeNull();
  });
});

describe('planCell', () => {
  const cells: RoadCell[] = [[5, 3, 3, 3, 3, 3, 3], [5, 8, 2, 3, 1, 3, 3], [5, 18, 3, 3, 4, 3, 3], [5, 19, 3, 3, 4, 3, 3], [7, 20, 3, 9, 4, 3, 3]];
  it('uses the picked hour', () => {
    expect(planCell(cells, 5, 8)).toEqual(cells[1]);
  });
  it('is null for a picked hour without a cell (no all-days fallback)', () => {
    expect(planCell(cells, 5, 20)).toBeNull();
  });
  it('with no hour, takes the worst hour from 5 to 23, ties to the earliest', () => {
    expect(planCell(cells, 5, null)).toEqual(cells[2]);
  });
  it('is null for a weekday with no cells', () => {
    expect(planCell(cells, 1, null)).toBeNull();
    expect(planCell(undefined, 5, 8)).toBeNull();
  });
});

describe('checkpoints', () => {
  it('lists both checkpoints in driving order', () => {
    expect(checkpoints('causeway', 'sg_to_jb')).toEqual(['wdl', 'bsi']);
    expect(checkpoints('causeway', 'jb_to_sg')).toEqual(['bsi', 'wdl']);
    expect(checkpoints('second_link', 'sg_to_jb')).toEqual(['tuas', 'ksab']);
    expect(checkpoints('second_link', 'jb_to_sg')).toEqual(['ksab', 'tuas']);
  });
});

describe('v1.6.8: buses get the bridge only', () => {
  it('the parts each mode is shown', () => {
    expect(roadPartsFor('car')).toEqual([1, 3, 4]);
    expect(roadPartsFor('moto')).toEqual([1, 3, 4]);
    expect(roadPartsFor('bus')).toEqual([3]);
    expect(roadPartsFor('walk')).toEqual([]);
  });
  it('the worst part, among the bridge only', () => {
    expect(worstRoad([0, 3, 3, 1, 3, 3], [3])).toEqual({ part: 3, level: 1 });
    expect(worstRoad([0, 3, 3, 0, 3, 3], [3])).toBe('clear');
  });
  it('a change before the checkpoint is not a bus change', () => {
    const r: RoadRead[] = [[0, 3, 0, 1, 0, 0], [5, 3, 0, 1, 0, 0], [10, 0, 0, 1, 0, 0]];
    expect(roadChange(r, [3])).toBeNull();
    expect(roadChange(r)).toMatchObject({ part: 1 });
  });
  it('which bridge is clearer', () => {
    expect(clearer([0, 3, 0, 0, 3, 0], [0, 0, 0, 2, 0, 0], [3])).toBe('a');
    expect(clearer([0, 3, 0, 1, 3, 0], [0, 0, 0, 1, 0, 0], [3])).toBe('same');
  });
  it('Plan for bus: the bridge level only when the usual worst part is the bridge, or the road is all clear', () => {
    expect(busPlanCell([1, 8, 2, 5, 4, 3, 3])).toBeNull();
    expect(busPlanCell([1, 8, 2, 5, 3, 3, 3])).toEqual({ level: 2 });
    expect(busPlanCell([1, 8, 0, 5, null, 3, 3])).toEqual({ level: 0 });
    expect(busPlanCell(null)).toBeNull();
  });
});
