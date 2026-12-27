// Simulated travellers along the real journey options, producing GPS fixes that run through the
// REAL client code (Geofence + VisitQueue + rpcSender) into the REAL ingest_visits RPC.
//
//   npm run sim -- [--warm 90] [--live 120] [--rate 1] [--incident bsi|woodlands|tuas|ksab] [--sessions worker|direct]
//
// --warm N   : backfill the last N minutes instantly (timestamps in the past; RPC accepts up to 6h)
//              since v1.7.1 the server does not count visits it hears of over 5 minutes late (visits.rushed): use --live for those
// --live S   : then run in real time for S seconds (keep it ≤ 120)
// --rate X   : demand multiplier
// --incident : slow a checkpoint (x2.6 processing time) for the whole run
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Geofence, type Direction, type Fix } from '../../../apps/web/src/tracker/geofence';
import { VisitQueue, rpcSender, type KV } from '../../../apps/web/src/tracker/visits';
import { ANON_KEY, SUPABASE_URL, WORKER_URL, rpc } from './env';
import { demand } from './demand';

type Feature = { geometry: GeoJSON.Polygon; properties: { id: string; dir: 'both' | Direction; lat: number; lng: number; dwell?: number; kind: string } };
type Leg = { t: string; z?: string; min?: number; route?: string; hw?: { peak: number; off: number } };
type Option = { id: string; dir: Direction; from: string; to: string; routes: string[]; board: string; alight: string; legs: Leg[]; crossing: string };
type Network = { zones: { features: Feature[] }; options: Option[] };

const args = Object.fromEntries(
  process.argv.slice(2).reduce<[string, string][]>((acc, a, i, all) => (a.startsWith('--') ? [...acc, [a.slice(2), all[i + 1]?.startsWith('--') || all[i + 1] === undefined ? 'true' : all[i + 1]]] : acc), []),
);
const WARM_MIN = Number(args.warm ?? 90);
const LIVE_S = Math.min(Number(args.live ?? 60), 120);
const RATE = Number(args.rate ?? 1);
const INCIDENT = args.incident as string | undefined;
const SESSIONS = (args.sessions as string) ?? 'worker';

const INCIDENT_ZONES: Record<string, string[]> = {
  bsi: ['my_bsi_arr', 'my_bsi_dep'], woodlands: ['sg_woodlands_dep', 'sg_woodlands_arr'],
  tuas: ['sg_tuas_dep', 'sg_tuas_arr'], ksab: ['my_ksab_arr', 'my_ksab_dep'],
};
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const lognorm = (sigma = 0.25) => Math.exp(sigma * (Math.sqrt(-2 * Math.log(Math.random() || 1e-9)) * Math.cos(2 * Math.PI * Math.random())));

class MemKV implements KV {
  m = new Map<string, string>();
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
}

async function newSession(): Promise<string> {
  if (SESSIONS === 'worker') {
    try {
      // Turnstile test secret (local) accepts the dummy token
      const r = await fetch(`${WORKER_URL}/session`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ turnstile: 'XXXX.DUMMY.TOKEN.XXXX' }) });
      if (r.ok) return ((await r.json()) as { token: string }).token;
    } catch { /* fall through */ }
  }
  const token = randomBytes(32).toString('base64url');
  await rpc('create_session', { p_token_hash: createHash('sha256').update(token).digest('hex'), p_ttl_hours: 24 });
  return token;
}

// ---------- network ----------
const net = await rpc<Network>('build_network');
const zoneById = new Map(net.zones.features.map((f) => [f.properties.id, f]));
const geoZones = net.zones.features.map((f) => ({ id: f.properties.id, dir: f.properties.dir, geom: f.geometry }));

function insidePoint(id: string): [number, number] {
  const f = zoneById.get(id)!;
  const ring = f.geometry.coordinates[0];
  const cx = ring.reduce((a, p) => a + p[0], 0) / ring.length;
  const cy = ring.reduce((a, p) => a + p[1], 0) / ring.length;
  return [cx, cy];
}

// scheduled departures per (route, stop): next bus after t
const phase = new Map<string, number>();
function nextDeparture(route: string, stop: string, t: number, hwMin: number) {
  const key = `${route}@${stop}`;
  if (!phase.has(key)) phase.set(key, Math.random() * hwMin * 60_000);
  const hw = hwMin * 60_000 * rnd(0.85, 1.15);
  const p = phase.get(key)!;
  return t + (hw - ((t - p) % hw + hw) % hw);
}
// shared queues: any listed route boards; effective headway shrinks
const SHARED: Record<string, number> = { st_wdl_bay_jb: 4, st_bsi_bay_sg: 3 };

function serviceMin(z: string, t: number, dir: Direction) {
  const f = zoneById.get(z)!;
  const base = f.properties.dwell ?? 10;
  const d = demand(t, dir);
  const inc = INCIDENT && INCIDENT_ZONES[INCIDENT]?.includes(z) ? 2.6 : 1;
  return Math.max(2, base * (0.45 + 0.55 * d) * inc * lognorm(0.3));
}

/** Plan a traveller: list of [zoneId, enterAt, leaveAt, exitSpeed m/s] from a journey option. */
function plan(o: Option, start: number) {
  const visits: { z: string; a: number; b: number; v: number }[] = [];
  let t = start;
  for (const leg of o.legs) {
    if (leg.t === 'wait') {
      const peak = demand(t, o.dir) > 1;
      const hw = ((peak ? leg.hw!.peak : leg.hw!.off) || 15) / (SHARED[leg.z!] ?? 1);
      const dep = nextDeparture(SHARED[leg.z!] ? leg.z! : leg.route!, leg.z!, t, hw);
      visits.push({ z: leg.z!, a: t, b: dep, v: 9 });
      t = dep;
    } else if (leg.t === 'ride' || leg.t === 'walk') {
      t += (leg.min ?? 5) * 60_000 * rnd(0.9, 1.25);
    } else if (leg.t === 'ciq') {
      const m = serviceMin(leg.z!, t, o.dir);
      visits.push({ z: leg.z!, a: t, b: t + m * 60_000, v: 1.3 });
      t += m * 60_000 + 60_000;
    } else if (leg.t === 'bridge') {
      const jam = 1 + 1.5 * Math.max(0, demand(t, o.dir) - 1);
      const m = (leg.min ?? 5) * jam * lognorm(0.2);
      visits.push({ z: leg.z!, a: t, b: t + m * 60_000, v: 8 });
      t += m * 60_000 + 60_000;
    }
  }
  if (zoneById.has(o.alight)) visits.push({ z: o.alight, a: t, b: t + rnd(1, 3) * 60_000, v: 1.2 });
  return visits;
}

/** Turn a plan into fixes (every 20 s inside, two outside fixes between zones). */
function fixesFor(visits: ReturnType<typeof plan>): Fix[] {
  const out: Fix[] = [];
  for (let i = 0; i < visits.length; i++) {
    const v = visits[i];
    const [x, y] = insidePoint(v.z);
    for (let t = v.a; t <= v.b; t += 20_000) {
      const acc = Math.random() < 0.06 ? rnd(80, 200) : rnd(8, 40); // some fixes too poor -> dropped
      out.push({ lng: x + rnd(-1.2e-4, 1.2e-4), lat: y + rnd(-1.2e-4, 1.2e-4), accuracy: acc, ts: t, speed: rnd(0, 0.8) });
    }
    // leave: two fixes ~250 m away (outside every zone), at exit speed
    const away = [x + 0.0025, y + 0.0018];
    out.push({ lng: away[0], lat: away[1], accuracy: 15, ts: v.b + 15_000, speed: v.v });
    out.push({ lng: away[0] + 0.0005, lat: away[1], accuracy: 15, ts: v.b + 35_000, speed: v.v });
  }
  return out;
}

class Traveller {
  geo: Geofence;
  q: VisitQueue;
  fixes: Fix[];
  i = 0;
  constructor(o: Option, start: number, token: string) {
    this.geo = new Geofence(geoZones, o.dir);
    this.q = new VisitQueue(new MemKV(), rpcSender(SUPABASE_URL, ANON_KEY, async () => token), randomUUID);
    this.fixes = fixesFor(plan(o, start));
  }
  get done() { return this.i >= this.fixes.length; }
  /** feed fixes up to time t */
  step(t: number) {
    while (this.i < this.fixes.length && this.fixes[this.i].ts <= t) {
      const f = this.fixes[this.i++];
      this.q.add(this.geo.onFix(f), f.ts);
    }
    this.q.add([], t);
  }
}

// ---------- spawning ----------
export const AREA_W: Record<string, number> = {
  sg_north: 5, sg_city: 2.5, sg_west: 3, sg_east: 0.4, sg_south: 0.3,
  my_jb_city: 5, my_larkin: 3, my_bukit_indah: 3, my_gelang_patah: 1.2, my_iskandar: 0.8, my_forest_city: 0.3,
};
const weights = net.options.map((o) => ({
  o,
  w: ((AREA_W[o.from] ?? 1) * (AREA_W[o.to] ?? 1)) / net.options.filter((x) => x.from === o.from && x.to === o.to && x.dir === o.dir).length,
}));
function pickOption(dir: Direction) {
  const c = weights.filter((x) => x.o.dir === dir);
  let r = Math.random() * c.reduce((a, b) => a + b.w, 0);
  for (const x of c) if ((r -= x.w) <= 0) return x.o;
  return c[0].o;
}
const PER_MIN = 9 * RATE; // travellers/min/direction at demand 1.0

async function spawnBetween(t0: number, t1: number, list: Traveller[]) {
  const jobs: Promise<void>[] = [];
  for (let t = t0; t < t1; t += 60_000) {
    for (const dir of ['sg_to_jb', 'jb_to_sg'] as Direction[]) {
      const n = Math.round(PER_MIN * demand(t, dir) * rnd(0.7, 1.3));
      for (let k = 0; k < n; k++) {
        const start = t + Math.random() * 60_000;
        jobs.push(newSession().then((tok) => { list.push(new Traveller(pickOption(dir), start, tok)); }));
        if (jobs.length >= 25) { await Promise.all(jobs.splice(0)); }
      }
    }
  }
  await Promise.all(jobs);
}

const now = Date.now();
const travellers: Traveller[] = [];
console.log(`warm start: ${WARM_MIN} min${INCIDENT ? `, incident at ${INCIDENT}` : ''}, rate ${RATE}`);
await spawnBetween(now - WARM_MIN * 60_000, now, travellers);
let sent = 0;
for (const tr of travellers) tr.step(now);
// flush backlog (bounded concurrency)
for (let i = 0; i < travellers.length; i += 40) {
  await Promise.all(travellers.slice(i, i + 40).map(async (tr) => { const p = tr.q.pending; await tr.q.flush(now, true); sent += p - tr.q.pending; }));
}
console.log(`travellers ${travellers.length}, items sent ${sent}`);
await rpc('refresh_zone_live'); await rpc('estimate_journeys'); await rpc('refresh_stop_live');
const snap = await rpc<{ journeys: Record<string, [number | null]> }>('build_snapshot');
const h = Object.entries(snap.journeys).filter(([k]) => k.includes('|170X') || k.endsWith('|CW3')).slice(0, 4);
console.log('sample totals:', h.map(([k, v]) => `${k}=${v[0]}`).join('  '));

if (LIVE_S > 0) {
  console.log(`live for ${LIVE_S}s …`);
  const end = Date.now() + LIVE_S * 1000;
  let lastSpawn = Date.now();
  while (Date.now() < end) {
    await new Promise((r) => setTimeout(r, 5000));
    const t = Date.now();
    if (t - lastSpawn >= 60_000) { await spawnBetween(lastSpawn, t, travellers); lastSpawn = t; }
    const active = travellers.filter((x) => !x.done || x.q.pending > 0);
    for (const tr of active) tr.step(t);
    await Promise.all(active.map((tr) => tr.q.flush(t)));
  }
  await rpc('refresh_zone_live'); await rpc('estimate_journeys');
  const s2 = await rpc<{ journeys: Record<string, [number | null]> }>('build_snapshot');
  console.log('after live:', h.map(([k]) => `${k}=${s2.journeys[k]?.[0]}`).join('  '));
}
console.log('done');
