// crosslah edge Worker. Low-volume work only:
//  - POST /session: Turnstile check -> short-lived session token (hash stored in Supabase)
//  - scheduled (one cron, every minute): copy SQL-built JSON to Supabase Storage, camera links (+1 h replay list),
//    the daily SGD/MYR rate, and (with an LTA DataMall key) expressway times, incidents, live arrivals + crowding of the LTA-run cross-border buses, and MRT crowd
// Published JSON lives in a private Supabase Storage bucket ("data", since v1.6.2), read only with the service key.
// Browsers read it via GET /data/* (crosslah.app pages only, rate-limited: guard.ts), which this Worker answers from
// Cloudflare's edge cache (Cache API), so Supabase sees ~1 request per file per TTL per colo.
// GPS writes go browser -> Supabase RPC directly.

import { LIVE_PARTS, liveBundle } from './live';
import { docVersion, listVersions, reread, versioned } from './lists';
import { handleFeedback, handleHello } from './usage';
import { checkTurnstile, type Action } from './turnstile';
import { jpegSize, newFrames, packPoints, vehiclePoints, type Detection } from './vision';
import { GUIDES_AT, LOG_AT, answerRows, forecastRows, trialRows } from './answers';
import { serveGuide } from './guides';
import { compareTrips } from './admintraffic';
import { dataGuard, netKey, scripted } from './guard';
import { jamChecks } from './jamcheck';
import { bikeCounts, dirCounts, keepPoints, stageQueues, steadyCounts, vehicles, type CamCounts, type CamUsual, type RecentCounts } from './lanes';
import { mergeAlerts, type Alert, type Incident } from './alerts';
import { KEEP_MS, SIGNED_KEEP_MS, mergeFrames, type Frame } from './cams';
import { BRIDGE_PAGES, bridgeCrawl, bridgeCrawlKm, bridgeMissing, type BandLink } from './bands';
import { fuelRow } from './fuel';
import { jbBusKmh, readVehicles, type Vehicle } from './gtfsrt';
import { bridgeMinutes, type BridgeRow } from './bridge';
import { WorkerEntrypoint } from 'cloudflare:workers';
import { dailyCap, handleTomTom, parseSummary, sameOrigin, signPass, tripUrl, verifyPass } from './tomtom';
import { backfillSlots, dgsFetch } from './dgs';
import { MY_URL, SG_24H_URL, SG_2H_URL, TEMP_URL, jbForecast, sg24Periods, sgForecast, tempNear, type JbDay, type SgForecast, type SgPeriod, type Temp } from './weather';
import { RAIN_URL, rainNear, type Rain } from './rain';
import { liveOk, nextDoc, noticeNow, shown, track, type LiveDoc } from './onward';
import { WARN_URL, johorWarnings, mrtTrouble, type Warning } from './warnings';
import type { OnwardDoc } from '../../../apps/web/src/lib/onward';
import { backString } from '../../../apps/web/src/lib/behind';

export interface Env {
  ASSETS: Fetcher;
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  TURNSTILE_SECRET: string;
  LTA_DATAMALL_KEY?: string;
  DEV_TOOLS?: string; // "true" enables GET /__publish and /__vision (local only)
  AI?: { run(model: string, input: unknown): Promise<unknown> }; // Workers AI: vehicle counts from camera frames
  CAMERA_IDS: string;
  SESSION_TTL_HOURS: string;
  DATA_GOV_SG_KEY?: string; // secret, optional: data.gov.sg API key for its higher rate limit (works keyless too)
  TOM_TOM_KEY?: string; // secret: live TomTom traffic for each visitor, never stored
  TOMTOM_DAILY_CAP?: string; // calls per Singapore day (default 600: TomTom's free tier is 20,000 Routing requests a month)
  TOMTOM_LIMIT?: { limit(o: { key: string }): Promise<{ success: boolean }> }; // Cloudflare Rate Limiting: 10/min per IP
  HELLO_LIMIT?: { limit(o: { key: string }): Promise<{ success: boolean }> }; // usage counts: 10/min per IP
  FEEDBACK_LIMIT?: { limit(o: { key: string }): Promise<{ success: boolean }> }; // feedback: 2/min per IP
  SESSION_LIMIT?: { limit(o: { key: string }): Promise<{ success: boolean }> }; // new sharing sessions: 10/min per IP (v1.7.1)
  DATA_LIMIT?: { limit(o: { key: string }): Promise<{ success: boolean }> }; // /data: 300/min per IP (v1.6.2)
}

const LTA = 'https://datamall2.mytransport.sg/ltaodataservice';
const HEADLINES = ['causeway_sg_to_jb', 'causeway_jb_to_sg', 'second_link_sg_to_jb', 'second_link_jb_to_sg'];

/** data.gov.sg request, with our API key when one is set (higher rate limit); see dgs.ts. */
const dgs = (env: Env, url: string) => dgsFetch(url, env.DATA_GOV_SG_KEY);

async function rpc(env: Env, fn: string, args: unknown = {}, signal?: AbortSignal): Promise<Response> {
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(args),
    signal,
  });
  if (!res.ok) throw new Error(`rpc ${fn} ${res.status}: ${await res.text()}`);
  return res;
}

async function publish(env: Env, key: string, body: string, maxAge: number, signal?: AbortSignal) {
  const res = await fetch(`${env.SUPABASE_URL}/storage/v1/object/data/${key}`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      'content-type': 'application/json',
      'cache-control': `max-age=${maxAge}`,
      'x-upsert': 'true',
    },
    body,
    signal,
  });
  if (!res.ok) throw new Error(`storage ${key} ${res.status}: ${await res.text()}`);
}

/** Reads one of our published files. The bucket is private (v1.6.2): only the Worker (and the admin dashboard)
 *  read it, with the service key; visitors get the files through /data on crosslah.app. */
function readData(env: Env, key: string, signal?: AbortSignal): Promise<Response> {
  return fetch(`${env.SUPABASE_URL}/storage/v1/object/authenticated/data/${key}`, {
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` },
    signal,
  });
}

async function copy(env: Env, fn: string, key: string, maxAge: number, args: unknown = {}) {
  const body = await (await rpc(env, fn, args)).text();
  await publish(env, key, body, maxAge);
  return body;
}

/** The lists that rarely change (lists.ts): published again only after an edit, both files before the version is marked
 *  as published, so a page never hears of a version it cannot get. */
async function publishLists(env: Env, version: string | null) {
  // done or given up before the next minute's run, so a slow upload cannot land on top of a newer one
  const signal = AbortSignal.timeout(45_000);
  const [net, routes] = await Promise.all(['build_network', 'build_routes'].map(async (fn) => (await rpc(env, fn, {}, signal)).text()));
  // 30 s in storage's own cache, like the live files: after an edit the Worker must get the new file, not a kept one
  await publish(env, 'routes.json', routes, 30, signal);
  await publish(env, 'network.json', net, 30, signal);
  if (version) await rpc(env, 'mark_network_published', { p_version: version }, signal);
}

/** Every history file from one database call (build_histories), each then saved on its own: one failed save does not
 *  hold back the rest. */
async function publishHistories(env: Env) {
  const rows = (await (await rpc(env, 'build_histories', { p_journeys: [...HEADLINES, 'typical'] })).json()) as { journey: string; doc: string }[];
  const saved = await Promise.allSettled(rows.map((r) => publish(env, `history/${r.journey}.json`, r.doc, 600)));
  for (const r of saved) if (r.status === 'rejected') console.error(String(r.reason));
  if (rows.length !== HEADLINES.length + 1) console.error(`build_histories: ${rows.length} files`);
}

// ---------- cameras ----------
// LTA refreshes these cameras every 5 minutes. data.gov.sg (official, keyless, Singapore Open Data Licence) serves
// each frame at a permanent link, so the last hour can be replayed by keeping only the links: no images are stored.
// DataMall links expire after 15 minutes, so they are used only for the latest frame when data.gov.sg is down.
type CamDoc = {
  generated_at: string; attribution: string; source: string; mock?: boolean; frames: Frame[]; history?: Record<string, [string, string][]>;
  /** latest vehicles per camera direction (cars, lorries, buses) and the queue ratios built from them (lanes.ts) */
  counts?: CamCounts; queues?: ReturnType<typeof stageQueues>;
  /** the last 3 counts per camera direction; counts is the middle of them (lanes.ts steadyCounts) */
  recent?: RecentCounts;
  /** motorbikes per camera direction (middle of the last 3 frames), and those last 3 */
  bikes?: CamCounts; bikes_recent?: RecentCounts;
};
const REPLAY_MS = 65 * 60_000;

async function fetchCameras(env: Env): Promise<{ frames: Frame[]; source: string; permanent: boolean }> {
  const ids = new Set(env.CAMERA_IDS.split(','));
  const res = await dgs(env, 'https://api.data.gov.sg/v1/transport/traffic-images').catch(() => null);
  if (res?.ok) {
    const j = (await res.json()) as {
      items: { cameras: { camera_id: string; image: string; timestamp: string; location: { latitude: number; longitude: number } }[] }[];
    };
    const frames = (j.items[0]?.cameras ?? []).filter((c) => ids.has(c.camera_id)).map((c) => ({
      id: c.camera_id, image: c.image, captured_at: c.timestamp, lat: c.location.latitude, lng: c.location.longitude,
    }));
    if (frames.length) return { source: 'LTA via data.gov.sg traffic-images', frames, permanent: true };
  }
  if (!env.LTA_DATAMALL_KEY) throw new Error('traffic-images unavailable');
  const dm = await fetch(`${LTA}/Traffic-Imagesv2`, { headers: { AccountKey: env.LTA_DATAMALL_KEY, accept: 'application/json' } });
  if (!dm.ok) throw new Error(`Traffic-Imagesv2 ${dm.status}`);
  const j = (await dm.json()) as { value: { CameraID: string; ImageLink: string; Latitude: number; Longitude: number }[] };
  // The capture time is in the file name: <id>_<hhmm>_<yyyymmddHHMMSS UTC>_<hash>.jpg
  const when = (link: string) => {
    const m = /_(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})_[^/]*\.jpg/.exec(link.split('?')[0]);
    return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z` : null;
  };
  return {
    source: 'LTA DataMall Traffic-Imagesv2', permanent: false,
    frames: j.value.filter((c) => ids.has(c.CameraID)).map((c) => ({
      id: c.CameraID, image: c.ImageLink, captured_at: when(c.ImageLink), lat: c.Latitude, lng: c.Longitude,
    })),
  };
}

async function backfill(env: Env, history: Record<string, [string, string][]>) {
  const ids = new Set(env.CAMERA_IDS.split(','));
  const sg = (ms: number) => new Date(ms + 8 * 3600_000).toISOString().slice(0, 19); // data.gov.sg wants SGT
  // a third of the hour per run (≤ 4 requests): the hour fills in 3 minutes without bursting past data.gov.sg's limit
  const at = backfillSlots(new Date().getUTCMinutes()).map((k) => sg(Date.now() - (k + 1) * 5 * 60_000));
  type Doc = { items: { cameras: { camera_id: string; image: string; timestamp: string }[] }[] };
  const docs = await Promise.all(at.map((t) => dgs(env, `https://api.data.gov.sg/v1/transport/traffic-images?date_time=${t}`)
    .then((r) => (r.ok ? (r.json() as Promise<Doc>) : null)).catch(() => null)));
  const cutoff = Date.now() - REPLAY_MS;
  for (const d of docs) for (const c of d?.items[0]?.cameras ?? []) {
    if (!ids.has(c.camera_id) || Date.parse(c.timestamp) <= cutoff) continue;
    const list = (history[c.camera_id] ??= []);
    if (!list.some(([u]) => u === c.image)) list.push([c.image, c.timestamp]);
  }
}

const DETR = '@cf/facebook/detr-resnet-50';
/** Vehicle counts for one camera frame (Workers AI). The image is only read here; nothing of it is stored. */
async function countFrame(env: Env, f: Frame) {
  if (!env.AI || !f.image || !f.captured_at) return null;
  const res = await fetch(f.image, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) return null;
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (!jpegSize(bytes)) return null; // not an image (an error page, say)
  const dets = (await env.AI.run(DETR, { image: [...bytes] })) as Detection[];
  const pts = vehiclePoints(Array.isArray(dets) ? dets : []);
  const kept = keepPoints(f.id, pts); // no people: riders become their motorbike, anyone else is dropped
  const d = dirCounts(f.id, kept);
  return { cam: f.id, at: f.captured_at, total: kept.length, v: packPoints(kept), jb: d ? vehicles(d.jb) : null, sg: d ? vehicles(d.sg) : null, bikes: bikeCounts(f.id, kept), pts };
}

/** The usual count per camera direction and Singapore hour (14-day median), kept in its own file and refreshed hourly:
 *  [cam, dir, hour, median, days with counts]. Not in cameras.json, which every visitor loads each minute. */
type UsualDoc = { at: string; rows: [string, 'jb' | 'sg', number, number, number][] };
async function camUsual(env: Env, now: number): Promise<CamUsual[]> {
  let doc = await readData(env, 'cam_usual.json')
    .then((r) => (r.ok ? (r.json() as Promise<UsualDoc>) : null)).catch(() => null);
  if (!doc || !(now - Date.parse(doc.at) < 3600_000)) {
    try {
      const rows = (await (await rpc(env, 'cam_usual')).json()) as { cam: string; dir: 'jb' | 'sg'; hr: number; med: number; days: number }[];
      doc = { at: new Date(now).toISOString(), rows: rows.map((r) => [r.cam, r.dir, r.hr, r.med, r.days]) };
      await publish(env, 'cam_usual.json', JSON.stringify(doc), 3600);
    } catch (e) { console.error(String(e)); } // keep the last usual
  }
  return (doc?.rows ?? []).map(([cam, dir, hr, med, days]) => ({ cam, dir, hr, med, days }));
}

/** Count vehicles in each camera frame that is new since the last run, keep the counts, and add the camera queues for
 *  the driving estimate to cameras.json (written again, with the same time, only when there are new counts). */
async function countCams(env: Env, frames: Frame[], prev: Frame[] | undefined, doc: CamDoc | null) {
  const rows = (await Promise.all(newFrames(frames, prev).map((f) => countFrame(env, f).catch((e) => { console.error(String(e)); return null; }))))
    .filter((r) => r != null);
  if (!rows.length) return;
  await rpc(env, 'ingest_cam_counts', { p: rows.map(({ pts: _pts, bikes: _bikes, ...r }) => r) });
  if (!doc) return;
  const now = Date.now();
  // a doc from before the last 3 were kept starts from its latest counts
  const prevRecent = doc.recent ?? Object.fromEntries(Object.entries(doc.counts ?? {}).map(([cam, d]) => [cam, { jb: d.jb && [d.jb], sg: d.sg && [d.sg] }]));
  const { recent, counts } = steadyCounts(prevRecent, rows, now);
  const queues = stageQueues(counts, await camUsual(env, now), now);
  // motorbikes each way, steadied the same way: the app keeps a car jam off the motorbike time when there are almost none.
  // bikeCounts is null only for a camera with no lanes drawn; steadyCounts skips those rows, as it does for the cars.
  const b = steadyCounts(doc.bikes_recent, rows.map((r) => ({ cam: r.cam, at: r.at, jb: r.bikes?.jb ?? null, sg: r.bikes?.sg ?? null })), now);
  await publish(env, 'cameras.json', JSON.stringify({ ...doc, counts, queues, recent, bikes: b.counts, bikes_recent: b.recent }), 60);
}

/** Every minute: publish the cameras, then count vehicles in the new frames (after, so counting never delays them). */
async function publishCameras(env: Env) {
  const { got, prev, doc } = await writeCameras(env);
  if (got) await countCams(env, got.frames, prev?.frames, doc).catch((e) => console.error(String(e)));
}

/** Latest frame per camera, plus the last hour of permanent frame links for replay. */
async function writeCameras(env: Env) {
  const prev = (await readData(env, 'cameras.json')
    .then((r) => (r.ok ? (r.json() as Promise<CamDoc>) : null)).catch(() => null));
  const history: Record<string, [string, string][]> = {};
  const cutoff = Date.now() - REPLAY_MS;
  for (const [id, list] of Object.entries(prev?.history ?? {})) history[id] = list.filter(([, at]) => Date.parse(at) > cutoff);
  let got: Awaited<ReturnType<typeof fetchCameras>> | null = null;
  try {
    // Cold start (new deploy or a long outage): fill the last hour once from data.gov.sg's past frames.
    if (Math.max(0, ...Object.values(history).map((l) => l.length)) < 6) await backfill(env, history);
    got = await fetchCameras(env);
    if (got.permanent) {
      for (const f of got.frames) {
        if (!f.image || !f.captured_at) continue;
        const list = (history[f.id] ??= []);
        if (!list.some(([u]) => u === f.image)) list.push([f.image, f.captured_at]);
        list.sort((a, b) => Date.parse(a[1]) - Date.parse(b[1]));
      }
    }
  } catch (e) { console.error(String(e)); }
  // a camera the feed missed, or a failed fetch, keeps its last good frame (the app shows how old it is)
  // DataMall links are signed and stop working after ~15 minutes; data.gov.sg links are permanent
  const keep = prev?.source?.includes('DataMall') ? SIGNED_KEEP_MS : KEEP_MS;
  const frames = mergeFrames(prev?.mock ? null : prev?.frames, got?.frames ?? null, env.CAMERA_IDS.split(','), Date.now(), keep);
  const out: Omit<CamDoc, 'generated_at' | 'attribution'> = got ? { source: got.source, frames }
    : frames.some((f) => f.image) ? { source: prev?.source ?? 'LTA', frames }
    : { source: 'mock (LTA fetch failed)', mock: true, frames };
  const sameFrames = prev && !out.mock && JSON.stringify(prev.frames.map((f) => f.image)) === JSON.stringify(out.frames.map((f) => f.image));
  // LTA did not answer and the kept frames are unchanged: leave the file (and its time) as it is, so the app shows its age
  if (!got && sameFrames) return { got, prev, doc: prev };
  // nothing new since the last run: skip the write
  if (sameFrames && Date.now() - Date.parse(prev.generated_at) < 10 * 60_000) return { got, prev, doc: prev };
  // after a failed fetch the file keeps the time LTA last answered, so "Updated" does not claim fresh data
  const at = got || !prev ? new Date().toISOString() : prev.generated_at;
  // the camera counts and queues carry over until countCams writes new ones
  const doc: CamDoc = { generated_at: at, attribution: 'Source: LTA', ...out, history, counts: prev?.counts, queues: prev?.queues, recent: prev?.recent, bikes: prev?.bikes, bikes_recent: prev?.bikes_recent };
  await publish(env, 'cameras.json', JSON.stringify(doc), 60);
  return { got, prev, doc };
}

// ---------- exchange rate (Bank Negara Malaysia noon rate via data.gov.my, CC BY 4.0) ----------
async function publishFx(env: Env) {
  const res = await fetch('https://api.data.gov.my/data-catalogue/?id=exchangerates_daily_1200&sort=-date&limit=1&filter=middle@rate_type&include=date,sgd');
  if (!res.ok) throw new Error(`fx ${res.status}`);
  const [row] = (await res.json()) as { date: string; sgd: number | null }[];
  if (!row?.sgd || !(row.sgd > 1 && row.sgd < 10)) throw new Error('fx: no SGD rate');
  // weekly pump prices; optional: the rate is published without them if data.gov.my does not answer
  const fuel = await fetch('https://api.data.gov.my/data-catalogue/?id=fuelprice&sort=-date&limit=1&filter=level@series_type&include=date,ron95,ron97,diesel,series_type')
    .then((r) => (r.ok ? r.json() : null)).then(fuelRow).catch(() => null);
  await publish(env, 'fx.json', JSON.stringify({
    generated_at: new Date().toISOString(), date: row.date, myr_per_sgd: row.sgd, fuel,
    source: 'Bank Negara Malaysia exchange rates (12:00 middle rate); Ministry of Finance weekly fuel prices; both via data.gov.my, CC BY 4.0',
  }), 3600);
}

// ---------- LTA road data (needs a free DataMall AccountKey) ----------
// Checkpoint locations (public infrastructure) for picking out nearby incidents.
const CHECKPOINTS: [string, number, number][] = [['causeway', 1.4452, 103.7683], ['second_link', 1.3478, 103.6356]];

async function ltaAll<T>(env: Env, path: string): Promise<T[]> {
  const out: T[] = [];
  for (let skip = 0; skip < 2000; skip += 500) {
    const res = await fetch(`${LTA}/${path}${skip ? `?$skip=${skip}` : ''}`, { headers: { AccountKey: env.LTA_DATAMALL_KEY!, accept: 'application/json' } });
    if (!res.ok) throw new Error(`LTA ${path} ${res.status}`);
    const page = ((await res.json()) as { value: T[] }).value ?? [];
    out.push(...page);
    if (page.length < 500) break;
  }
  return out;
}
function km(lat1: number, lng1: number, lat2: number, lng2: number) {
  const r = Math.PI / 180, x = (lng2 - lng1) * r * Math.cos(((lat1 + lat2) / 2) * r), y = (lat2 - lat1) * r;
  return Math.hypot(x, y) * 6371;
}

type LtaIncident = { Type: string; Latitude: number; Longitude: number; Message: string };
/** Incidents within 4 km of a checkpoint. Only the type and LTA's own message are kept, never the coordinates. */
function nearIncidents(incs: LtaIncident[]): Incident[] {
  return incs.flatMap((i) => {
    const near = CHECKPOINTS.find(([, la, ln]) => km(i.Latitude, i.Longitude, la, ln) <= 4);
    return near ? [{ crossing: near[0], type: i.Type, message: i.Message }] : [];
  });
}

async function pollRoads(env: Env) {
  if (!env.LTA_DATAMALL_KEY) return;
  type Seg = { Name: string; FarEndPoint: string; EstTime: number };
  const [segs, incs] = await Promise.all([
    ltaAll<Seg>(env, 'EstTravelTimes'),
    ltaAll<LtaIncident>(env, 'TrafficIncidents').catch(() => [] as LtaIncident[]),
  ]);
  // Sum the expressway segments heading to each checkpoint: BKE towards Woodlands, AYE towards Tuas.
  const sum = (name: string, far: RegExp) => {
    const s = segs.filter((x) => x.Name === name && far.test(x.FarEndPoint) && x.EstTime >= 0);
    return s.length ? s.reduce((a, x) => a + x.EstTime, 0) : undefined;
  };
  const routes = { bke_woodlands: sum('BKE', /WOODLANDS/i), aye_tuas: sum('AYE', /TUAS/i) };
  const incidents = nearIncidents(incs).slice(0, 8);
  await rpc(env, 'ingest_road', { p: { routes, incidents } });
}

// ---------- crowd benchmarks (no personal data: counts, levels, bus positions) ----------
// Stations next to the cross-border bus stops: Kranji, Marsiling, Woodlands (NSL/TEL), Woodlands North (RTS), Tuas Link.
const MRT: Record<string, string[]> = { NSL: ['NS7', 'NS8', 'NS9'], TEL: ['TE1', 'TE2'], EWL: ['EW33'] };
const JB_CIQ: [number, number] = [1.4647, 103.7662];

/** Every stop our LTA-run routes (160, 170, 170X, 950) call at, both sides of the border; codes without services are
 *  PV-only. Kept until the lists are edited (lists.ts). */
let busTargets: ((version: string | null) => Promise<{ code: string; services: string[] }[]>) | undefined;

async function pollBusLoad(env: Env, version: string | null) {
  if (!env.LTA_DATAMALL_KEY) return;
  busTargets ??= versioned(async () => ((await (await rpc(env, 'crowd_targets')).json()) as { code: string; services: string[] }[])
    .filter((t) => t.services.length));
  const targets = await busTargets(version);
  type Next = { EstimatedArrival?: string; Load?: string; Monitored?: number; Latitude?: string; Longitude?: string; Feature?: string };
  type Svc = { ServiceNo: string; NextBus?: Next; NextBus2?: Next; NextBus3?: Next };
  const now = Date.now();
  const got = await Promise.all(targets.map(async (t) => {
    const res = await fetch(`${LTA}/v3/BusArrival?BusStopCode=${t.code}`, { headers: { AccountKey: env.LTA_DATAMALL_KEY!, accept: 'application/json' } });
    if (!res.ok) return [];
    const j = (await res.json()) as { Services?: Svc[] };
    return (j.Services ?? []).filter((s) => t.services.includes(s.ServiceNo)).map((s) => ({ code: t.code, s }));
  }));
  const bus: unknown[] = [];
  const next: unknown[] = [];
  const onBay: BridgeRow[] = [];
  for (const { code, s } of got.flat()) {
    const buses = [s.NextBus, s.NextBus2, s.NextBus3].flatMap((b) => {
      const at = b?.EstimatedArrival ? Date.parse(b.EstimatedArrival) : NaN;
      if (!Number.isFinite(at) || !b?.Load) return [];
      const gps = b.Monitored === 1 ? 1 : 0, lat = Number(b.Latitude), lng = Number(b.Longitude);
      // position (vehicle only) when GPS-tracked; WAB = wheelchair-accessible bus
      return [[Math.round(at / 1000), b.Load, gps, gps && lat ? lat : null, gps && lng ? lng : null, b.Feature === 'WAB' ? 1 : 0]];
    });
    next.push({ code, service: s.ServiceNo, buses });
    for (const b of buses) onBay.push({ code, service: s.ServiceNo, at: (b[0] as number) * 1000, lat: b[3] as number | null, lng: b[4] as number | null });
    if (s.NextBus?.Load) bus.push({ code, service: s.ServiceNo, load: s.NextBus.Load,
      eta: s.NextBus.EstimatedArrival ? Math.max(0, (Date.parse(s.NextBus.EstimatedArrival) - now) / 60_000) : null });
  }
  if (next.length) await rpc(env, 'ingest_crowd', { p: { bus, next } });
  // minutes for buses on the Causeway to reach the far bay: a live read of the bridge itself
  const bridge = bridgeMinutes(onBay, now);
  const routes: Record<string, number> = {};
  if (bridge.sg_jb != null) routes.cw_bus_sg_jb = bridge.sg_jb;
  if (bridge.jb_sg != null) routes.cw_bus_jb_sg = bridge.jb_sg;
  if (Object.keys(routes).length) await rpc(env, 'ingest_road', { p: { routes } });
}

async function pollMrt(env: Env, forecast: boolean) {
  if (!env.LTA_DATAMALL_KEY) return;
  const lines = Object.keys(MRT);
  const get = (path: string) => fetch(`${LTA}/${path}`, { headers: { AccountKey: env.LTA_DATAMALL_KEY!, accept: 'application/json' } })
    .then((r) => (r.ok ? r.json() : { value: [] })) as Promise<{ value: unknown[] }>;
  const live = (await Promise.all(lines.map((l) => get(`PCDRealTime?TrainLine=${l}`)))).flatMap((j, i) =>
    (j.value as { Station: string; CrowdLevel: string }[]).filter((v) => MRT[lines[i]].includes(v.Station))
      .map((v) => ({ station: v.Station, level: v.CrowdLevel })));
  const p: Record<string, unknown> = { mrt: live };
  if (forecast) {
    type F = { Date: string; Stations: { Station: string; Interval: { Start: string; CrowdLevel: string }[] }[] };
    const fc = (await Promise.all(lines.map((l) => get(`PCDForecast?TrainLine=${l}`)))).flatMap((j, i) =>
      (j.value as F[]).flatMap((d) => d.Stations.filter((s) => MRT[lines[i]].includes(s.Station))
        .map((s) => ({ date: d.Date, station: s.Station, levels: s.Interval.map((x) => [x.Start, x.CrowdLevel]) }))));
    p.mrt_forecast = fc;
  }
  await rpc(env, 'ingest_crowd', { p });
}

// data.gov.my GTFS Realtime (BAS.MY Johor, CC BY 4.0): median speed of buses within 2 km of JB CIQ. The feed no longer
// carries speeds, so it is read twice a minute apart and each bus's speed comes from how far it moved (gtfsrt.ts).
const JB_READ_GAP_MS = 60_000;
async function pollJbBuses(env: Env, m: number, wait = true) {
  const read = async () => {
    const res = await fetch('https://api.data.gov.my/gtfs-realtime/vehicle-position/mybas-johor/');
    if (!res.ok) throw new Error(`gtfs-r ${res.status}`);
    return { at: Date.now() / 1000, buses: readVehicles(await res.arrayBuffer()) };
  };
  const tried = async () => read().catch((e) => { console.error(String(e)); return null; });
  const a = await tried();
  if (wait) await new Promise((r) => setTimeout(r, JB_READ_GAP_MS)); // the dev /__publish run does not sit through the minute
  const b = wait ? await tried() : null;
  const jb = a && b && jbBusKmh(a.buses, b.buses, JB_CIQ, 2);
  await Promise.all([
    jb ? rpc(env, 'ingest_crowd', { p: { jb } }) : null,
    publishOnwardLive(env, m, [a, b]).catch((e) => console.error(String(e))),
  ]);
}

// ---------- after the checkpoint (v1.9.0, onward.ts) ----------
/** What the two reads of the JB bus feed tell, and the owner's notice (not read in the minutes that also read the roads, to
 *  stay well under the 50 requests of one run). Written even when the feed is down, so a notice still comes and goes. */
async function publishOnwardLive(env: Env, m: number, reads: ({ at: number; buses: Vehicle[] } | null)[]) {
  const [prev, notice] = await Promise.all([
    readData(env, 'onward-live.json').then(async (r) => {
      if (r.ok) return (await r.json()) as LiveDoc;
      if (r.status === 400 || r.status === 404) return null; // not written yet
      throw new Error(`onward-live ${r.status}`); // do not start the notes from nothing over one failed read
    }),
    m % 10 === 0 ? undefined : readData(env, 'trip-notice.json').then((r) => (r.ok ? r.json() : r.status === 400 || r.status === 404 ? null : undefined)).catch(() => undefined),
  ]);
  let doc = track(prev, [], Date.now() / 1000);
  for (const r of reads) if (r) doc = track(doc, r.buses, r.at);
  doc.notice = noticeNow(notice === undefined ? doc.notice : notice, Date.now());
  await publish(env, 'onward-live.json', JSON.stringify(doc), 30);
}

const TIMETABLES = 'https://github.com/actxapp/crosslah/releases/download/timetables/onward.json';
/** The minutes for the switch, the hourly file and the weather warnings: about every 10, in the runs with the fewest requests */
const ONWARD_AT = { sw: [1, 11, 21, 29, 39, 51], file: 1, warn: [9, 19, 29, 39, 47, 59] };
/** About every 10 minutes the switch (app_config "onward", missing = off); once an hour, or right after it is turned on, the
 *  timetable file the GitHub job made, with the routes whose live guess has been right often enough. */
async function pullTimetables(env: Env, hourly: boolean) {
  const key = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` };
  const sw = await fetch(`${env.SUPABASE_URL}/rest/v1/app_config?key=eq.onward&select=value`, { headers: key });
  if (!sw.ok) throw new Error(`switch ${sw.status}`); // not known: leave things as they are
  const on = ((await sw.json()) as { value: unknown }[])[0]?.value === 'on';
  const json = <T>(r: Response) => (r.ok ? (r.json() as Promise<T>) : null);
  const old = await readData(env, 'onward.json').then((r) => json<OnwardDoc>(r)).catch(() => null);
  if (on ? !hourly && old && !old.off : old?.off) return;
  const [got, live] = on ? await Promise.all([
    fetch(TIMETABLES, { signal: AbortSignal.timeout(20_000) }).then((r) => json<OnwardDoc>(r)).catch((e) => { console.error(String(e)); return null; }),
    readData(env, 'onward-live.json').then((r) => json<LiveDoc>(r)).catch(() => null),
  ]) : [null, null];
  const ways = (got?.v === 1 && Array.isArray(got.ways) ? got : old)?.ways ?? [];
  const doc = nextDoc(on, got, old, live ? liveOk(ways, live.m.left) : (old?.live_ok ?? []));
  if (doc) await publish(env, 'onward.json', JSON.stringify(doc), 600);
}

// ---------- advisories: official notices, free taxis at the checkpoints, slow traffic on the roads into them, rain ----------
// One writer (odd minutes) for advisories.json. LTA DataMall (flood alerts are PUB's, via DataMall) + NEA rainfall (data.gov.sg).
type Notice = { id: string; kind: 'lta' | 'mrt' | 'flood' | 'lights'; crossing: string | null; at: string; text: string };
/** One batch of road-speed pages: "crossing|ROAD NAME" -> [km of road, km at under 20 km/h]; `back`: the speed bands on the
 *  expressway behind the end of the maps (v2.2.0, lib/behind.ts) */
type QueueChunk = { at: string; roads: Record<string, [number, number]>; back?: ReturnType<typeof backString> };
type AdvDoc = {
  generated_at: string; source: string; notices: Notice[];
  taxis?: { at: string; causeway: number; second_link: number };
  queue?: Record<string, QueueChunk>;
  rain?: Rain;
  /** LTA incidents near the checkpoints over the last day (alerts.ts) */
  alerts?: Alert[];
  /** when LTA last answered TrafficIncidents; the app treats open alerts as unknown 30 min after it */
  alerts_at?: string;
  /** crawl share (0–1) on the SG half of each bridge, by `<crossing>_<direction>`, from LTA speed bands */
  bridges?: { at: string } & Record<string, number | string>;
  /** NEA 2-hour forecast (Woodlands, Tuas), NEA 24-hour periods (north, west), NEA air temperature (S104, S115)
   *  and MET Malaysia for Johor Bahru; `*_at` = when we fetched them */
  weather?: { sg_at?: string; sg?: SgForecast | null; sg24_at?: string; sg24?: SgPeriod[]; temp?: Temp; jb_at?: string; jb?: JbDay[] };
  /** MET Malaysia's land warnings for Johor, and when they were read (warnings.ts) */
  warn?: Warning[]; warn_at?: string;
  /** LTA train trouble on any line: line code -> stations; missing when LTA did not answer */
  mrt?: Record<string, string>;
};

/** Forecasts change slowly: NEA's 2-hour one every 30 min, its 24-hour one a few times a day, MET Malaysia's daily.
 *  Re-fetch only when ours is old. The temperature is a reading, fetched every run (one keyless-friendly request). */
async function weatherNow(env: Env, prev: AdvDoc['weather']): Promise<AdvDoc['weather']> {
  const age = (at?: string) => (at ? Date.now() - Date.parse(at) : Infinity);
  const out = { ...prev };
  const jobs: Promise<void>[] = [];
  if (age(prev?.sg_at) > 10 * 60_000) jobs.push(dgs(env, SG_2H_URL).then((r) => (r.ok ? r.json() : null)).then((j) => {
    const f = sgForecast(j as never);
    if (f) { out.sg = f; out.sg_at = new Date().toISOString(); }
  }).catch(() => undefined));
  // NEA's 24-hour forecast is issued a few times a day; the temperature is measured every minute (kept every run)
  if (age(prev?.sg24_at) > 60 * 60_000) jobs.push(dgs(env, SG_24H_URL).then((r) => (r.ok ? r.json() : null)).then((j) => {
    const p = sg24Periods(j as never);
    if (p.length) { out.sg24 = p; out.sg24_at = new Date().toISOString(); }
  }).catch(() => undefined));
  jobs.push(dgs(env, TEMP_URL).then((r) => (r.ok ? r.json() : null)).then((j) => { const t = tempNear(j as never); if (t) out.temp = t; }).catch(() => undefined));
  if (age(prev?.jb_at) > 60 * 60_000) jobs.push(fetch(MY_URL).then((r) => (r.ok ? r.json() : null)).then((j) => {
    const days = jbForecast(j as never, new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10));
    if (days.length) { out.jb = days; out.jb_at = new Date().toISOString(); }
  }).catch(() => undefined));
  await Promise.all(jobs);
  return out;
}

const ltaJson = async <T>(env: Env, path: string): Promise<T> => {
  const res = await fetch(`${LTA}/${path}`, { headers: { AccountKey: env.LTA_DATAMALL_KEY!, accept: 'application/json' } });
  if (!res.ok) throw new Error(`LTA ${path} ${res.status}`);
  return res.json() as Promise<T>;
};
const NEAR_CAUSEWAY = /woodlands|kranji|marsiling|admiralty|\bBKE\b|bukit timah expressway|causeway|\b(160|170X?|950)\b/i;
const NEAR_TUAS = /\btuas|\bAYE\b|ayer rajah|second link|ahmad ibrahim/i;
const MRT_TEXT = /\b(NSL|TEL|EWL)\b|north[- ]south|thomson|east[- ]west/i;
const crossingOf = (s: string) => (NEAR_CAUSEWAY.test(s) ? 'causeway' : NEAR_TUAS.test(s) ? 'second_link' : null);
const nearCheckpoint = (lat: number, lng: number, maxKm: number) =>
  CHECKPOINTS.find(([, la, ln]) => km(lat, lng, la, ln) <= maxKm)?.[0] ?? null;
/** SVY21 (Singapore grid, metres) -> WGS84, flat approximation: a few metres off near the checkpoints, fine for "within 3 km". */
const svy21 = (x: number, y: number): [number, number] => [1.366666 + (y - 38744.572) / 110574.3, 103.833333 + (x - 28001.642) / 111287.8];

async function fetchNotices(env: Env): Promise<{ notices: Notice[]; mrt?: Record<string, string> }> {
  type Seg = { Line: string; Direction?: string; Stations?: string; FreePublicBus?: string; FreeMRTShuttle?: string };
  type Train = { value?: { Status?: number; AffectedSegments?: Seg[]; Message?: { Content: string; CreatedDate: string }[] } };
  type Flood = { value?: Record<string, string>[] };
  type Light = { value?: { AlarmID: string; Type: string; StartDate: string; Message: string; XCoordinate?: number | string; YCoordinate?: number | string }[] };
  const [train, flood, lights] = await Promise.all([
    ltaJson<Train>(env, 'TrainServiceAlerts').catch(() => null),
    ltaJson<Flood>(env, 'PubFloodAlerts').catch(() => null),
    ltaJson<Light>(env, 'v2/FaultyTrafficLights').catch(() => null),
  ]);
  const now = Date.now(), out: Notice[] = [];
  // 1. MRT lines our riders use (NSL Kranji/Marsiling/Woodlands, TEL Woodlands North, EWL Tuas Link) + LTA's advisories
  const segs = (train?.value?.AffectedSegments ?? []).filter((s) => s.Line in MRT);
  for (const s of segs) {
    out.push({
      id: `mrt-${s.Line}-${s.Direction ?? ''}`, kind: 'mrt', crossing: s.Line === 'EWL' ? 'second_link' : 'causeway', at: new Date(now).toISOString(),
      text: [`${s.Line}${s.Direction && s.Direction !== 'Both' ? ` → ${s.Direction}` : ''}: ${s.Stations ?? ''}`,
        s.FreePublicBus ? `Free bus: ${s.FreePublicBus}` : '', s.FreeMRTShuttle ? `Free shuttle: ${s.FreeMRTShuttle}` : ''].filter(Boolean).join(' · '),
    });
  }
  for (const msg of train?.value?.Message ?? []) {
    const at = Date.parse(`${String(msg.CreatedDate ?? '').replace(' ', 'T')}+08:00`);
    if (!(now - at < 12 * 3600_000)) continue; // LTA leaves old notices up; keep the last 12 h
    const content = String(msg.Content ?? '');
    const c = crossingOf(content);
    if (!c && !(segs.length && MRT_TEXT.test(content))) continue;
    out.push({ id: `lta-${at}`, kind: 'lta', crossing: c, at: new Date(at).toISOString(), text: content.slice(0, 600) });
  }
  // 2. PUB flash floods within 5 km of a checkpoint (the circle is PUB's broadcast area, not the flood's extent)
  const items = flood?.value ?? [];
  const cancelled = items.filter((f) => f.msgType === 'Cancel').map((f) => String(f.references ?? '')).join(' ');
  for (const f of items) {
    if (f.msgType !== 'Alert' || (f.expires && Date.parse(f.expires) < now) || (f.alertId && cancelled.includes(f.alertId))) continue;
    const [la, ln] = String(f.circle ?? '').split(/[ ,]+/).map(Number);
    const c = Number.isFinite(la) && Number.isFinite(ln) ? nearCheckpoint(la, ln, 5) : crossingOf(`${f.description} ${f.areaDesc}`);
    if (!c) continue;
    out.push({ id: `flood-${f.alertId}`, kind: 'flood', crossing: c, at: f.dateTime ?? new Date(now).toISOString(), text: [f.headline, f.description, f.instruction].filter(Boolean).join(' ') });
  }
  // 3. faulty traffic lights within 3 km of a checkpoint
  for (const l of lights?.value ?? []) {
    const x = Number(l.XCoordinate), y = Number(l.YCoordinate);
    const c = x && y ? nearCheckpoint(...svy21(x, y), 3) : crossingOf(l.Message);
    if (!c) continue;
    const at = Date.parse(`${String(l.StartDate ?? '').slice(0, 19).replace(' ', 'T')}+08:00`);
    out.push({ id: `lights-${l.AlarmID}`, kind: 'lights', crossing: c, at: new Date(Number.isFinite(at) ? at : now).toISOString(), text: l.Message });
  }
  return { notices: out.slice(0, 12), mrt: train ? mrtTrouble(train) : undefined };
}

/** Count of taxis free for hire within 1 km of each SG checkpoint (positions are only counted, never kept). LTA's list from
 *  data.gov.sg, which gives it in one request; DataMall needs 8 or more, and one run may make only 50 (requests.test.ts). */
async function taxisNear(env: Env) {
  const res = await dgs(env, 'https://api.data.gov.sg/v1/transport/taxi-availability');
  if (!res.ok) throw new Error(`taxi-availability ${res.status}`);
  const f = ((await res.json()) as { features?: { properties?: { timestamp?: string }; geometry?: { coordinates?: [number, number][] } }[] }).features?.[0];
  const all = f?.geometry?.coordinates, at = Date.parse(f?.properties?.timestamp ?? '');
  if (!all?.length || !Number.isFinite(at)) throw new Error('taxi-availability: no list');
  const n: Record<string, number> = { causeway: 0, second_link: 0 };
  for (const [lng, lat] of all) { const c = nearCheckpoint(lat, lng, 1); if (c) n[c]++; }
  return { at: new Date(at).toISOString(), causeway: n.causeway, second_link: n.second_link };
}

// Road links leading into each SG checkpoint (≤ 2 km, approaching only), from LTA Traffic Speed Bands v4.
// The API cannot be filtered: it returns ~120k links in LinkID order, 500 per page. These are the pages that
// hold our links: [page, first wanted LinkID, last wanted LinkID]; if LTA adds links a page can shift, so a
// neighbouring page is fetched when the wanted IDs fall outside the page. Regenerate if many links go missing.
const QUEUE_LINKS: Record<string, number[]> = {
  causeway: [49112, 49114, 49115, 49118, 49123, 49348, 49358, 49360, 49362, 49363, 49364, 49386, 49393, 124791, 124792, 124793, 124794, 124796, 124797, 124798, 124800, 124801, 124802, 124805, 124806, 124807, 124810, 124811, 124812, 124815, 124817, 124818, 124820, 124822, 124824, 124828, 124829, 124831, 124837, 124838, 124839, 124843, 124864, 124867, 124872, 124879, 124880, 124881, 124889, 124892, 124894, 124895, 124896, 124898, 124899, 124900, 124903, 124904, 124905, 124906, 124915, 124918, 124919, 124920, 124923, 124926, 124927, 124928, 124929, 124944, 124945, 124948, 124951, 124959, 124986, 124992, 125008, 125012, 125015, 125017, 125018, 125027, 125037, 125042, 125043, 125064, 125070, 125077, 125172, 125428, 125592, 125593, 125612, 125665, 125734, 125767, 125769, 125771, 125772, 125775, 125776, 125790, 125794, 125840, 125915, 125959, 125961, 126020, 126045, 126092, 126119, 126293, 126450, 126463, 143383, 143388, 143389, 143390, 143406, 143415, 143423, 143425, 143456, 143487, 143514, 143562, 143589, 143596, 143597, 143630, 143636, 164268, 165779, 165780, 166590, 169200, 169202, 169322, 169454, 169455, 169456, 173059, 173067, 177375, 177376, 177405, 177579, 177582, 177802, 177803, 178915, 179538],
  second_link: [25034, 25065, 25066, 25112, 25117, 25143, 25150, 25152, 25163, 25168, 25169, 25311, 25355, 25389, 25485, 25543, 25555, 25648, 25695, 26806, 26812, 27467, 27632, 27647, 27724, 27767, 27883, 28029, 28253, 28274, 28375, 28434, 28630, 28843, 28849, 28857, 29021, 29274, 29276, 29289, 29300, 29621, 29624, 29625, 29633, 29635, 29646, 29647, 29649, 29665, 29695, 29950, 29963, 29967, 30027, 30057, 30062, 30103, 48469, 48684, 48702, 48711, 48764, 48796, 48799, 49041, 49043, 50480, 52346, 64158, 162856, 162857, 163824, 163826, 163828, 163849, 163864, 163878, 163886, 163896, 163914, 163916, 163940, 163941, 163942, 164074, 164077, 164081, 164083, 164085, 164089, 164096, 164099, 164100, 164105, 164115, 164116, 164134, 164137, 164140, 164141, 175294, 175914, 177717, 179522],
};
const QUEUE_PAGES: [number, number, number][] = [[33, 25034, 25420], [34, 25485, 25695], [36, 26761, 27883], [37, 27946, 28375], [38, 28434, 29021], [39, 29274, 30103], [65, 48376, 48524], [66, 48684, 49195], [67, 49210, 49393], [68, 50480, 50480], [70, 52346, 52346], [88, 64158, 64158], [164, 124791, 124959], [165, 124986, 125612], [166, 125665, 126463], [191, 143383, 143562], [192, 143589, 143636], [219, 162856, 162857], [220, 163824, 163942], [221, 164074, 164268], [223, 165779, 165780], [224, 166590, 166590], [228, 169200, 169456], [232, 173059, 173067], [235, 175294, 175914], [237, 177375, 177405], [238, 177579, 177803], [239, 178915, 178915], [240, 179522, 179538],
  [35, 26515, 26635]]; // last, so the others stay in their batches: the AYE behind the maps (lib/behind.ts); 30 pages, never over 4 in a batch

const QUEUE_CHUNKS = 8; // a full pass over QUEUE_PAGES every 8 odd minutes (~16 min), ≤ 4 pages per run
const WANTED = new Map<number, string>(Object.entries(QUEUE_LINKS).flatMap(([c, ids]) => ids.map((id) => [id, c] as [number, string])));

async function queueChunk(env: Env, k: number): Promise<QueueChunk> {
  type Link = { LinkID: string; RoadName: string; SpeedBand: number; StartLat: string; StartLon: string; EndLat: string; EndLon: string };
  const get = async (p: number) => (await ltaJson<{ value: Link[] }>(env, `v4/TrafficSpeedBands?$skip=${p * 500}`)).value ?? [];
  const roads: Record<string, [number, number]> = {};
  const seen = new Set<number>();
  const all: Link[] = [];
  for (const [p, lo, hi] of QUEUE_PAGES.filter((_, i) => i % QUEUE_CHUNKS === k)) {
    let links = await get(p);
    const first = Number(links[0]?.LinkID), last = Number(links[links.length - 1]?.LinkID);
    if (links.length && last < hi) links = links.concat(await get(p + 1)); // LTA added links before ours
    if (links.length && first > lo && p > 0) links = links.concat(await get(p - 1)); // or removed some
    all.push(...links);
    for (const l of links) {
      const id = Number(l.LinkID), c = WANTED.get(id);
      if (!c || seen.has(id)) continue;
      seen.add(id);
      const len = km(Number(l.StartLat), Number(l.StartLon), Number(l.EndLat), Number(l.EndLon));
      const r = (roads[`${c}|${l.RoadName}`] ??= [0, 0]);
      r[0] += len;
      if (Number(l.SpeedBand) <= 2) r[1] += len; // bands 1–2 = under 20 km/h
    }
  }
  for (const r of Object.values(roads)) { r[0] = Math.round(r[0] * 100) / 100; r[1] = Math.round(r[1] * 100) / 100; }
  return { at: new Date().toISOString(), roads, back: backString(all) };
}

/** Crawl share on the Singapore half of each bridge, per direction (bands.ts). Reads 4 pages; if LTA has shifted
 *  the links, the pages either side are read too. */
async function bridgeBands(env: Env): Promise<{ at: string } & Record<string, number | string>> {
  const get = async (p: number) => (await ltaJson<{ value: BandLink[] }>(env, `v4/TrafficSpeedBands?$skip=${p * 500}`)).value ?? [];
  let links = (await Promise.all(BRIDGE_PAGES.map(get))).flat();
  if (bridgeMissing(new Set(links.map((l) => Number(l.LinkID)))).length) {
    const more = [...new Set(BRIDGE_PAGES.flatMap((p) => [p - 1, p + 1]))].filter((p) => !BRIDGE_PAGES.includes(p));
    links = links.concat((await Promise.all(more.map(get))).flat());
  }
  return { at: new Date().toISOString(), ...bridgeCrawl(links), ...bridgeCrawlKm(links) };
}

async function publishAdvisories(env: Env, m: number) {
  if (!env.LTA_DATAMALL_KEY) return;
  const prev = await readData(env, 'advisories.json')
    .then((r) => (r.ok ? (r.json() as Promise<AdvDoc>) : null)).catch(() => null);
  const k = Math.floor(m / 2) % QUEUE_CHUNKS;
  const [{ notices, mrt }, taxis, chunk, rain, weather, alerts, bridges, warn] = await Promise.all([
    // one odd LTA record must not stop the whole advisories file: keep the last notices instead
    fetchNotices(env).catch((e) => { console.error(String(e)); return { notices: prev?.notices ?? [], mrt: undefined }; }),
    taxisNear(env).catch(() => prev?.taxis),
    // not in the minute of the hourly trial, which needs the requests itself; that batch's last reading is used till its next turn
    m === LOG_AT.trial ? null : queueChunk(env, k).catch((e) => { console.error(String(e)); return null; }),
    // NEA rainfall, keyless; one request per run. Keep the last reading if it fails (the app ignores stale ones).
    dgs(env, RAIN_URL).then((r) => (r.ok ? r.json() : null)).then((j) => rainNear(j as never) ?? prev?.rain).catch(() => prev?.rain),
    weatherNow(env, prev?.weather),
    // if LTA does not answer, keep yesterday's list as it was rather than closing every alert
    ltaAll<LtaIncident>(env, 'TrafficIncidents')
      .then((incs) => ({ list: mergeAlerts(prev?.alerts ?? [], nearIncidents(incs), Date.now()), at: new Date().toISOString() }))
      .catch((e) => { console.error(String(e)); return { list: prev?.alerts ?? [], at: prev?.alerts_at }; }),
    // the app ignores a reading over 10 minutes old, so a failed read keeps the last one
    bridgeBands(env).catch((e) => { console.error(String(e)); return prev?.bridges; }),
    // land warnings for Johor, about every 10 minutes; each has its own end time, so a failed read keeps the last ones
    ONWARD_AT.warn.includes(m) ? fetch(WARN_URL).then((r) => (r.ok ? r.json() : null)).then((j) => (Array.isArray(j) ? johorWarnings(j, Date.now()) : null)).catch(() => null) : null,
  ]);
  const queue: Record<string, QueueChunk> = {};
  for (const [key, c] of Object.entries(prev?.queue ?? {})) if (Date.now() - Date.parse(c.at) < 45 * 60_000) queue[key] = c;
  if (chunk) queue[k] = chunk;
  const doc: AdvDoc = {
    generated_at: new Date().toISOString(),
    source: 'LTA DataMall: Traffic Incidents, Train Service Alerts, Faulty Traffic Lights, Traffic Speed Bands (roads in and the bridges); PUB Flood Alerts via LTA DataMall; LTA Taxi Availability via data.gov.sg; NEA rainfall, air temperature, 2-hour and 24-hour forecasts via data.gov.sg; MET Malaysia forecast and warnings via data.gov.my',
    notices, taxis, queue, rain, weather, alerts: alerts.list, alerts_at: alerts.at, bridges, mrt,
    warn: warn ?? prev?.warn, warn_at: warn ? new Date().toISOString() : prev?.warn_at,
  };
  await publish(env, 'advisories.json', JSON.stringify(doc), 60);
}

/** Every 5 minutes: when LTA or a camera sees a checkpoint jammed, what the other sources saw (jamcheck.ts). Reads
 *  the files the app reads, so it logs exactly what visitors are shown. Watch-only; LTA and camera data only. */
async function logJamChecks(env: Env) {
  const get = (f: string) => readData(env, f)
    .then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const [snapshot, advisories, cameras] = await Promise.all([get('snapshot.json'), get('advisories.json'), get('cameras.json')]);
  const rows = jamChecks(snapshot as never, advisories as never, cameras as never, Date.now());
  if (rows.length) await rpc(env, 'log_jam_checks', { p: rows });
}

/** Hourly (v1.6.0): the minutes the app showed for each trip and mode this hour, on LTA-side data only, for "past
 *  weeks" on the hour chart (answers.ts). Reads the published files, as the app does. Never TomTom. */
async function logAnswers(env: Env) {
  const { docs, history } = await ltaDocs(env);
  const now = Date.now();
  const rows = answerRows(docs as never, history as never, now);
  if (rows.length) await rpc(env, 'log_answers', { p: rows });
}

/** Hourly (v1.7.0): the time shown, the usual and Plan's 3-hour forecast, for "The last 7 days", the usual per kind of day
 *  and checking the forecast (answers.ts forecastRows). Never TomTom. */
async function logForecasts(env: Env) {
  const { docs, history } = await ltaDocs(env);
  const rows = forecastRows(docs as never, history as never, Date.now());
  if (rows.length) await rpc(env, 'log_forecasts', { p: rows });
}

/** Hourly (v1.6.6): the trial. The car and motorbike times as they are, and beside them with the road readings' factors
 *  and with the measured queue, as it was, on every trip (v1.8.0) and the new way for long queues (v2.2.0), whatever the
 *  switches say (answers.ts trialRows). */
async function logTrial(env: Env) {
  const read = (fn: string, args?: unknown) => rpc(env, fn, args).then((r) => r.json()).catch((e) => { console.error(`${fn}:`, e instanceof Error ? e.name : 'error'); return null; });
  const [{ docs, history }, flow, queue, all, long] = await Promise.all([
    ltaDocs(env), read('road_flow'), read('road_queue', { p_all: false }), read('road_queue', { p_all: true }), read('road_queue_long')]);
  const trial = trialRows(docs as never, history as never, flow as never, queue as never, Date.now(), all as never, long as never);
  if (trial.length) await rpc(env, 'log_answer_trial', { p: trial });
}

/** The published files the app reads for its LTA-side times, and each headline trip's history. */
async function ltaDocs(env: Env) {
  const get = (f: string) => readData(env, f)
    .then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const [snapshot, advisories, cameras, network, stops, ...hist] = await Promise.all([
    get('snapshot.json'), get('advisories.json'), get('cameras.json'), get('network.json'), get('stops.json'),
    ...HEADLINES.map((j) => get(`history/${j}.json`)),
  ]);
  return { docs: { snapshot, advisories, cameras, network, stops }, history: Object.fromEntries(HEADLINES.map((j, i) => [j, hist[i] ?? null])) };
}

// ---------- cron dispatch ----------
async function runCron(env: Env, when: Date, force = false) {
  const m = when.getUTCMinutes();
  const snapshot = copy(env, 'build_snapshot', 'snapshot.json', 30);
  const lists = snapshot.then(listVersions, () => ({ live: null, next: null })); // a failed snapshot is logged below
  const jobs: Promise<unknown>[] = [snapshot, copy(env, 'build_community', 'community.json', 30)];
  jobs.push(lists.then((l) => (l.next || force ? publishLists(env, l.next) : undefined)));
  if (force || m % 3 === 0) jobs.push(copy(env, 'build_stops', 'stops.json', 30));
  jobs.push(publishCameras(env));
  if (force || m === 11) jobs.push(publishFx(env)); // hourly; BNM publishes the noon rate once a day
  if (force || m % 5 === 0) jobs.push(pollRoads(env));
  if (force || m % 2 === 0) jobs.push(lists.then((l) => pollBusLoad(env, l.next ?? l.live)), pollJbBuses(env, m, !force));
  if (force || m % 2 === 1) jobs.push(publishAdvisories(env, m)); // notices + taxis every 2 min, road speeds in 8 batches
  if (m % 5 === 2) jobs.push(logJamChecks(env).catch((e) => console.error(String(e)))); // watch-only (jamcheck.ts)
  if (m === LOG_AT.forecast) jobs.push(logForecasts(env).catch((e) => console.error(String(e)))); // what Plan shows and says is next
  if (m === LOG_AT.answers) jobs.push(logAnswers(env).catch((e) => console.error(String(e)))); // past weeks (answers.ts)
  if (force || m === GUIDES_AT) jobs.push(copy(env, 'build_guides', 'guides.json', 600)); // the guide pages' figures (guides.ts)
  if (force || ONWARD_AT.sw.includes(m)) jobs.push(pullTimetables(env, force || m === ONWARD_AT.file)); // the switch and the timetables (onward.ts)
  if (m === LOG_AT.trial) jobs.push(logTrial(env).catch((e) => console.error(String(e))));
  if (force || m % 10 === 3) jobs.push(pollMrt(env, force || (when.getUTCHours() === 16 && m === 23))); // forecast daily ~00:23 SGT
  if (force || m === 5) {
    jobs.push(publishHistories(env));
  }
  const results = await Promise.allSettled(jobs);
  for (const r of results) if (r.status === 'rejected') console.error(String(r.reason));
}

// ---------- reads: edge-cached proxy to the private bucket ----------
const TTL: [RegExp, number][] = [[/^(snapshot|stops|community)\.json$/, 60], [/^(cameras|advisories)\.json$/, 60], [/^fx\.json$/, 3600], [/^history\/[a-z0-9_]+\.json$/, 600], [/^(network|routes)\.json$/, 3600],
  [/^onward\.json$/, 600], [/^onward-live\.json$/, 60]];

const LISTS = /^(network|routes)\.json$/;

async function serveData(req: Request, url: URL, env: Env, ctx: ExecutionContext): Promise<Response> {
  const key = url.pathname.slice('/data/'.length);
  const ttl = TTL.find(([re]) => re.test(key))?.[1];
  if (!ttl || key.includes('..')) return new Response('not found', { status: 404 });
  const cacheKey = new Request(`${url.origin}/data/v2/${key}`); // ignore query strings; v2: no open CORS header (v1.6.2)
  const cache = caches.default;
  const hit = await cache.match(cacheKey);
  const list = LISTS.test(key); // the page names the version it wants, so an edit does not wait for the TTL (lists.ts)
  if (hit && !(list && reread(hit.headers, url.searchParams.get('v'), Date.now()))) return hit;
  let origin: Response | null = null;
  let body: string | ReadableStream | null = null;
  try {
    origin = await readData(env, key);
    if (origin.ok) body = key === 'onward-live.json' ? shown(await origin.text()) : list ? await origin.text() : origin.body;
  } catch (e) {
    if (!hit) throw e;
    origin = null;
  }
  // a list that cannot be read again now: the copy we have, for another minute
  if (!origin?.ok && hit) body = await hit.text();
  else if (!origin?.ok) return new Response('not found', { status: !origin || origin.status === 400 ? 404 : origin.status });
  const headers = new Headers({ 'content-type': 'application/json', 'cache-control': `public, max-age=${ttl}` });
  if (list) {
    headers.set('x-list-version', docVersion(body as string) ?? '');
    headers.set('x-read-at', String(Date.now()));
  }
  const res = new Response(body, { headers });
  ctx.waitUntil(cache.put(cacheKey, res.clone()));
  return res;
}

/** /data/live.json: the four per-minute files in one response, itself edge-cached for 30 s. */
async function serveLive(req: Request, url: URL, env: Env, ctx: ExecutionContext): Promise<Response> {
  const cacheKey = new Request(`${url.origin}/data/v2/live.json`);
  const hit = await caches.default.match(cacheKey);
  if (hit) return hit;
  const bodies = await Promise.all(LIVE_PARTS.map(async (k) => {
    try {
      const r = await serveData(req, new URL(`/data/${k}.json`, url.origin), env, ctx);
      return r.ok ? await r.text() : null;
    } catch { return null; }
  }));
  const res = new Response(liveBundle(bodies), {
    headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=30' },
  });
  ctx.waitUntil(caches.default.put(cacheKey, res.clone()));
  return res;
}

// ---------- sessions ----------
const b64url = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function sha256hex(s: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Checks a Turnstile token (turnstile.ts); a Response to send back when it fails, else null. */
const turnstileCheck = (req: Request, env: Env, action: Action, token: unknown) =>
  checkTurnstile(token, { secret: env.TURNSTILE_SECRET, host: new URL(req.url).hostname, action, now: Date.now(), fetch: (url, init) => fetch(url, init) });

/** Checks the Turnstile token in the JSON body; a Response to send back when it fails, else null. */
async function turnstileFails(req: Request, env: Env, action: Action): Promise<Response | null> {
  let turnstile: unknown = '';
  try {
    turnstile = ((await req.json()) as { turnstile?: unknown }).turnstile;
  } catch { /* empty */ }
  return turnstileCheck(req, env, action, turnstile);
}

// ---------- usage counts and feedback (usage.ts checks every value) ----------
const ip = (req: Request) => netKey(req.headers.get('cf-connecting-ip') ?? 'local');
const allowed = async (lim: Env['HELLO_LIMIT'], req: Request) => (lim ? (await lim.limit({ key: ip(req) })).success : true);

/** POST /hello: adds 1 to today's totals. No ID and no IP are stored; the IP only feeds the rate limit. */
const hello = (req: Request, env: Env) =>
  handleHello(req, { sameOrigin, limit: (r) => allowed(env.HELLO_LIMIT, r), count: async (items) => { await rpc(env, 'count_usage', { p_items: items }); } });

/** POST /feedback: see handleFeedback (usage.ts). */
const feedback = (req: Request, env: Env) =>
  handleFeedback(req, {
    sameOrigin,
    limit: (r) => allowed(env.FEEDBACK_LIMIT, r),
    verify: (token) => turnstileCheck(req, env, 'feedback', token),
    submit: async (row) => { await rpc(env, 'submit_feedback', row); },
  });

/** POST /session {turnstile}: our own pages only, 10 a minute per IP, then the bot check. One session can send one anonymous ID. */
async function createSession(req: Request, env: Env): Promise<Response> {
  if (!sameOrigin(req)) return Response.json({ error: 'forbidden' }, { status: 403 });
  if (!(await allowed(env.SESSION_LIMIT, req))) return Response.json({ error: 'too_many' }, { status: 429 });
  const fail = await turnstileFails(req, env, 'share');
  if (fail) return fail;

  const token = b64url(crypto.getRandomValues(new Uint8Array(32)).buffer);
  const res = await rpc(env, 'create_session', { p_token_hash: await sha256hex(token), p_ttl_hours: Number(env.SESSION_TTL_HOURS) || 24 });
  const expires_at = (await res.json()) as string;
  return Response.json({ token, expires_at }, { headers: { 'cache-control': 'no-store' } });
}

// ---------- TomTom live traffic: one call per visitor request, passed through, never stored or shared ----------
function tomtom(req: Request, env: Env): Promise<Response> {
  return handleTomTom(req, {
    key: env.TOM_TOM_KEY,
    cap: env.TOMTOM_DAILY_CAP,
    // no binding in a bare local run: allow (the daily cap still applies)
    limit: async (ip) => (env.TOMTOM_LIMIT ? (await env.TOMTOM_LIMIT.limit({ key: netKey(ip) })).success : true),
    take: async (cap) => (await (await rpc(env, 'tomtom_take', { p_cap: cap })).json()) === true,
    // no-store: TomTom results must never be stored or shared (TomTom terms 11.4)
    fetch: (url) => fetch(url, { cache: 'no-store' }),
    pass: (p) => verifyPass(env.TURNSTILE_SECRET, p),
  });
}

/** POST /traffic/pass {turnstile}: a 10-minute pass for /traffic/tomtom, signed with the Turnstile secret. */
async function trafficPass(req: Request, env: Env): Promise<Response> {
  if (!env.TOM_TOM_KEY || !sameOrigin(req)) return new Response(null, { status: 404 });
  const fail = await turnstileFails(req, env, 'traffic');
  if (fail) return fail;
  const pass = await signPass(env.TURNSTILE_SECRET);
  return Response.json({ pass, expires_at: Number(pass.split('.')[0]) }, { headers: { 'cache-control': 'private, no-store' } });
}

/** Live check for the admin dashboard (v1.6.5), reached only through crosslah-admin's Worker-to-Worker binding (no
 *  public route): crosslah's car time and TomTom's live time for the four headline trips, on demand. The TomTom result
 *  goes straight back and is never stored or cached (TomTom terms 11.4); each call counts against the daily cap. */
export class AdminTraffic extends WorkerEntrypoint<Env> {
  async compare() {
    const env = this.env;
    return compareTrips({
      docs: () => ltaDocs(env) as never,
      hasKey: !!env.TOM_TOM_KEY,
      take: async () => (await (await rpc(env, 'tomtom_take', { p_cap: dailyCap(env.TOMTOM_DAILY_CAP) })).json()) === true,
      route: async (trip) => {
        const u = tripUrl(trip, env.TOM_TOM_KEY ?? '');
        if (!u) return null;
        const res = await fetch(u, { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
        return res.ok ? res.json() : null;
      },
      now: Date.now(),
    });
  }
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    // the routes that count, store or spend something: no script tools by name (guard.ts); the bot check does the real work
    if (/^\/(session|hello|feedback|traffic\/(pass|tomtom))$/.test(url.pathname) && scripted(req.headers.get('user-agent') ?? '')) {
      return new Response(null, { status: 403, headers: { 'cache-control': 'no-store' } });
    }
    if (url.pathname === '/session' && req.method === 'POST') {
      try {
        return await createSession(req, env);
      } catch (e) {
        console.error(String(e));
        return Response.json({ error: 'session_unavailable' }, { status: 503 });
      }
    }
    if (url.pathname === '/__publish' && env.DEV_TOOLS === 'true' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1')) {
      await runCron(env, new Date(), true); // dev helper: publish everything now
      return new Response('published\n');
    }
    if (url.pathname === '/__vision' && env.DEV_TOOLS === 'true' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1')) {
      // dev helper: vehicle counts for the current camera frames, without storing anything
      const got = await fetchCameras(env);
      return Response.json(await Promise.all(got.frames.map((f) => countFrame(env, f)
        .then((r) => r && { cam: r.cam, at: r.at, total: r.total, ...dirCounts(r.cam, r.pts), ...(url.searchParams.has('pts') ? { pts: r.pts } : {}) })
        .catch((e) => ({ cam: f.id, error: String(e) })))));
    }
    if (url.pathname === '/traffic/__inspect' && env.DEV_TOOLS === 'true' && env.TOM_TOM_KEY && (url.hostname === 'localhost' || url.hostname === '127.0.0.1')) {
      // dev helper: one live TomTom route for a trip, with its slow stretches, street names and the split the board gets;
      // shown here only, never stored. Each call counts against the daily cap.
      const trip = url.searchParams.get('trip') ?? '';
      // optional from=lat,lng: try another start point for this trip
      const from = url.searchParams.get('from');
      const u0 = tripUrl(trip, env.TOM_TOM_KEY);
      if (from && !/^\d+\.\d+,\d+\.\d+$/.test(from)) return new Response('from=lat,lng\n', { status: 400 });
      const u = u0 && from ? u0.replace(/calculateRoute\/[\d.]+,[\d.]+:/, `calculateRoute/${from}:`) : u0;
      if (!u) return new Response('trip?\n', { status: 400 });
      if (!(await (await rpc(env, 'tomtom_take', { p_cap: dailyCap(env.TOMTOM_DAILY_CAP) })).json())) return new Response('cap\n', { status: 429 });
      const res = await fetch(`${u}&instructionsType=text`, { cache: 'no-store' });
      if (!res.ok) return new Response(`tomtom ${res.status}\n`, { status: 502, headers: { 'cache-control': 'no-store' } });
      const j = (await res.json()) as {
        routes?: { summary?: unknown; legs?: { points?: { latitude: number; longitude: number }[] }[]; guidance?: { instructions?: { pointIndex?: number; street?: string }[] }; sections?: { sectionType?: string }[] }[];
      };
      const r = j?.routes?.[0];
      return Response.json({
        split: parseSummary(j, trip), summary: r?.summary,
        streets: (r?.guidance?.instructions ?? []).map((x) => [x.pointIndex, x.street ?? '']),
        points: (r?.legs ?? []).flatMap((l) => l.points ?? []).map((p, i) => [i, p.latitude, p.longitude]).filter((_, i, all) => i % 10 === 0 || i === all.length - 1),
        sections: (r?.sections ?? []).filter((x) => x.sectionType === 'TRAFFIC'),
      }, { headers: { 'cache-control': 'no-store' } });
    }
    if (url.pathname.startsWith('/data/') && req.method === 'GET') {
      // crosslah!'s own pages only, no obvious scripts, 300 a minute per IP (guard.ts)
      const no = await dataGuard(req, url.origin, () => allowed(env.DATA_LIMIT, req));
      if (no) return no;
      return url.pathname === '/data/live.json' ? serveLive(req, url, env, ctx) : serveData(req, url, env, ctx);
    }
    if (url.pathname === '/traffic/tomtom' && req.method === 'GET') return tomtom(req, env);
    if (url.pathname === '/hello' && req.method === 'POST') {
      try { return await hello(req, env); } catch (e) { console.error(String(e)); return new Response(null, { status: 204 }); }
    }
    if (url.pathname === '/feedback' && req.method === 'POST') {
      try { return await feedback(req, env); } catch (e) { console.error(String(e)); return Response.json({ error: 'unavailable' }, { status: 503 }); }
    }
    if (url.pathname === '/traffic/pass' && req.method === 'POST') {
      try { return await trafficPass(req, env); } catch { return new Response(null, { status: 503 }); }
    }
    const guide = await serveGuide(req, url, ctx, (signal) => readData(env, 'guides.json', signal));
    if (guide) return guide;
    // whatever else is sent here first (see run_worker_first) is not a page, like a GET on /hello: the asset handler errors on it
    if (/^\/((traffic|data)\/|(session|hello|feedback|__publish|__vision|__scheduled)$)/.test(url.pathname)) return new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } });
    return env.ASSETS.fetch(req);
  },
  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(runCron(env, new Date(controller.scheduledTime)));
  },
} satisfies ExportedHandler<Env>;
