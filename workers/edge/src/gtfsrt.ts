// Minimal GTFS-Realtime VehiclePosition reader (protobuf wire format), so the Worker needs no protobuf library.
// Reads only: entity.vehicle.position {latitude, longitude, speed}, trip.route_id, timestamp and vehicle.id.

export interface Vehicle { lat: number; lng: number; speed?: number; route?: string; id?: string; ts?: number }

class R {
  i = 0;
  b: Uint8Array;
  end: number;
  constructor(b: Uint8Array, end = b.length) { this.b = b; this.end = end; }
  varint(): number {
    let x = 0, s = 0, c: number;
    do { c = this.b[this.i++]; x += (c & 0x7f) * 2 ** s; s += 7; } while (c & 0x80 && this.i < this.end);
    return x;
  }
  sub(): R { const len = this.varint(); const r = new R(this.b, this.i + len); r.i = this.i; this.i += len; return r; }
  f32(): number { const v = new DataView(this.b.buffer, this.b.byteOffset + this.i, 4).getFloat32(0, true); this.i += 4; return v; }
  skip(wt: number) {
    if (wt === 0) this.varint(); else if (wt === 1) this.i += 8; else if (wt === 2) { const n = this.varint(); this.i += n; } else if (wt === 5) this.i += 4;
    else throw new Error(`wire type ${wt}`);
  }
  *fields(): Generator<[number, number]> { while (this.i < this.end) { const k = this.varint(); yield [k >>> 3, k & 7]; } }
}

function str(r: R) { const s = r.sub(); return new TextDecoder().decode(s.b.subarray(s.i, s.end)); }

export function readVehicles(buf: ArrayBuffer): Vehicle[] {
  const out: Vehicle[] = [];
  const msg = new R(new Uint8Array(buf));
  for (const [f, wt] of msg.fields()) {
    if (f !== 2 || wt !== 2) { msg.skip(wt); continue; }             // FeedMessage.entity
    const ent = msg.sub();
    for (const [ef, ewt] of ent.fields()) {
      if (ef !== 4 || ewt !== 2) { ent.skip(ewt); continue; }        // FeedEntity.vehicle
      const vp = ent.sub();
      const v: Partial<Vehicle> = {};
      for (const [vf, vwt] of vp.fields()) {
        if (vf === 1 && vwt === 2) {                                  // trip
          const tr = vp.sub();
          for (const [tf, twt] of tr.fields()) { if (tf === 5 && twt === 2) v.route = str(tr); else tr.skip(twt); }
        } else if (vf === 2 && vwt === 2) {                           // position
          const p = vp.sub();
          for (const [pf, pwt] of p.fields()) {
            if (pwt === 5 && pf === 1) v.lat = p.f32(); else if (pwt === 5 && pf === 2) v.lng = p.f32();
            else if (pwt === 5 && pf === 5) v.speed = p.f32(); else p.skip(pwt);
          }
        } else if (vf === 5 && vwt === 0) v.ts = vp.varint();          // timestamp (s)
        else if (vf === 8 && vwt === 2) {                            // vehicle descriptor
          const vd = vp.sub();
          for (const [df, dwt] of vd.fields()) { if (df === 1 && dwt === 2) v.id = str(vd); else vd.skip(dwt); }
        } else vp.skip(vwt);
      }
      if (v.lat != null && v.lng != null) out.push(v as Vehicle);
    }
  }
  return out;
}

const kmBetween = (a: number, b: number, c: number, d: number) => Math.hypot((a - c) * 111, (b - d) * 111 * Math.cos((a * Math.PI) / 180));

/** BAS.MY stopped sending speeds, so work them out: buses within `r` km of `at` in both reads, with a new position
 *  10 s to 3 min later. Median km/h (stopped buses count as 0: that is the queue), or null with under 3 buses. */
export function jbBusKmh(a: Vehicle[], b: Vehicle[], at: [number, number], r: number): { kmh: number; n: number } | null {
  const first = new Map(a.filter((v) => v.id && v.ts).map((v) => [v.id!, v]));
  const speeds: number[] = [];
  for (const v of b) {
    const u = v.id ? first.get(v.id) : undefined;
    if (!u || !v.ts || !u.ts) continue;
    const dt = v.ts - u.ts;
    if (dt < 10 || dt > 180) continue;
    if (kmBetween(u.lat, u.lng, at[0], at[1]) > r || kmBetween(v.lat, v.lng, at[0], at[1]) > r) continue;
    speeds.push(kmBetween(u.lat, u.lng, v.lat, v.lng) / (dt / 3600));
  }
  if (speeds.length < 3) return null;
  speeds.sort((x, y) => x - y);
  return { kmh: Math.round(speeds[speeds.length >> 1] * 10) / 10, n: speeds.length };
}
