// Twice a day (.github/workflows/timetables.yml): the official timetables -> one small onward.json on the GitHub release "timetables".
// The Worker copies it into the private bucket every hour. A file that fails a check never replaces the last good one.
// Sources: BAS.MY Johor Bahru and KTMB from data.gov.my (CC BY 4.0, no key); the MRT timetable and bus routes from LTA DataMall,
// only when LTA_DATAMALL_KEY is set.
// Run: node tools/timetables.mjs --prev old.json --out onward.json [--accept jb,ktm]   (exit 2: a check failed, the file is still written)
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { busWays, checkWays, feedDates, mrtTable, sgBuses, trainWays, unzip } from './timetables-lib.mjs';

const GOV = 'https://api.data.gov.my', LTA = 'https://datamall2.mytransport.sg/ltaodataservice';
const ENTRIES = ['NS7', 'NS8', 'NS9', 'NS13', 'NS21', 'EW12', 'NS1']; // where a bus from JB sets you down next to the MRT
const MALAYSIA = {
  jb: { url: `${GOV}/gtfs-static/mybas-johor`, build: (files, places) => busWays(files, places) },
  ktm: { url: `${GOV}/gtfs-static/ktmb`, build: trainWays },
};
const MAX = 40e6, WEEK = 7 * 86400e3;
const lib = readFileSync(new URL('./timetables-lib.mjs', import.meta.url), 'utf8');

export async function refresh({ prev, fetch, now, places, key, accept = [] }) {
  const at = now.toISOString(), today = new Date(+now + 8 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '');
  const made = createHash('sha256').update(JSON.stringify(places) + lib).digest('hex').slice(0, 12), same = prev?.made === made;
  const failed = [], feeds = { ...prev?.feeds }, parts = { mrt: prev?.mrt, sgbus: prev?.sgbus, bay: prev?.bay };
  const wanted = (w) => !places.drop?.some((d) => d === w.svc || d === w.id)
    && places.places.some((p) => p.id === w.place && (w.feed === 'ktm' ? p.ktm : p.at?.[w.svc]));
  /** no answer, or a broken one: try again next time, no alarm. Anything else that goes wrong is the file, or our code. */
  const net = (p) => p.catch(() => { throw Object.assign(new Error('could not be reached'), { net: true }); });
  const get = async (url, headers = {}) => {
    if (!url) throw new Error('no link to the file');
    const r = await net(fetch(url, { headers: { 'user-agent': 'timetables/1', ...headers }, signal: AbortSignal.timeout(60e3) }));
    if (!r.ok && r.status !== 304) throw Object.assign(new Error(`could not be read (${r.status})`), { net: true });
    return r;
  };
  const body = async (r) => {
    if (Number(r.headers.get('content-length')) > MAX) throw new Error('the file is over 40 MB');
    return Buffer.from(await net(r.arrayBuffer()));
  };
  /** run one source; on trouble its last good part stays, with the reason */
  const source = async (id, work) => {
    try { await work(); } catch (e) {
      if (!e.net) failed.push(id);
      feeds[id] = { ...feeds[id], problem: e.message };
    }
  };
  const good = (id, dates, etag) => { feeds[id] = { ...dates, changed: at, checked: at, etag }; };
  const unchanged = (id) => { const { problem: _, ...f } = feeds[id]; feeds[id] = { ...f, checked: at }; };

  const ways = Object.fromEntries(Object.keys(MALAYSIA).map((id) => [id, (prev?.ways ?? []).filter((w) => w.feed === id && wanted(w))]));
  for (const [id, src] of Object.entries(MALAYSIA)) await source(id, async () => {
    const r = await get(src.url, same && feeds[id]?.etag ? { 'if-none-match': feeds[id].etag } : {});
    if (r.status === 304) return unchanged(id);
    const files = unzip(await body(r)), dates = feedDates(files), next = src.build(files, places, today).filter(wanted);
    const why = checkWays(next, accept.includes(id) ? null : ways[id], dates, today);
    if (why) throw new Error(why);
    ways[id] = next;
    good(id, dates, r.headers.get('etag'));
  });

  if (key) {
    const lta = async (path) => (await get(`${LTA}/${path}`, { AccountKey: key, accept: 'application/json' })).json();
    const due = (id) => !same || !feeds[id]?.changed || now - Date.parse(feeds[id].changed) >= WEEK;
    await source('mrt', async () => {
      const a = (await lta('GTFSScheduleTrain')), f = a.value?.[0] ?? a, stamp = String(f.timestamp ?? '');
      if (stamp === feeds.mrt?.etag && !due('mrt')) return unchanged('mrt');
      const files = unzip(await body(await get(f.link ?? f.Link))), dates = feedDates(files), next = mrtTable(files, ENTRIES, today);
      if (dates.from > today || dates.until < today) throw new Error(`the file (${dates.from} to ${dates.until}) does not cover today`);
      const reach = (m) => Math.min(...Object.values(m.from).map((x) => x.filter((y) => y && y[1] >= 0 && y[3] >= 0).length));
      if (reach(next) < (parts.mrt && !accept.includes('mrt') ? reach(parts.mrt) * 0.9 : 100)) throw new Error('too few stations can be reached');
      parts.mrt = next;
      good('mrt', dates, stamp);
    });
    await source('sgbus', async () => {
      if (!due('sgbus')) return unchanged('sgbus');
      const rows = [];
      for (let skip = 0; ; skip += 500) { const { value } = await lta(`BusRoutes?$skip=${skip}`); rows.push(...value); if (value.length < 500) break; }
      const next = sgBuses(rows), gone = Object.keys(parts.sgbus ?? {}).filter((s) => !next.sgbus[s]);
      if (!Object.keys(next.sgbus).length || (gone.length && !accept.includes('sgbus'))) throw new Error(`no longer listed at Woodlands: ${gone.join(', ') || 'every bus'}`);
      Object.assign(parts, next);
      good('sgbus', { from: today, until: null }, null);
    });
  }

  let alerts = false;
  try { alerts = (await get(`${GOV}/gtfs-realtime/service-alerts/ktmb`)).ok; } catch { /* not there yet */ }
  const doc = { v: 1, built: at, made, feeds, alerts_feed: alerts, ways: Object.values(ways).flat(), ...(parts.mrt && { mrt: parts.mrt }), ...(parts.sgbus && { sgbus: parts.sgbus, bay: parts.bay }) };
  return { doc, failed };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : undefined; };
  const old = arg('prev'), places = JSON.parse(readFileSync(new URL('../data/onward/places.json', import.meta.url), 'utf8'));
  const prev = old && existsSync(old) ? JSON.parse(readFileSync(old, 'utf8')) : null;
  const { doc, failed } = await refresh({ prev, fetch, now: new Date(), places, key: process.env.LTA_DATAMALL_KEY, accept: (arg('accept') ?? '').split(',').filter(Boolean) });
  writeFileSync(arg('out'), JSON.stringify(doc));
  for (const [id, f] of Object.entries(doc.feeds)) console.log(`${id}: ${f.from ?? '-'} to ${f.until ?? '-'}, changed ${f.changed ?? 'never'}, checked ${f.checked ?? 'never'}${f.problem ? `, PROBLEM: ${f.problem}` : ''}`);
  console.log(`${doc.ways.length} ways, MRT ${doc.mrt ? 'yes' : 'no'}, KTMB alerts feed ${doc.alerts_feed ? 'IS THERE NOW' : 'not there yet'}`);
  if (failed.length) process.exitCode = 2;
}
