import { afterEach, describe, expect, it, vi } from 'vitest';
import { MANUAL_HOLD_MS, autoDirection, autoKnown, cardDue, sideFromPermission } from './autodir';

const NOW = 1_800_000_000_000;
const base = { side: 'my' as const, current: 'sg_to_jb' as const, manualAt: 0, now: NOW, tripOpen: false, inZone: false, enabled: true };

describe('autoDirection', () => {
  it('in Johor shows JB → SG', () => expect(autoDirection(base)).toBe('jb_to_sg'));
  it('in Singapore shows SG → JB', () => expect(autoDirection({ ...base, side: 'sg', current: 'jb_to_sg' })).toBe('sg_to_jb'));
  it('no change when already right', () => expect(autoDirection({ ...base, side: 'sg' })).toBeNull());
  it('a hand-picked direction holds for 3 hours', () => {
    expect(autoDirection({ ...base, manualAt: NOW - 3_600_000 })).toBeNull();
    expect(autoDirection({ ...base, manualAt: NOW - MANUAL_HOLD_MS - 1 })).toBe('jb_to_sg');
  });
  it('a hand-pick in the future (clock moved) still holds', () => expect(autoDirection({ ...base, manualAt: NOW + 60_000 })).toBeNull());
  it('never during a crossing, inside an area, when off, or when unsure', () => {
    expect(autoDirection({ ...base, tripOpen: true })).toBeNull();
    expect(autoDirection({ ...base, inZone: true })).toBeNull();
    expect(autoDirection({ ...base, enabled: false })).toBeNull();
    expect(autoDirection({ ...base, side: null })).toBeNull();
  });
});

describe('autoKnown', () => {
  it('a phone already on the right side counts as a known direction (no "Which way?")', () => {
    expect(autoKnown({ ...base, side: 'sg' })).toBe(true);
    expect(autoKnown({ ...base, side: 'my' })).toBe(false); // that one switches instead
    expect(autoKnown({ ...base, side: 'sg', inZone: true })).toBe(false);
    expect(autoKnown({ ...base, side: null })).toBe(false);
    expect(autoKnown({ ...base, side: 'sg', enabled: false })).toBe(false);
  });
});

describe('cardDue', () => {
  const trip = (end: number, id = 'a') => JSON.stringify([{ id, end }]);
  it('only for a crossing that ended in the last 6 hours and was not closed', () => {
    expect(cardDue(trip(NOW - 3_600_000), null, NOW)).toBe(true);
    expect(cardDue(trip(NOW - 7 * 3_600_000), null, NOW)).toBe(false);
    expect(cardDue(trip(NOW - 3_600_000), '"a"', NOW)).toBe(false);
    expect(cardDue(null, null, NOW)).toBe(false);
    expect(cardDue('{bad', null, NOW)).toBe(false);
  });
});

describe('sideFromPermission', () => {
  afterEach(() => vi.unstubAllGlobals());
  const geo = (lat: number, lng: number) => {
    const get = vi.fn((ok: (p: unknown) => void, _no?: unknown, _o?: PositionOptions) => ok({ coords: { latitude: lat, longitude: lng, accuracy: 30 } }));
    return get;
  };
  it('does nothing without the permissions API', async () => {
    const get = geo(1.46296, 103.76428);
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition: get } });
    expect(await sideFromPermission()).toBeNull();
    expect(get).not.toHaveBeenCalled();
  });
  it('never asks when location is not already allowed', async () => {
    const get = geo(1.46296, 103.76428);
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition: get }, permissions: { query: async () => ({ state: 'prompt' }) } });
    expect(await sideFromPermission()).toBeNull();
    expect(get).not.toHaveBeenCalled();
  });
  it('uses one fix when allowed', async () => {
    const get = geo(1.46296, 103.76428);
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition: get }, permissions: { query: async () => ({ state: 'granted' }) } });
    expect(await sideFromPermission()).toBe('my');
    expect(get).toHaveBeenCalledTimes(1);
    expect(get.mock.calls[0][2]).toMatchObject({ maximumAge: 600_000, timeout: 10_000, enableHighAccuracy: false });
  });
  it('says nothing near a checkpoint or bridge (arrival and departure halls look the same)', async () => {
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition: geo(1.4647, 103.7662) }, permissions: { query: async () => ({ state: 'granted' }) } });
    expect(await sideFromPermission([[1.46466, 103.76617]])).toBeNull();
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition: geo(1.49571, 103.74262) }, permissions: { query: async () => ({ state: 'granted' }) } });
    expect(await sideFromPermission([[1.46466, 103.76617]])).toBe('my');
  });
  it('a query that throws is ignored', async () => {
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition: geo(1, 1) }, permissions: { query: async () => { throw new Error('no'); } } });
    expect(await sideFromPermission()).toBeNull();
  });
  it('a failed fix is ignored', async () => {
    const get = vi.fn((_ok: unknown, err: (e: unknown) => void) => err({ code: 3 }));
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition: get }, permissions: { query: async () => ({ state: 'granted' }) } });
    expect(await sideFromPermission()).toBeNull();
  });
});
