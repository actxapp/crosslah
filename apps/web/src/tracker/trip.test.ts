import { describe, expect, it } from 'vitest';
import { COUNT_KEY, TRIPS_KEY, TripTracker, clearTrips, loadTrips, milestone, saveTrip, type Trip } from './trip';
import type { ZoneEvent } from './geofence';
import type { ZoneProps } from '../lib/types';

const z = (id: string, kind: string, dir: ZoneProps['dir'], extra: Partial<ZoneProps> = {}): ZoneProps =>
  ({ id, kind, dir, crossing: 'causeway', tier: 1, name: { en: id }, lat: 0, lng: 0, verified: false, ...extra }) as ZoneProps;
const ZONES = new Map<string, ZoneProps>([
  ['my_bsi_dep', z('my_bsi_dep', 'ciq_departure', 'jb_to_sg')],
  ['st_bsi_bay_sg', z('st_bsi_bay_sg', 'stop', 'jb_to_sg', { role: 'ciq_bay', place: 'my_bsi_dep' })],
  ['causeway_jb_sg', z('causeway_jb_sg', 'bridge', 'jb_to_sg')],
  ['sl_bridge_jb_sg', z('sl_bridge_jb_sg', 'bridge', 'jb_to_sg', { crossing: 'second_link' })],
  ['my_ksab_dep', z('my_ksab_dep', 'ciq_departure', 'jb_to_sg', { crossing: 'second_link' })],
  ['sg_woodlands_arr', z('sg_woodlands_arr', 'ciq_arrival', 'jb_to_sg')],
  ['sg_kranji_mrt', z('sg_kranji_mrt', 'mrt', 'both')],
]);
const T = (hms: string) => Date.parse(`2026-12-20T${hms}Z`);
const ev = (op: ZoneEvent['op'], zone: string, hms: string): ZoneEvent =>
  op === 'exit' ? { op, zone, ts: T(hms), acc: 0, spd: 'unknown' } : { op, zone, ts: T(hms), acc: 0 };
// the owner's own trip on 20 Dec (UTC)
const DEC20: ZoneEvent[] = [
  ev('enter', 'st_bsi_bay_sg', '06:41:02'), ev('exit', 'st_bsi_bay_sg', '06:41:20'),
  ev('enter', 'my_bsi_dep', '06:41:23'), ev('exit', 'my_bsi_dep', '06:48:00'),
  ev('enter', 'my_bsi_dep', '06:50:00'), ev('exit', 'my_bsi_dep', '06:58:00'),
  ev('enter', 'my_bsi_dep', '07:00:00'), ev('exit', 'my_bsi_dep', '07:05:03'),
  ev('enter', 'causeway_jb_sg', '07:17:24'), ev('exit', 'causeway_jb_sg', '07:24:20'),
  ev('enter', 'sg_woodlands_arr', '07:24:41'), ev('exit', 'sg_woodlands_arr', '07:30:00'),
  ev('enter', 'sg_woodlands_arr', '07:31:00'), ev('exit', 'sg_woodlands_arr', '07:38:11'),
  ev('enter', 'sg_kranji_mrt', '07:47:28'),
];
const no = () => false;

// `outside`: the app stayed open, so there were fixes outside every area between sightings (half a minute after
// each exit); without it the phone was locked between areas
function run(evs: ZoneEvent[], pub: (z: string) => boolean = no, outside = true) {
  const tr = new TripTracker(ZONES, 'jb_to_sg');
  const out: Trip[] = [];
  evs.forEach((e, i) => {
    const t = tr.onEvents([e], e.ts, pub);
    if (t) out.push(t);
    const next = evs[i + 1]?.ts ?? Infinity;
    if (outside && e.op === 'exit' && next > e.ts + 30_000) tr.onSide(null, e.ts + 30_000);
  });
  return { tr, out };
}

describe('TripTracker', () => {
  it('turns the 20 Dec trip into one crossing: 24 + 12 + 7 + 14 = 57 min', () => {
    const { tr, out } = run(DEC20); // finished when Kranji is reached, more than 5 min after leaving Woodlands
    expect(out).toHaveLength(1);
    const t = out[0];
    expect(t).toMatchObject({ dir: 'jb_to_sg', crossing: 'causeway', total: 57, start: T('06:41:02'), end: T('07:38:11'), counted: false });
    expect(t!.stages.map((s) => [s.kind, s.min])).toEqual([['dep', 24], ['between', 12], ['bridge', 7], ['arr', 14]]);
    expect(tr.open).toBe(false);
  });
  it('a short GPS bounce out of the arrival hall does not end the crossing early', () => {
    const { tr, out } = run(DEC20.slice(0, 12)); // left Woodlands at 07:30
    expect(out).toEqual([]);
    expect(tr.tick(T('07:33:00'))).toBeNull(); // only 3 min: may come back
    expect(tr.open).toBe(true);
  });
  it('is finished once, never twice', () => {
    const { tr } = run(DEC20.slice(0, 14));
    expect(tr.tick(T('07:44:00'))).not.toBeNull();
    expect(tr.tick(T('07:50:00'))).toBeNull();
  });
  it('first seen on the bridge: a crossing from the bridge, with no departure row', () => {
    const { out } = run(DEC20.slice(8));
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ from: 'bridge', start: T('07:17:24'), end: T('07:38:11'), total: 21 });
    expect(out[0]!.stages.map((s) => [s.kind, s.min])).toEqual([['bridge', 7], ['arr', 14]]);
  });
  it('the arrival hall alone is not a crossing', () => {
    const { tr, out } = run(DEC20.slice(10));
    expect(out).toEqual([]);
    expect(tr.open).toBe(false);
  });
  it('from the bridge, arrival hall missed: estimated too', () => {
    const { tr } = run(DEC20.slice(8, 10));
    const t = tr.onSide('sg', T('07:47:00'));
    expect(t).toMatchObject({ from: 'bridge', estimated: true, start: T('07:17:24'), end: T('07:35:40'), total: 18 });
    expect(t!.stages.map((s) => [s.kind, s.min, !!s.est])).toEqual([['bridge', 7, false], ['arr', 11, true]]);
  });
  it('from the bridge, a GPS jump back into the departure checkpoint is ignored', () => {
    const { tr } = run(DEC20.slice(8, 10));
    tr.onEvents([ev('enter', 'my_bsi_dep', '07:26:00')], T('07:26:00'), no);
    expect(tr.live).toMatchObject({ kind: 'bridge', from: 'bridge' });
    let t: Trip | null = null;
    for (const e of DEC20.slice(10)) t ??= tr.onEvents([e], e.ts, no);
    expect(t).toMatchObject({ from: 'bridge', total: 21 });
  });
  it('started on the bridge, then only seen back on the JB side: dropped after 20 min', () => {
    const { tr } = run(DEC20.slice(8, 9)); // a bridge sighting at 07:17:24 (maybe a GPS blip from JB Sentral)
    tr.onSide('my', T('07:30:00'));
    expect(tr.open).toBe(true);
    tr.onSide('my', T('07:38:00'));
    expect(tr.open).toBe(false);
  });
  it('a moment on the bridge, then the departure checkpoint: a crossing from the checkpoint after all', () => {
    const { tr } = run([ev('enter', 'causeway_jb_sg', '07:00:00'), ev('exit', 'causeway_jb_sg', '07:00:30'), ev('enter', 'my_bsi_dep', '07:05:00')]);
    expect(tr.live).toMatchObject({ kind: 'dep', start: T('07:05:00') });
    expect(tr.live!.from).toBeUndefined();
  });
  it('in the queue, a moment on the bridge, back in the queue: the queue goes on', () => {
    const { tr } = run([ev('enter', 'my_bsi_dep', '06:40:00'), ev('exit', 'my_bsi_dep', '07:00:00'), ev('enter', 'causeway_jb_sg', '07:00:10'), ev('exit', 'causeway_jb_sg', '07:00:40'),
      ev('enter', 'my_bsi_dep', '07:01:00'), ev('seen', 'my_bsi_dep', '07:30:00')]);
    expect(tr.live).toMatchObject({ kind: 'dep', at: T('07:30:00'), start: T('06:40:00') });
  });
  it('started at BSI, then the KSAB checkpoint: the Second Link it is', () => {
    const { tr } = run([ev('enter', 'my_bsi_dep', '07:00:00'), ev('exit', 'my_bsi_dep', '07:05:00'), ev('enter', 'my_ksab_dep', '07:40:00')]);
    expect(tr.live).toMatchObject({ crossing: 'second_link', kind: 'dep', start: T('07:40:00') });
  });
  it('turned back: on the JB side, well away from the checkpoint, 20 min on: dropped', () => {
    const { tr } = run(DEC20.slice(0, 8)); // BSI until 07:05:03
    expect(tr.onSide('my', T('07:20:00'), { farFromDep: true })).toBeNull();
    expect(tr.open).toBe(true);
    expect(tr.onSide('my', T('07:26:00'), { farFromDep: true })).toBeNull();
    expect(tr.open).toBe(false);
  });
  it('still near the checkpoint on the JB side (the queue outside it): kept', () => {
    const { tr } = run(DEC20.slice(0, 8));
    tr.onSide('my', T('07:40:00'));
    expect(tr.open).toBe(true);
  });
  it("the other crossing's bridge is ignored", () => {
    const { tr } = run(DEC20.slice(0, 8));
    tr.onEvents([ev('enter', 'sl_bridge_jb_sg', '07:17:00')], T('07:17:00'), no);
    expect(tr.live).toMatchObject({ kind: 'dep', crossing: 'causeway' });
  });
  it('a bounce back into the checkpoint after the bridge does not stretch it', () => {
    const evs = [...DEC20.slice(0, 9), ev('seen', 'causeway_jb_sg', '07:19:50'), ev('enter', 'my_bsi_dep', '07:20:00'), ev('exit', 'my_bsi_dep', '07:21:00'), ...DEC20.slice(9)];
    const { out } = run(evs);
    expect(out[0]!.stages.map((s) => [s.kind, s.min])).toEqual([['dep', 24], ['between', 12], ['bridge', 7], ['arr', 14]]);
  });
  it('a departure with nothing after it is dropped after 6 hours', () => {
    const { tr } = run(DEC20.slice(0, 8));
    expect(tr.open).toBe(true);
    expect(tr.tick(T('13:50:00'))).toBeNull();
    expect(tr.open).toBe(false);
  });
  it('arrival reached but never left (GPS lost) ends 30 min after it was last seen there', () => {
    const { tr } = run([...DEC20.slice(0, 11), ev('seen', 'sg_woodlands_arr', '07:35:00')]);
    expect(tr.tick(T('08:04:00'))).toBeNull();
    const t = tr.tick(T('08:05:01'));
    expect(t).toMatchObject({ end: T('07:35:00'), total: 54 });
  });
  it('changing direction mid-trip drops it', () => {
    const { tr } = run(DEC20.slice(0, 9));
    tr.setDirection('sg_to_jb');
    expect(tr.open).toBe(false);
    expect(tr.onEvents(DEC20.slice(9), T('07:40:00'), no)).toBeNull();
    expect(tr.tick(T('08:30:00'))).toBeNull();
  });
  it('counted when one of its areas was on the live board while there', () => {
    const { out } = run(DEC20, (id) => id === 'my_bsi_dep');
    expect(out[0]?.counted).toBe(true);
  });
  it('phone locked between areas: the unknown gap is split halfway, not counted as "in between"', () => {
    const { out } = run(DEC20, no, false);
    expect(out[0]).toMatchObject({ total: 57 });
    expect(out[0]!.stages.map((s) => [s.kind, s.min])).toEqual([['dep', 30], ['bridge', 13], ['arr', 14]]);
    expect(out[0]!.estimated).toBeUndefined();
  });
  it('arrival hall missed: an estimated crossing, ending halfway to the first fix in Singapore', () => {
    const { tr } = run(DEC20.slice(0, 10)); // bridge last seen 07:24:20, then locked
    const t = tr.onSide('sg', T('07:47:00')); // opened again in Singapore, 22 min later
    expect(t).toMatchObject({ estimated: true, end: T('07:35:40'), total: 55 });
    expect(t!.stages.map((s) => [s.kind, s.min, !!s.est])).toEqual([['dep', 24, false], ['between', 13, false], ['bridge', 7, false], ['arr', 11, true]]);
    expect(t!.stages.at(-1)!.zone).toBeNull();
    expect(tr.open).toBe(false);
  });
  it('first seen in Singapore and then locked: the clock alone waits an hour (a fix could still show the arrival)', () => {
    const { tr } = run(DEC20.slice(0, 10));
    expect(tr.onSide('sg', T('07:30:00'))).toBeNull(); // only 6 min after the bridge
    expect(tr.tick(T('07:44:30'))).toBeNull();
    expect(tr.tick(T('08:24:00'))).toBeNull();
    expect(tr.tick(T('08:24:30'))).toMatchObject({ estimated: true, end: T('07:27:10') });
  });
  it('a far fix too soon after the bridge to have passed the arrival hall: no guess', () => {
    const { tr } = run(DEC20.slice(0, 10));
    tr.onSide('sg', T('07:25:00')); // 40 s after the bridge, yet well away from the checkpoint: a GPS jump
    expect(tr.tick(T('08:30:00'))).toBeNull();
  });
  it('fixes near the arrival hall (its approach road, or inside before it is confirmed) are not "arrived"', () => {
    const { tr } = run(DEC20.slice(0, 10));
    expect(tr.onSide('sg', T('07:47:00'), { nearArr: true })).toBeNull(); // stuck in the jam outside Woodlands, 22 min on
    expect(tr.open).toBe(true);
    let t: Trip | null = null;
    for (const e of [ev('enter', 'sg_woodlands_arr', '07:55:00'), ev('exit', 'sg_woodlands_arr', '08:05:00'), ev('enter', 'sg_kranji_mrt', '08:15:00')]) t ??= tr.onEvents([e], e.ts, no);
    expect(t).toMatchObject({ end: T('08:05:00') });
    expect(t!.estimated).toBeUndefined();
  });
  it('the arrival hall seen at last wins over a guess that was due', () => {
    const { tr } = run(DEC20.slice(0, 10));
    tr.onSide('sg', T('07:30:00'));
    expect(tr.onEvents([ev('enter', 'sg_woodlands_arr', '08:30:00')], T('08:30:00'), no)).toBeNull();
    expect(tr.open).toBe(true);
  });
  it('back at the departure checkpoint after a fix on the far side: not a crossing yet', () => {
    const { tr } = run(DEC20.slice(0, 8)); // BSI until 07:05:03
    tr.onSide('sg', T('07:06:00')); // GPS jumped over the water
    tr.onEvents([ev('enter', 'my_bsi_dep', '07:10:00')], T('07:10:00'), no);
    expect(tr.tick(T('07:40:00'))).toBeNull();
    expect(tr.open).toBe(true);
  });
  it('live: the area last seen and when, gone once finished', () => {
    const { tr } = run(DEC20.slice(0, 9));
    expect(tr.live).toEqual({ dir: 'jb_to_sg', crossing: 'causeway', start: T('06:41:02'), kind: 'bridge', zone: 'causeway_jb_sg', at: T('07:17:24') });
    tr.onEvents(DEC20.slice(9), T('07:47:28'), no);
    expect(tr.live).toBeNull();
  });
  it('reaching the other side outside any area with no arrival seen: dropped, the pill is free again', () => {
    const { tr } = run(DEC20.slice(0, 8)); // BSI only, then the phone was locked
    expect(tr.onSide('my', T('07:20:00'))).toBeNull();
    expect(tr.open).toBe(true); // still on the JB side: maybe still queueing
    expect(tr.onSide('sg', T('08:30:00'))).toBeNull();
    expect(tr.open).toBe(false);
  });
  it('just off the bridge, on the way into the arrival hall: still crossing, and the arrival still counts', () => {
    const { tr } = run(DEC20.slice(0, 10)); // bridge left at 07:24:20
    expect(tr.onSide('sg', T('07:24:30'))).toBeNull();
    expect(tr.open).toBe(true);
    let t: Trip | null = null;
    for (const e of DEC20.slice(10)) t ??= tr.onEvents([e], e.ts, no);
    expect(t).toMatchObject({ total: 57 });
    expect(t!.estimated).toBeUndefined();
  });
  it('seen in Singapore an hour or more after the last checkpoint: we cannot tell, no card', () => {
    const { tr } = run(DEC20.slice(0, 10));
    expect(tr.onSide('sg', T('08:25:00'))).toBeNull();
    expect(tr.open).toBe(false);
  });
  it('arrival seen, then a fix on the other side outside any area: finished now', () => {
    const { tr } = run(DEC20.slice(0, 12)); // left Woodlands at 07:30, bounce window still open
    expect(tr.onSide('sg', T('07:31:00'))).toMatchObject({ end: T('07:30:00') });
    expect(tr.open).toBe(false);
  });
  it('a second trip starts clean', () => {
    const { tr, out } = run(DEC20);
    expect(out).toHaveLength(1);
    const back = DEC20.slice(0, 14).map((e) => ({ ...e, ts: e.ts + 6 * 3600_000 }));
    for (const e of back) tr.onEvents([e], e.ts, no);
    expect(tr.tick(T('13:44:00'))).toMatchObject({ total: 57 });
  });
});

function kv() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
}
const trip = (end: number): Trip => ({ id: String(end), dir: "jb_to_sg", crossing: "causeway", start: end - 3_420_000, end, total: 57, stages: [{ kind: "dep", zone: null, min: 24 }], counted: false });

describe('trip storage', () => {
  const NOW = T('08:00:00');
  it('keeps 48 hours and counts each saved trip', () => {
    const s = kv();
    expect(saveTrip(s, trip(NOW - 49 * 3600_000), NOW)).toBe(1);
    expect(saveTrip(s, trip(NOW - 1000), NOW)).toBe(2);
    expect(loadTrips(s, NOW).map((t) => t.end)).toEqual([NOW - 1000]);
  });
  it('a crossing from the bridge is kept as such; older ones are from the checkpoint', () => {
    const store = kv();
    saveTrip(store, trip(NOW - 120_000), NOW);
    saveTrip(store, { ...trip(NOW - 60_000), id: 'b', from: 'bridge' }, NOW);
    const [old, got] = loadTrips(store, NOW);
    expect(old!.from).toBeUndefined();
    expect(got!.from).toBe('bridge');
  });
  it('an estimated crossing is kept as estimated; older ones stay exact', () => {
    const store = kv();
    const est: Trip = { ...trip(NOW - 60_000), id: 'e', estimated: true, stages: [{ kind: 'dep', zone: null, min: 24 }, { kind: 'arr', zone: null, min: 11, est: true }] };
    saveTrip(store, trip(NOW - 120_000), NOW);
    saveTrip(store, est, NOW);
    const [old, got] = loadTrips(store, NOW);
    expect(old!.estimated).toBeUndefined();
    expect(got).toMatchObject({ estimated: true });
    expect(got!.stages[1]).toMatchObject({ est: true });
  });
  it('bad or odd saved data is ignored', () => {
    const s = kv();
    s.setItem(TRIPS_KEY, '{bad');
    expect(loadTrips(s, NOW)).toEqual([]);
    s.setItem(TRIPS_KEY, JSON.stringify([{ end: 'x' }, null, 5, trip(NOW), { ...trip(NOW), stages: [null] }, { ...trip(NOW), dir: 'up' }, { ...trip(NOW), stages: [{ kind: 'dep', min: 'x' }] }]));
    expect(loadTrips(s, NOW)).toHaveLength(1);
    s.setItem(COUNT_KEY, 'nope');
    expect(saveTrip(s, trip(NOW), NOW)).toBe(1);
  });
  it('clearing the crossings keeps the count', () => {
    const s = kv();
    saveTrip(s, trip(NOW), NOW);
    clearTrips(s);
    expect(loadTrips(s, NOW)).toEqual([]);
    expect(s.getItem(COUNT_KEY)).toBe('1');
  });
  it('the key matches the one sharing.ts clears without loading this file', () => expect(TRIPS_KEY).toBe('bp.trips.v1'));
  it('milestones at 1, 5, 10 and 25', () => {
    expect([1, 2, 5, 10, 25, 26, 0].map(milestone)).toEqual([1, null, 5, 10, 25, null, null]);
  });
});
