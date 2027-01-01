// Reads the official timetable files (GTFS zips from data.gov.my and LTA, and LTA's bus route list) and keeps only the
// bits the app needs: the buses and trains between our hubs and our places, and the MRT from where the bus drops you.
// Pure functions; tools/timetables.mjs does the fetching. Times are minutes of the service day (24:15 stays 1455).
import { inflateRawSync } from 'node:zlib';

/** zip file -> name -> text */
export function unzip(buf) {
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('not a zip');
  const out = new Map();
  for (let i = 0, p = buf.readUInt32LE(e + 16), n = buf.readUInt16LE(e + 10); i < n; i++) {
    const how = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nameLen = buf.readUInt16LE(p + 28), at = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    const from = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28);
    const data = buf.subarray(from, from + size);
    if (how !== 0 && how !== 8) throw new Error(`zip method ${how} in ${name}`);
    out.set(name, (how ? inflateRawSync(data) : data).toString('utf8'));
    p += 46 + nameLen + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  return out;
}

const cells = (line) => {
  if (!line.includes('"')) return line.split(',');
  const out = []; let cur = '', quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) { if (c !== '"') cur += c; else if (line[i + 1] === '"') { cur += '"'; i++; } else quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === ',') { out.push(cur); cur = ''; }
    else cur += c;
  }
  return [...out, cur];
};
/** csv text -> one object per row */
export function csv(text) {
  const lines = (text ?? '').replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  const head = cells(lines.shift() ?? '').map((h) => h.trim());
  return lines.map((l) => { const c = cells(l); return Object.fromEntries(head.map((h, i) => [h, (c[i] ?? '').trim()])); });
}
const read = (files, name) => csv(files.get(`${name}.txt`));
const secs = (hms) => { const [h, m, s = 0] = hms.split(':').map(Number); return h * 3600 + m * 60 + s; };
const leaveMin = (hms) => Math.floor(secs(hms) / 60), arriveMin = (hms) => Math.ceil(secs(hms) / 60);
const metres = ([a, b], [c, d]) => Math.hypot((a - c) * 110574, (b - d) * 111320 * Math.cos(a * Math.PI / 180));
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

/** first start and last end over all the file's calendars */
export function feedDates(files) {
  const c = read(files, 'calendar');
  if (!c.length) throw new Error('no calendar');
  return { from: c.map((r) => r.start_date).sort()[0], until: c.map((r) => r.end_date).sort().at(-1) };
}

/** trip id -> its calls in order, for the trips asked for */
function callsOf(files, trips) {
  const out = new Map(trips.map((t) => [t.trip_id, []]));
  for (const r of read(files, 'stop_times')) out.get(r.trip_id)?.push(r);
  for (const c of out.values()) c.sort((a, b) => a.stop_sequence - b.stop_sequence);
  return out;
}

/** the runs of one way in one direction, one entry per calendar: [service id, leave, arrive][] -> Run[] */
function runs(files, list) {
  const cal = new Map(read(files, 'calendar').map((r) => [r.service_id, r])), dates = read(files, 'calendar_dates'), by = new Map();
  for (const [service, leave, arrive] of list) {
    if (!by.has(service)) by.set(service, new Map());
    const t = by.get(service);
    t.set(leave, Math.min(arrive, t.get(leave) ?? Infinity));
  }
  return [...by].filter(([id]) => cal.has(id)).map(([id, t]) => {
    const c = cal.get(id), on = (type) => dates.filter((d) => d.service_id === id && d.exception_type === type).map((d) => d.date).sort();
    const skip = on('2'), add = on('1');
    return { from: c.start_date, until: c.end_date, days: DAYS.reduce((n, d, i) => n | (c[d] === '1' ? 1 << i : 0), 0),
      ...(skip.length && { skip }), ...(add.length && { add }), t: [...t].sort((a, b) => a[0] - b[0]) };
  }).sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
}

/** Buses between a hub and a place. The stop used is the nearest one of that trip within 400 m of the place, so either side of the road works. */
export function busWays(files, places) {
  const svcOf = new Map(read(files, 'routes').map((r) => [r.route_id, r.route_short_name]));
  const wanted = new Set(places.places.flatMap((p) => Object.keys(p.at ?? {})));
  const trips = read(files, 'trips').filter((t) => wanted.has(svcOf.get(t.route_id)));
  const calls = callsOf(files, trips), stop = new Map(read(files, 'stops').map((s) => [s.stop_id, [+s.stop_lat, +s.stop_lon]]));
  const out = [];
  for (const [hub, h] of Object.entries(places.hubs)) for (const p of places.places) for (const [svc, at] of Object.entries(p.at ?? {})) {
    if (metres(h.at, at) < 400) continue;
    const go = [], back = [];
    for (const t of trips) {
      if (svcOf.get(t.route_id) !== svc) continue;
      const c = calls.get(t.trip_id), atHub = c.map((x) => metres(stop.get(x.stop_id), h.at) <= 150);
      let best = -1, bestM = 400;
      c.forEach((x, i) => { const m = metres(stop.get(x.stop_id), at); if (m <= bestM) { best = i; bestM = m; } });
      if (best < 0) continue;
      let from = atHub.lastIndexOf(true, best); // the last time at the hub before the place; its first stop there
      while (from > 0 && atHub[from - 1]) from--;
      const to = atHub.indexOf(true, best);
      if (from >= 0) go.push([t.service_id, leaveMin(c[from].departure_time), arriveMin(c[best].arrival_time)]);
      if (to >= 0) back.push([t.service_id, leaveMin(c[best].departure_time), arriveMin(c[to].arrival_time)]);
    }
    if (go.length || back.length) out.push({ id: `${svc}-${p.id}${hub === 'jbs' ? '' : `@${hub}`}`, feed: 'jb', svc, hub, place: p.id, out: runs(files, go), back: runs(files, back) });
  }
  return out;
}

const TRAINS = ['SS', 'ETS']; // the cheap shuttle and the ticketed express
/** Trains between JB Sentral and a place. Calendars that ended before today are left out. */
export function trainWays(files, places, today) {
  const live = new Set(read(files, 'calendar').filter((c) => c.end_date >= today).map((c) => c.service_id));
  const trips = read(files, 'trips').filter((t) => TRAINS.includes(t.route_id) && live.has(t.service_id)), calls = callsOf(files, trips);
  const hub = places.hubs.jbs.ktm, out = [];
  for (const p of places.places) if (p.ktm) for (const svc of TRAINS) {
    const go = [], back = [];
    for (const t of trips) {
      if (t.route_id !== svc) continue;
      const c = calls.get(t.trip_id), h = c.findIndex((x) => x.stop_id === hub), q = c.findIndex((x) => x.stop_id === p.ktm);
      if (h < 0 || q < 0) continue;
      const [a, b] = h < q ? [c[h], c[q]] : [c[q], c[h]];
      (h < q ? go : back).push([t.service_id, leaveMin(a.departure_time), arriveMin(b.arrival_time)]);
    }
    if (go.length || back.length) out.push({ id: `${svc}-${p.id}`, feed: 'ktm', svc, hub: 'jbs', place: p.id, out: runs(files, go), back: runs(files, back) });
  }
  return out;
}

const ymd = (d) => d.toISOString().slice(0, 10).replace(/-/g, '');
const dayAt = (today, n) => new Date(Date.UTC(+today.slice(0, 4), +today.slice(4, 6) - 1, +today.slice(6) + n));
/** trips of a way on its busiest day between two days counted from today */
function busiest(way, today, from, to) {
  let most = 0;
  for (let n = from; n <= to; n++) {
    const d = dayAt(today, n), id = ymd(d);
    const on = (r) => !r.skip?.includes(id) && (r.add?.includes(id) || (r.from <= id && id <= r.until && r.days >> d.getUTCDay() & 1));
    most = Math.max(most, [...way.out, ...way.back].reduce((s, r) => s + (on(r) ? r.t.length : 0), 0));
  }
  return most;
}
/** why a new set of ways must not replace the one before it, or null when it is fine */
export function checkWays(next, prev, dates, today) {
  if (dates.from > today || dates.until < today) return `the file (${dates.from} to ${dates.until}) does not cover today`;
  if (!next.length || next.every((w) => !busiest(w, today, 0, 6))) return 'no trips to any of our places';
  for (const w of prev ?? []) {
    const was = busiest(w, today, -7, 6), now = next.find((x) => x.id === w.id), is = now ? busiest(now, today, 0, 6) : 0;
    if (is < was * 0.6) return `${w.id} went from ${was} to ${is} trips a day`;
  }
  return null;
}

const DAY_TYPE = ['WD', 'WE', 'PH']; // workday, Saturday, Sunday and holidays
const CHANGE = 240, SAME_LINE = 60; // seconds to change trains
/**
 * From each entry station to every other: [usual minutes with the wait, last start on a workday, Saturday, Sunday or holiday, lines],
 * -1 when there is no train that day, null when there is none at all. The day type comes from the service's name, as LTA's own
 * calendar marks the holiday of 1 Jan 2027 as every Friday; New Year's Eve extras are left out.
 */
export function mrtTable(files, entries, today) {
  const ended = new Set(today ? read(files, 'calendar').filter((c) => c.end_date < today || c.start_date > today).map((c) => c.service_id) : []);
  const codes = new Map(), nameOf = new Map(); // one station per name, as LTA lists the two Choa Chu Kangs apart
  for (const s of read(files, 'stops')) {
    if (s.location_type === '2') continue;
    if (!codes.has(s.stop_name)) codes.set(s.stop_name, new Set());
    codes.get(s.stop_name).add(s.stop_code); nameOf.set(s.stop_id, s.stop_name);
  }
  const sorted = (c) => [...c].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  const names = [...codes.keys()].sort((a, b) => sorted(codes.get(a))[0].localeCompare(sorted(codes.get(b))[0], 'en', { numeric: true }));
  const index = new Map(names.map((n, i) => [n, i])), stations = names.map((n) => [sorted(codes.get(n)).join('/'), n]);
  const lineOf = new Map(read(files, 'routes').map((r) => [r.route_id, r.route_short_name]));
  const lines = [...new Set(lineOf.values())], trip = new Map();
  for (const t of read(files, 'trips')) {
    const m = /^SERVICE_(WD|WE|PH)(?!.*_NYE$)/.exec(t.service_id);
    if (m && !ended.has(t.service_id)) trip.set(t.trip_id, { day: DAY_TYPE.indexOf(m[1]), line: lines.indexOf(lineOf.get(t.route_id)), n: trip.size });
  }
  // every hop between two stations next to each other, by the time it leaves
  const hops = [[], [], []], last = new Map();
  for (const r of read(files, 'stop_times').filter((x) => trip.has(x.trip_id)).sort((a, b) => a.trip_id.localeCompare(b.trip_id) || a.stop_sequence - b.stop_sequence)) {
    const t = trip.get(r.trip_id), here = index.get(nameOf.get(r.stop_id)), p = last.get(r.trip_id);
    if (p) hops[t.day].push([p.leave, secs(r.arrival_time), p.at, here, t.line, t.n]);
    last.set(r.trip_id, { at: here, leave: secs(r.departure_time) });
  }
  hops.forEach((h) => h.sort((a, b) => a[0] - b[0] || a[1] - b[1]));
  const N = names.length, L = lines.length;
  /** earliest arrival everywhere for a start at `t0`, and the lines used */
  const scan = (day, entry, t0) => {
    const ready = new Float64Array(N * L).fill(Infinity), arr = new Float64Array(N).fill(Infinity), via = new Array(N), on = new Map(), rows = hops[day];
    for (let l = 0; l < L; l++) ready[entry * L + l] = t0;
    arr[entry] = t0; via[entry] = '';
    const reach = new Array(N * L).fill('');
    let lo = 0, hi = rows.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (rows[mid][0] < t0) lo = mid + 1; else hi = mid; }
    for (let i = lo; i < rows.length; i++) {
      const [leave, arrive, a, b, line, n] = rows[i];
      let path = on.get(n);
      if (path === undefined) {
        if (ready[a * L + line] > leave) continue;
        const so = reach[a * L + line], name = lines[line];
        path = so.split(',').at(-1) === name ? so : so ? `${so},${name}` : name;
        on.set(n, path);
      }
      if (arrive < arr[b]) { arr[b] = arrive; via[b] = path; }
      for (let l = 0; l < L; l++) {
        const r = arrive + (l === line ? SAME_LINE : CHANGE);
        if (r < ready[b * L + l]) { ready[b * L + l] = r; reach[b * L + l] = path; }
      }
    }
    return { arr, via };
  };
  const middle = (a) => a.sort((x, y) => x - y)[a.length >> 1];
  const from = {};
  for (const code of entries) {
    const entry = stations.findIndex((s) => s[0].split('/').includes(code));
    if (entry < 0) throw new Error(`no MRT station ${code}`);
    const lastStart = DAY_TYPE.map((_, day) => {
      const best = new Array(N).fill(-1), starts = [...new Set(hops[day].filter((h) => h[2] === entry).map((h) => Math.floor(h[0] / 60)))].sort((a, b) => b - a);
      let left = starts.length ? [...scan(day, entry, 0).arr].filter((a, i) => i !== entry && a < Infinity).length : 0;
      for (const m of starts) {
        if (!left) break;
        scan(day, entry, m * 60).arr.forEach((a, i) => { if (i !== entry && a < Infinity && best[i] < 0) { best[i] = m; left--; } });
      }
      return best;
    });
    const mins = names.map(() => []), ways = names.map(() => new Map());
    for (let t = 11 * 60; t < 13 * 60; t += 7) { // two hours around midday, an uneven step so it does not fall in with the trains
      const { arr, via } = scan(0, entry, t * 60);
      arr.forEach((a, i) => { if (a < Infinity) { mins[i].push((a - t * 60) / 60); ways[i].set(via[i], (ways[i].get(via[i]) ?? 0) + 1); } });
    }
    from[code] = names.map((_, i) => (i === entry || !mins[i].length ? null
      : [Math.round(middle(mins[i])), lastStart[0][i], lastStart[1][i], lastStart[2][i], [...ways[i]].sort((a, b) => b[1] - a[1])[0][0]]));
  }
  return { stations, from };
}

const BAY = '46109'; // where the buses leave after Woodlands immigration
const MRT_STOP = { 45139: 'NS7', 46521: 'NS8', 47009: 'NS9' };
/** LTA's bus routes -> service -> [MRT station, minutes from the bay]. By the last buses: the first ones start part of the way along. */
export function sgBuses(rows) {
  const sgbus = {}, hours = {}, min = (s) => +s.slice(0, 2) * 60 + +s.slice(2);
  // a service day turns at 4 am: a last bus at 0026 is minute 1466
  const span = (a, b) => (/^\d{4}$/.test(a) && /^\d{4}$/.test(b) ? [a, b].map((s) => min(s) + (min(s) < 240 ? 1440 : 0)) : [-1, -1]);
  for (const bay of rows.filter((r) => r.BusStopCode === BAY)) {
    const to = rows.filter((r) => r.ServiceNo === bay.ServiceNo && r.Direction === bay.Direction && MRT_STOP[r.BusStopCode] && r.StopSequence > bay.StopSequence)
      .sort((a, b) => a.StopSequence - b.StopSequence)
      .filter((r) => /^\d{4}$/.test(r.WD_LastBus) && /^\d{4}$/.test(bay.WD_LastBus))
      .map((r) => [MRT_STOP[r.BusStopCode], (min(r.WD_LastBus) - min(bay.WD_LastBus) + 1440) % 1440]).filter(([, m]) => m > 0 && m < 60);
    if (!to.length) continue;
    sgbus[bay.ServiceNo] = to;
    hours[bay.ServiceNo] = ['WD', 'SAT', 'SUN'].map((d) => span(bay[`${d}_FirstBus`], bay[`${d}_LastBus`]));
  }
  return { sgbus, bay: hours };
}
