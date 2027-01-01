import { describe, expect, it } from 'vitest';
import { PLACES, closeThrough, jbPlaces, pickIn, placeChips, stationIn, throughNow, usualWaits, whenOf } from './onwardPicks';
import type { OnwardDoc, Way } from './onward';
import type { JourneyOption, Route } from './types';
import type { Trip } from '../tracker/trip';

const way = (svc: string, place: string, hub: Way['hub'] = 'jbs') => ({ id: `${svc}-${place}`, feed: 'jb', svc, hub, place, out: [], back: [] }) as Way;
const doc = { v: 1, feeds: {}, ways: [way('J100', 'ksl'), way('J30', 'kulai'), way('J44', 'iskandar', 'larkin')], mrt: { stations: [['NS7', 'Kranji'], ['NS16', 'Ang Mo Kio']], from: {} } } as OnwardDoc;
const opt = (from: string, to: string) => ({ id: `${from}-${to}`, dir: 'sg_to_jb', from, to, crossing: 'causeway' }) as JourneyOption;
const now = Date.parse('2027-01-05T14:00:00+08:00'), MIN = 60_000;
const trip = (o: Partial<Trip> = {}) => ({ id: 'a', dir: 'sg_to_jb', crossing: 'causeway', start: now - 80 * MIN, end: now - 10 * MIN, ...o }) as Trip;

describe('which places to show', () => {
  it('has a name in every language for every place, and short names where the long one would not fit a chip', () => {
    for (const p of PLACES) for (const l of ['en', 'ms', 'zh', 'ta'] as const) { expect(p.name[l]).toBeTruthy(); expect((p.short ?? p.name)[l].length).toBeLessThanOrEqual(20); }
  });
  it('shows places with a bus or train from JB Sentral, or a bus from your own area', () => {
    expect(jbPlaces(doc, [opt('sg_north', 'my_jb_city'), opt('sg_north', 'my_larkin')], 'sg_north')).toEqual(['jb', 'ksl', 'kulai', 'larkin']);
    expect(jbPlaces(doc, [opt('sg_west', 'my_jb_city'), opt('sg_west', 'my_iskandar')], 'sg_west')).toEqual(['jb', 'ksl', 'kulai', 'iskandar']);
  });
  it('keeps the picked place in sight when it is one of the later ones', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];
    expect(placeChips(ids, 'b')).toEqual({ chips: ids.slice(0, 7), more: 2 });
    expect(placeChips(ids, 'i')).toEqual({ chips: [...ids.slice(0, 6), 'i'], more: 2 });
    expect(placeChips(ids.slice(0, 8), 'b')).toEqual({ chips: ids.slice(0, 8), more: 0 }); // "More" for one place would take as much room
  });
});

describe('what was saved on the phone', () => {
  it('a place that is gone, or something broken, falls back', () => {
    expect(pickIn('kulai', ['jb', 'kulai'])).toBe('kulai');
    for (const bad of ['gone', null, 7, { a: 1 }]) expect(pickIn(bad, ['jb', 'kulai'])).toBe('jb');
    expect(pickIn('gone', [])).toBeNull();
  });
  it('a home station that is no longer in the file is asked again', () => {
    expect(stationIn(doc, 'NS16')).toBe('NS16');
    for (const bad of ['XX1', null, 3, '']) expect(stationIn(doc, bad)).toBeNull();
    expect(stationIn({ ...doc, mrt: undefined }, 'NS16')).toBeNull();
  });
});

describe('"You are through" on Now', () => {
  it('after a shared Causeway crossing, for 90 minutes', () => {
    expect(throughNow({ tap: null, trips: [trip()], closed: null, now })).toEqual({ dir: 'sg_to_jb', at: now - 10 * MIN, by: 'trip' });
    expect(throughNow({ tap: null, trips: [trip({ end: now - 91 * MIN })], closed: null, now })).toBeNull();
    expect(throughNow({ tap: null, trips: [trip({ crossing: 'second_link' })], closed: null, now })).toBeNull();
  });
  it('after a tap; the newer of the two counts', () => {
    expect(throughNow({ tap: { dir: 'jb_to_sg', at: now - 5 * MIN }, trips: [], closed: null, now })).toEqual({ dir: 'jb_to_sg', at: now - 5 * MIN, by: 'tap' });
    expect(throughNow({ tap: { dir: 'sg_to_jb', at: now - 60 * MIN }, trips: [trip({ dir: 'jb_to_sg' })], closed: null, now })?.dir).toBe('jb_to_sg');
    // crossing over the Second Link after a tap at the Causeway: the tap is no longer where you are
    expect(throughNow({ tap: { dir: 'sg_to_jb', at: now - 60 * MIN }, trips: [trip({ crossing: 'second_link' })], closed: null, now })).toBeNull();
  });
  it('closed stays closed for that crossing, not for the way back', () => {
    const closed = { dir: 'sg_to_jb' as const, at: now - 12 * MIN };
    expect(throughNow({ tap: { dir: 'sg_to_jb', at: now - 14 * MIN }, trips: [], closed, now })).toBeNull();
    expect(throughNow({ tap: null, trips: [trip()], closed, now })).toBeNull(); // the shared crossing ended just after it was closed
    expect(throughNow({ tap: { dir: 'sg_to_jb', at: now - MIN }, trips: [trip()], closed, now })).toEqual({ dir: 'sg_to_jb', at: now - MIN, by: 'tap' }); // asked for again
    expect(throughNow({ tap: null, trips: [trip({ dir: 'jb_to_sg' })], closed, now })?.dir).toBe('jb_to_sg');
  });
  it('broken or future values on the phone show nothing', () => {
    for (const tap of [5, 'x', {}, { dir: 'up', at: now }, { dir: 'sg_to_jb', at: 'x' }, { dir: 'sg_to_jb', at: now + 10 * MIN }]) expect(throughNow({ tap, trips: [], closed: null, now })).toBeNull();
    expect(throughNow({ tap: { dir: 'sg_to_jb', at: now - MIN }, trips: [], closed: 'x', now })?.by).toBe('tap');
  });
  it('closing remembers the crossing closed', () => expect(closeThrough({ dir: 'sg_to_jb', at: now - MIN, by: 'tap' }, now)).toEqual({ dir: 'sg_to_jb', at: now }));
});

describe('times', () => {
  it('names the day only when it is not obvious', () => {
    const t = (s: string) => Date.parse(`${s}+08:00`);
    expect(whenOf(t('2027-01-05T15:00:00'), now)).toBe('time');
    expect(whenOf(t('2027-01-06T00:15:00'), t('2027-01-05T23:30:00'))).toBe('time');
    expect(whenOf(t('2027-01-06T06:05:00'), t('2027-01-05T23:30:00'))).toBe('tomorrow');
    expect(whenOf(t('2027-01-06T06:05:00'), t('2027-01-06T01:30:00'))).toBe('time');
    expect(whenOf(t('2027-01-08T06:05:00'), now)).toBe('day');
  });
  it('the usual wait is half the time between buses', () => {
    const r = (id: string, hw: [number, number]) => ({ id, hw }) as Route;
    expect(usualWaits([r('170X', [8, 12]), r('950', [8, 13])], ['170X', '950', '160'])).toEqual({ '170X': 6, 950: 7 });
  });
});
