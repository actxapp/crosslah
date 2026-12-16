// One-off: road-following lines for every bus route, written to apps/web/src/data/route-shapes.json.
// Waypoints: for LTA routes (160, 170, 170X, 950) the LTA BusRoutes stop sequence between our first and last call;
// for the others our pattern's call places. The public OSRM router (OpenStreetMap data, ODbL) snaps them to roads,
// at most 1 request per second and 25 waypoints per request. A route that fails keeps its previous line.
// Env: LTA_DATAMALL_KEY (optional; without it LTA routes use our call places too).
// Run: node --env-file=workers/edge/.dev.vars tools/route-shapes.mjs
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { bearing, chunks, dropNear, keepOrReplace, km, simplify, sliceBetween } from './route-shapes-lib.mjs';

const DATA = 'https://xjwabfntfdroelxwxugs.supabase.co/storage/v1/object/public/data';
const OUT = new URL('../apps/web/src/data/route-shapes.json', import.meta.url);
const OSRM = 'https://router.project-osrm.org/route/v1/driving';
const LTA = 'https://datamall2.mytransport.sg/ltaodataservice';
const KEY = process.env.LTA_DATAMALL_KEY;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const get = async (u, h = {}) => {
  const r = await fetch(u, { headers: { accept: 'application/json', 'user-agent': 'crosslah-route-shapes/1', ...h } });
  if (!r.ok) throw new Error(`${r.status} ${u.split('?')[0]}`);
  return r.json();
};
async function ltaAll(path) {
  const out = [];
  for (let skip = 0; ; skip += 500) {
    const j = await get(`${LTA}/${path}?$skip=${skip}`, { AccountKey: KEY });
    out.push(...j.value);
    if (j.value.length < 500) return out;
  }
}

const routes = (await get(`${DATA}/routes.json`)).routes;
const network = await get(`${DATA}/network.json`);
const zone = new Map(network.zones.features.map((f) => [f.properties.id, [f.properties.lng, f.properties.lat]]));
const kind = new Map(network.zones.features.map((f) => [f.properties.id, f.properties.kind]));
const CIQ = network.zones.features.filter((f) => f.properties.kind.startsWith('ciq_')).map((f) => [f.properties.lng, f.properties.lat]);
const old = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')).shapes : {};

// LTA stop sequences per service and direction, as [lng, lat]
const lta = new Map();
const ltaIds = routes.filter((r) => ['SBS Transit', 'SMRT'].includes(r.operator)).map((r) => r.id);
if (KEY && ltaIds.length) {
  const stops = new Map((await ltaAll('BusStops')).map((s) => [s.BusStopCode, [s.Longitude, s.Latitude]]));
  const seq = (await ltaAll('BusRoutes')).filter((r) => ltaIds.includes(r.ServiceNo)).sort((a, b) => a.StopSequence - b.StopSequence);
  for (const r of seq) {
    const k = `${r.ServiceNo}|${r.Direction}`;
    if (!lta.has(k)) lta.set(k, []);
    const p = stops.get(r.BusStopCode);
    if (p) lta.get(k).push(p);
  }
  console.log(`LTA: ${lta.size} service directions`);
}

const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
/** Waypoints as { p: [lng, lat] }. Points inside the checkpoints and on the bridge are dropped: they sit on bus-only
 * lanes or snap to the other carriageway, and between JB and SG stops the router can only take the one crossing. */
function waypoints(r, calls) {
  const pts = calls.map((c) => zone.get(c.z)).filter(Boolean);
  if (pts.length < 2) return pts.map((p) => ({ p }));
  let line = pts;
  const dirs = [1, 2].map((d) => lta.get(`${r.id}|${d}`)).filter(Boolean);
  let bestErr = Infinity;
  for (const s of dirs) { // the LTA direction whose slice passes closest to all our calls
    const slice = sliceBetween(s, pts[0], pts.at(-1));
    if (slice.length < 2) continue;
    const err = pts.reduce((sum, p) => sum + Math.min(...slice.map((q) => d2(p, q))), 0);
    if (err < bestErr) { bestErr = err; line = [pts[0], ...slice, pts.at(-1)]; }
  }
  const bridge = calls.filter((c) => kind.get(c.z) === 'bridge').map((c) => zone.get(c.z));
  const out = [line[0], ...dropNear(line.slice(1, -1), [...CIQ, ...bridge], 0.7), line.at(-1)].map((p) => ({ p }));
  // Second Link routes would otherwise be sent over the shorter Causeway: pin the bridge, in the direction of travel
  const sl = calls.find((c) => kind.get(c.z) === 'bridge' && c.z.startsWith('second_link'));
  const dep = calls.find((c) => kind.get(c.z) === 'ciq_departure'), arr = calls.find((c) => kind.get(c.z) === 'ciq_arrival');
  if (sl && dep && arr) {
    const bp = zone.get(sl.z);
    let at = 1, cost = Infinity; // insert where it adds the least distance
    for (let i = 1; i < out.length; i++) {
      const c = km(out[i - 1].p, bp) + km(bp, out[i].p) - km(out[i - 1].p, out[i].p);
      if (c < cost) { cost = c; at = i; }
    }
    out.splice(at, 0, { p: bp, b: Math.round(bearing(zone.get(dep.z), zone.get(arr.z))) });
  }
  return out;
}

async function road(pts) {
  const line = [];
  for (const c of chunks(pts, 25)) {
    const q = c.map(({ p: [lng, lat] }) => `${lng.toFixed(5)},${lat.toFixed(5)}`).join(';');
    const bearings = c.map((w) => (w.b != null ? `${w.b},60` : '')).join(';');
    const j = await get(`${OSRM}/${q}?overview=full&geometries=geojson&continue_straight=false&bearings=${bearings}`);
    await sleep(1100);
    const g = j.routes?.[0]?.geometry?.coordinates;
    if (j.code !== 'Ok' || !g?.length) return null;
    line.push(...(line.length ? g.slice(1) : g));
  }
  return simplify(line, 0.0001);
}

const shapes = { ...old };
let ok = 0, kept = 0;
for (const r of routes) {
  for (const p of r.patterns.filter((x) => x.variant === 'default')) {
    const key = `${r.id}|${p.dir}`;
    let next = null;
    try {
      const w = waypoints(r, p.calls);
      next = w.length >= 2 ? await road(w) : null;
    } catch (e) {
      console.warn(key, String(e));
    }
    shapes[key] = keepOrReplace(old[key], next);
    if (shapes[key] === next) ok++; else kept++;
    if (!shapes[key]) delete shapes[key];
    console.log(key, next ? `${next.length} pts` : 'kept previous');
  }
}
if (!Object.keys(shapes).length) throw new Error('no shapes: not writing an empty file');
mkdirSync(new URL('.', OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify({
  generated_at: new Date().toISOString(),
  source: 'Route lines derived from OpenStreetMap data (ODbL), routed with OSRM; LTA DataMall bus routes.',
  shapes,
}));
console.log(`done: ${ok} routed, ${kept} kept`);
