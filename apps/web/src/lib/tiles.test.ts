import { describe, expect, it } from 'vitest';
import { busRuns, busyHour, laterBest, moveTile, rainState, readTiles, TILES, wideTiles } from './tiles';
import type { Route } from './types';
import { TILE_WORDS } from './i18n-tiles';
import type { Series } from './forecast';

const day = (f: (h: number) => number | null): Series => Array.from({ length: 24 }, (_, h) => f(h));

describe('the order of my tiles', () => {
  it('starts as drawn, and keeps what was saved', () => {
    expect(readTiles(null)).toEqual(TILES);
    expect(readTiles('back,week,later,rain,buses')).toEqual(['back', 'week', 'later', 'rain', 'buses']);
  });
  it('a saved order from another version: unknown and double names go, missing ones come last', () => {
    expect(readTiles('buses,petrol,buses,rain')).toEqual(['buses', 'rain', 'later', 'week', 'back']);
    expect(readTiles('')).toEqual(TILES);
  });
  it('moves one place, and stays put at either end', () => {
    expect(moveTile(['later', 'rain', 'week', 'buses', 'back'], 'rain', -1, TILES)).toEqual(['rain', 'later', 'week', 'buses', 'back']);
    expect(moveTile(['later', 'rain', 'week', 'buses', 'back'], 'rain', 1, TILES)).toEqual(['later', 'week', 'rain', 'buses', 'back']);
    expect(moveTile(TILES, TILES[0]!, -1, TILES)).toEqual(TILES);
    expect(moveTile(TILES, TILES[4]!, 1, TILES)).toEqual(TILES);
  });
  it('a tile that is not on screen is stepped over, so every tap moves something', () => {
    expect(moveTile(['later', 'back', 'rain', 'week', 'buses'], 'rain', -1, ['later', 'rain', 'week', 'buses'])).toEqual(['rain', 'later', 'back', 'week', 'buses']);
  });
  it('the week takes a whole row, and so does a small tile with no small one beside it: no holes in the wall', () => {
    expect([...wideTiles(['later', 'rain', 'week', 'buses', 'back'])]).toEqual(['week']);
    expect([...wideTiles(['later', 'week', 'rain', 'buses', 'back'])]).toEqual(['later', 'week', 'back']);
    expect([...wideTiles(['week', 'later', 'rain', 'buses'])]).toEqual(['week', 'buses']);
  });
});

describe('Go later?', () => {
  const cw = day((h) => (h === 18 ? 29 : 45)), sl = day((h) => (h === 20 ? 27.6 : 50));
  it('the quickest hour still to come today, by either crossing', () => {
    expect(laterBest(15, { s: cw, now: 38 }, { s: sl, now: 53 })).toEqual({ hr: 20, m: 27.6, c: 'second_link' });
    expect(laterBest(15, { s: cw, now: 38 }, null)).toEqual({ hr: 18, m: 29, c: 'causeway' });
  });
  it('the same time twice: the earlier hour', () => {
    expect(laterBest(15, { s: day((h) => (h === 17 || h === 21 ? 25 : 40)), now: 40 }, null)).toMatchObject({ hr: 17 });
  });
  it('an hour already gone, or this one, is not "later"', () => {
    expect(laterBest(18, { s: cw, now: 60 }, null)).toMatchObject({ hr: 19, m: 45 });
  });
  it('under 5 minutes quicker than going now is not worth the wait', () => {
    expect(laterBest(15, { s: cw, now: 33 }, { s: day(() => 60), now: 60 })).toBe('now');
    expect(laterBest(15, { s: cw, now: 60 }, { s: day(() => 60), now: 31 })).toBe('now');
    expect(laterBest(15, { s: cw, now: 34 }, null)).toMatchObject({ hr: 18 });
  });
  it('the board above may read slower than Plan (a live road check of its own): the wait is judged by what they see', () => {
    expect(laterBest(15, { s: cw, now: 31, board: 41 }, null)).toMatchObject({ hr: 18, m: 29 });
    expect(laterBest(15, { s: cw, now: 31, board: 41 }, { s: day(() => 60), now: 32 })).toBe('now');
    expect(laterBest(15, { s: cw, now: 31, board: 22 }, null)).toBe('now');
    expect(laterBest(15, { s: cw, now: null, board: 30 }, null)).toMatchObject({ hr: 18 });
  });
  it('by bus: never an hour when no bus of that crossing runs', () => {
    const r = (crossing: 'causeway' | 'second_link', a: string, b: string) => ({ crossing, hours: [a, b] }) as unknown as Route;
    const list = [r('causeway', '05:00', '23:30'), r('second_link', '05:30', '23:30'), r('second_link', '06:00', '22:00')], early = day((h) => (h === 5 ? 20 : h === 7 ? 25 : 40));
    expect(busRuns(list, 'second_link')(5)).toBe(false);
    expect(busRuns(list, 'second_link')(6)).toBe(true);
    expect(busRuns(list, 'causeway')(5)).toBe(true);
    expect(busRuns(null, 'causeway')(5)).toBe(false);
    expect(busRuns(null, 'causeway')(6)).toBe(true);
    expect(laterBest(1, { s: day(() => 40), now: null, runs: busRuns(list, 'causeway') }, { s: early, now: null, runs: busRuns(list, 'second_link') })).toMatchObject({ hr: 7, c: 'second_link' });
  });
  it('a time now that is not known does not hide the quickest hour', () => {
    expect(laterBest(15, { s: cw, now: null }, null)).toMatchObject({ hr: 18 });
  });
  it('after midnight the small hours are left out, as in Plan', () => {
    expect(laterBest(1, { s: day((h) => (h < 5 ? 10 : h === 6 ? 20 : 40)), now: null }, null)).toMatchObject({ hr: 6 });
  });
  it('at 11 pm no hour is left; without times nothing is known', () => {
    expect(laterBest(23, { s: cw, now: 30 }, { s: sl, now: 30 })).toBe('none');
    expect(laterBest(15, { s: day(() => null), now: 38 }, null)).toBe(null);
  });
});

describe('This week at …', () => {
  it('the hour that is busiest over the seven days', () => {
    const wk = Array.from({ length: 7 }, (_, d) => day((h) => (h === 19 ? 80 : h === 8 && d < 2 ? 100 : 30)));
    expect(busyHour(wk)).toEqual({ hr: 19, flat: false });
  });
  it('hours before 5 am and hours with a day missing are left out', () => {
    const wk = Array.from({ length: 7 }, (_, d) => day((h) => (h === 2 ? 200 : h === 18 ? (d === 3 ? null : 90) : h === 17 ? 70 : 30)));
    expect(busyHour(wk)).toEqual({ hr: 17, flat: false });
  });
  it('a week that hardly changes (a walk) is not called busy at any hour', () => {
    expect(busyHour(Array.from({ length: 7 }, () => day((h) => (h === 19 ? 55 : 50))))).toEqual({ hr: 19, flat: true });
  });
  it('no times, no hour', () => {
    expect(busyHour(Array.from({ length: 7 }, () => day(() => null)))).toBe(null);
    expect(busyHour([])).toBe(null);
  });
});

describe('the rain tile', () => {
  const now = Date.parse('2027-01-01T15:00:00+08:00'), dry = { fc: 'cloud' as const, raining: false, likely: null, later: null };
  it('says what is measured first, then what is coming', () => {
    expect(rainState({ ...dry, raining: true }, now)).toBe('now');
    expect(rainState({ ...dry, likely: { until: '2027-01-01T17:00:00+08:00' } }, now)).toBe('soon');
    expect(rainState({ ...dry, later: { from: '2027-01-01T17:30:00+08:00' } }, now)).toBe('soon');
    expect(rainState({ ...dry, later: { from: '2027-01-01T18:30:00+08:00' } }, now)).toBe('later');
  });
  it('"no rain soon" only when a forecast says so', () => {
    expect(rainState(dry, now)).toBe('none');
    expect(rainState({ ...dry, fc: null }, now)).toBe('unknown');
  });
});

describe('the words of the tiles', () => {
  it('every language has them all, with its numbers and names in place', () => {
    for (const w of Object.values(TILE_WORDS)) {
      expect(Object.keys(w).sort()).toEqual(Object.keys(TILE_WORDS.en).sort());
      expect(w.laterAt(29, 'Xyz')).toMatch(/29[^]*Xyz|Xyz[^]*29/);
      expect(w.weekH('7 pm')).toContain('7 pm');
      expect(w.at('Xyz', 2, 5)).toMatch(/Xyz[^]*2[^]*5|Xyz[^]*5[^]*2/);
      for (const f of [w.up, w.down]) expect(f('Xyz')).toContain('Xyz');
      expect(w.up('a')).not.toBe(w.down('a'));
      expect(new Set(Object.values(w.rain)).size).toBe(5);
    }
  });
});
