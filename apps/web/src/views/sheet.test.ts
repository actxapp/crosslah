import { describe, expect, it } from 'vitest';
import { madeFor, sheetModes, sheetStatus } from './sheet';
import type { LiveTrip, Trip } from '../tracker/trip';

const now = Date.parse('2026-12-25T06:00:00Z');
const live: LiveTrip = { dir: 'jb_to_sg', crossing: 'causeway', start: now - 30 * 60_000, kind: 'bridge', zone: 'z', at: now - 60_000 };
const trip = (hoursAgo: number): Trip => ({ id: `t${hoursAgo}`, dir: 'jb_to_sg', crossing: 'causeway', start: now - hoursAgo * 3600_000 - 3600_000, end: now - hoursAgo * 3600_000, total: 60, stages: [], counted: false });

describe('sheetModes', () => {
  it("only today's times with no crossing", () => expect(sheetModes(null, null, now)).toEqual(['times']));
  it('My crossing while one is timed', () => expect(sheetModes(live, null, now)).toEqual(['times', 'trip']));
  it('My crossing for 6 hours after one ended', () => {
    expect(sheetModes(null, trip(5), now)).toEqual(['times', 'trip']);
    expect(sheetModes(null, trip(7), now)).toEqual(['times']);
  });
  it('a crossing picked from the list, kept up to 48 hours', () => expect(sheetModes(null, trip(40), now, trip(30))).toEqual(['times', 'trip']));
});

describe('madeFor', () => {
  it('shares a picture only for what is on screen', () => {
    expect(madeFor(null, 'a')).toBe(false);
    expect(madeFor({ key: 'a' }, 'b')).toBe(false);
    expect(madeFor({ key: 'a' }, 'a')).toBe(true);
  });
});

describe('sheetStatus (review v1.6.8: no endless "Making…")', () => {
  it('making while the painters load or the picture is being made', () => {
    expect(sheetStatus(false, null, null, null)).toBe('making');
    expect(sheetStatus(true, 'k', { key: 'old' }, null)).toBe('making');
  });
  it('ready only for the picture on screen', () => expect(sheetStatus(true, 'k', { key: 'k' }, null)).toBe('ready'));
  it('none when there is nothing to picture (no live times)', () => expect(sheetStatus(true, null, null, null)).toBe('none'));
  it('none when making this picture failed, until what is on screen changes', () => {
    expect(sheetStatus(true, 'k', null, 'k')).toBe('none');
    expect(sheetStatus(true, 'k2', null, 'k')).toBe('making');
  });
});
