// On-device geofencing with turf.js. Raw fixes are evaluated here and discarded:
// nothing about a position leaves this module except "entered/left zone X at time T".
import area from '@turf/area';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import distance from '@turf/distance';
import pointToLineDistance from '@turf/point-to-line-distance';
import polygonToLine from '@turf/polygon-to-line';
import { point } from '@turf/helpers';

export type Direction = 'sg_to_jb' | 'jb_to_sg';
export interface GeoZone {
  id: string;
  dir: 'both' | Direction;
  geom: GeoJSON.Polygon;
}
export interface Fix { lat: number; lng: number; accuracy: number; ts: number; speed?: number | null }
export type Speed = 'walking' | 'vehicle' | 'unknown';
export type ZoneEvent =
  | { op: 'enter'; zone: string; ts: number; acc: number }
  | { op: 'seen'; zone: string; ts: number; acc: number }
  | { op: 'exit'; zone: string; ts: number; acc: number; spd: Speed };

export const MAX_ACCURACY_M = 75;
const ENTER_CONFIRM = 2;
const EXIT_CONFIRM = 2;
const EXIT_BUFFER_M = 25; // hysteresis
const VEHICLE_MS = 4; // > ~14 km/h
const STICKY_MS = 20 * 60_000; // keep a visit through GPS loss indoors (CIQ halls)

export const accBucket = (m: number) => (m <= 15 ? 0 : m <= 30 ? 1 : m <= 50 ? 2 : 3);

type Z = GeoZone & { area: number; feature: GeoJSON.Feature<GeoJSON.Polygon>; line: GeoJSON.Feature<GeoJSON.LineString> };

export class Geofence {
  private zones: Z[] = [];
  private cur: { z: Z; lastIn: number; out: number; acc: number } | null = null;
  private cand: { z: Z; n: number; first: number } | null = null;
  private lastFix: Fix | null = null;
  direction: Direction;

  constructor(zones: GeoZone[], direction: Direction) {
    this.direction = direction;
    this.setZones(zones);
  }
  setZones(zones: GeoZone[]) {
    this.zones = zones.map((z) => {
      const feature = { type: 'Feature', properties: {}, geometry: z.geom } as GeoJSON.Feature<GeoJSON.Polygon>;
      return { ...z, feature, area: area(feature), line: polygonToLine(feature) as GeoJSON.Feature<GeoJSON.LineString> };
    });
  }
  get current() { return this.cur?.z.id ?? null; }
  /** the last time an accepted fix was inside the current area (rough or outside fixes don't move it) */
  get lastIn() { return this.cur?.lastIn ?? null; }
  /** a fix in an area that is not confirmed yet: maybe already in it */
  get pending() { return this.cand !== null; }

  setDirection(d: Direction) {
    if (d !== this.direction) {
      this.direction = d;
      this.cur = null; // don't attribute an open visit to the other direction
      this.cand = null;
    }
  }

  /** smallest containing zone wins (bus bay inside the CIQ hall) */
  private match(p: GeoJSON.Feature<GeoJSON.Point>): Z | null {
    let best: Z | null = null;
    for (const z of this.zones) {
      if (z.dir !== 'both' && z.dir !== this.direction) continue;
      if (!booleanPointInPolygon(p, z.feature)) continue;
      if (!best || z.area < best.area) best = z;
    }
    return best;
  }

  private speedOf(f: Fix): Speed {
    if (f.speed != null && Number.isFinite(f.speed)) return f.speed >= VEHICLE_MS ? 'vehicle' : 'walking';
    const l = this.lastFix;
    if (!l || f.ts - l.ts < 3000) return 'unknown';
    const v = (distance([l.lng, l.lat], [f.lng, f.lat], { units: 'meters' }) / (f.ts - l.ts)) * 1000;
    return v >= VEHICLE_MS ? 'vehicle' : 'walking';
  }

  onFix(f: Fix): ZoneEvent[] {
    if (!(f.accuracy <= MAX_ACCURACY_M)) return []; // drops poor fixes and NaN
    const out: ZoneEvent[] = [];
    const p = point([f.lng, f.lat]);
    const m = this.match(p);
    const acc = accBucket(f.accuracy);
    const spd = this.speedOf(f);
    this.lastFix = f;

    if (this.cur) {
      const c = this.cur;
      const inside = booleanPointInPolygon(p, c.z.feature) || pointToLineDistance(p, c.z.line, { units: 'meters' }) <= EXIT_BUFFER_M;
      if (inside && (!m || m.id === c.z.id || m.area >= c.z.area)) {
        c.lastIn = f.ts; c.out = 0; c.acc = acc; this.cand = null;
      } else if (inside && m) {
        // moved into a smaller nested zone
        if (this.bump(m, f.ts)) {
          out.push({ op: 'exit', zone: c.z.id, ts: f.ts, acc, spd });
          out.push(this.enter(m, f.ts, acc));
        }
      } else {
        c.out++;
        if (m) this.bump(m, f.ts);
        if (c.out >= EXIT_CONFIRM) {
          out.push({ op: 'exit', zone: c.z.id, ts: c.lastIn, acc, spd });
          this.cur = null;
          if (this.cand && this.cand.n >= ENTER_CONFIRM) out.push(this.enter(this.cand.z, this.cand.first, acc));
        }
      }
    } else if (m) {
      if (this.bump(m, f.ts)) out.push(this.enter(m, this.cand!.first, acc));
    } else {
      this.cand = null;
    }
    return out;
  }

  /** periodic: drop a visit we've lost track of (no made-up exit is sent) */
  tick(now: number) {
    if (this.cur && now - this.cur.lastIn > STICKY_MS) this.cur = null;
  }
  /** after a long background gap we can't know when the user left: abandon */
  resume(now: number, maxGapMs = 5 * 60_000) {
    if (this.cur && now - this.cur.lastIn > maxGapMs) this.cur = null;
    this.cand = null; // a pre-gap candidate would back-date the next enter to before the gap
    this.lastFix = null;
  }
  abandon() { this.cur = null; this.cand = null; }

  private bump(z: Z, ts: number) {
    if (this.cand?.z.id === z.id) this.cand.n++;
    else this.cand = { z, n: 1, first: ts };
    return this.cand.n >= ENTER_CONFIRM;
  }
  private enter(z: Z, ts: number, acc: number): ZoneEvent {
    this.cur = { z, lastIn: ts, out: 0, acc };
    this.cand = null;
    return { op: 'enter', zone: z.id, ts, acc };
  }
}
