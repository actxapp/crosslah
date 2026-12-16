import { describe, expect, it } from 'vitest';
import { chunks, simplify, sliceBetween, keepOrReplace } from './route-shapes-lib.mjs';

describe('route shape helpers', () => {
  it('splits waypoints into requests of at most 25 that share their joining point', () => {
    const pts = Array.from({ length: 60 }, (_, i) => [i, 0]);
    const c = chunks(pts, 25);
    expect(c.every((x) => x.length <= 25 && x.length >= 2)).toBe(true);
    for (let i = 1; i < c.length; i++) expect(c[i][0]).toEqual(c[i - 1].at(-1));
    expect(c.flat().length - (c.length - 1)).toBe(60);
  });

  it('drops points that sit on a straight line within ~10 m and rounds to 5 decimals', () => {
    const line = [[103.7, 1.3], [103.75, 1.300004], [103.8, 1.3], [103.8, 1.4]];
    expect(simplify(line, 0.0001)).toEqual([[103.7, 1.3], [103.8, 1.3], [103.8, 1.4]]);
    expect(simplify([[103.123456, 1.234567], [103.2, 1.3]], 0.0001)).toEqual([[103.12346, 1.23457], [103.2, 1.3]]);
  });

  it('takes the LTA stops from the one nearest the first call to the one nearest the last call after it', () => {
    // a loop: starts and ends at the same interchange (index 0 and 5)
    const stops = [[0, 0], [1, 0], [2, 0], [3, 0], [1, 1], [0, 0.01]];
    expect(sliceBetween(stops, [0, 0], [3, 0])).toEqual([[0, 0], [1, 0], [2, 0], [3, 0]]);
    expect(sliceBetween(stops, [3, 0], [0, 0])).toEqual([[3, 0], [1, 1], [0, 0.01]]);
  });

  it('keeps the previous line when the new one is missing or too short', () => {
    const old = [[1, 1], [2, 2]];
    expect(keepOrReplace(old, null)).toBe(old);
    expect(keepOrReplace(old, [[1, 1]])).toBe(old);
    expect(keepOrReplace(old, [[1, 1], [3, 3]])).toEqual([[1, 1], [3, 3]]);
    expect(keepOrReplace(undefined, null)).toBeUndefined();
  });
});

import { bearing, dropNear } from './route-shapes-lib.mjs';
describe('checkpoint handling', () => {
  it('gives the compass bearing from one point to the next', () => {
    expect(Math.round(bearing([103.768, 1.44], [103.768, 1.46]))).toBe(0);
    expect(Math.round(bearing([103.768, 1.46], [103.768, 1.44]))).toBe(180);
    expect(Math.round(bearing([103.7, 1.3], [103.6, 1.3]))).toBe(270);
  });

  it('drops waypoints within the given km of any checkpoint but keeps the rest in order', () => {
    const ciq = [[103.7690, 1.4450]];
    const pts = [[103.76, 1.43], [103.7692, 1.4452], [103.7685, 1.4455], [103.78, 1.47]];
    expect(dropNear(pts, ciq, 0.7)).toEqual([[103.76, 1.43], [103.78, 1.47]]);
  });
});
