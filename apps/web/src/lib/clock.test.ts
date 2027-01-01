import { describe, expect, it } from 'vitest';
import { arcPath, clockBar, hourAt, minuteArc, nearestBox, SPANS } from './clock';

describe('a day round a clock, midnight at the top', () => {
  it('a tap means the hour it lands on', () => {
    // 200 x 200, centre 100,100
    expect(hourAt(110, 10, 200, 200)).toBe(0);
    expect(hourAt(90, 10, 200, 200)).toBe(23);
    expect(hourAt(190, 110, 200, 200)).toBe(6);
    expect(hourAt(95, 190, 200, 200)).toBe(12);
    expect(hourAt(10, 95, 200, 200)).toBe(18);
  });
  it('a tap in the middle means none', () => {
    expect(hourAt(100, 100, 200, 200)).toBeNull();
    expect(hourAt(120, 110, 200, 200)).toBeNull();
  });
  it('of a chart that starts at 5 am: that bar, and nothing before it', () => {
    expect(clockBar(190, 110, 200, 200, 19)).toBe(1); // 6 am is the second of 5, 6, 7 …
    expect(clockBar(90, 10, 200, 200, 19)).toBe(18);
    expect(clockBar(110, 10, 200, 200, 19)).toBeNull(); // midnight is not on it
    expect(clockBar(110, 10, 200, 200, 24)).toBe(0);
  });
});

describe('which of several boxes was meant', () => {
  const b = (left: number, top: number, width: number, height: number) => ({ left, top, width, height });
  it('rows under each other: the nearest one down, wherever the finger is across', () => {
    const rows = [b(80, 0, 200, 20), b(80, 25, 200, 20), b(80, 50, 200, 20)];
    expect([[0, 5], [300, 33], [100, 99], [100, -20]].map(([x, y]) => nearestBox(rows, x!, y!))).toEqual([0, 1, 2, 0]);
  });
  it('clocks beside each other: the nearest one', () => {
    const clocks = [b(0, 0, 100, 100), b(110, 0, 100, 100), b(0, 120, 100, 100)];
    expect([[50, 50], [200, 90], [20, 180], [190, 140]].map(([x, y]) => nearestBox(clocks, x!, y!))).toEqual([0, 1, 2, 1]);
  });
  it('no boxes: none', () => expect(nearestBox([], 1, 1)).toBe(-1));
});

describe('the arcs', () => {
  it('five of them, left to right, none touching the next', () => {
    expect(SPANS).toHaveLength(5);
    for (let i = 0; i < 4; i++) expect(SPANS[i]![1]).toBeGreaterThan(SPANS[i + 1]![0]);
  });
  it('run clockwise along the circle', () => {
    expect(arcPath(50, 50, 40, 180, 90)).toBe('M10 50A40 40 0 0 1 50 10');
    expect(arcPath(50, 50, 40, 90, -180)).toBe('M50 10A40 40 0 1 1 10 50');
  });
  it('a part of a trip on the hour ring: from its minute, for as long as it takes, at most once round', () => {
    const at = (m: number) => new Date(`2027-01-01T17:${String(m).padStart(2, '0')}:00+08:00`).getTime();
    expect(minuteArc(at(0), 15)).toEqual([90, 0]);
    expect(minuteArc(at(30), 10)).toEqual([-90, -150]);
    expect(minuteArc(at(0), 200)[0] - minuteArc(at(0), 200)[1]).toBeCloseTo(357);
  });
});
