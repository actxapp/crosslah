// Builds supabase/seed.sql from data/network/*. Run: npm run network:build
// Zones = places (CIQ halls, bridges, terminals, districts) + stops (40–60 m circles).
// Also generates route patterns (incl. time-rule variants) and the journey options
// that "Plan my crossing" ranks.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'data/network');
const csv = (f) => {
  const [head, ...rows] = readFileSync(join(dir, f), 'utf8').trim().split('\n');
  const keys = head.split(',');
  return rows.map((r) => Object.fromEntries(r.split(',').map((v, i) => [keys[i], v.trim()])));
};
const places = csv('places.csv');
const stops = csv('stops.csv');
const routes = csv('routes.csv');
const net = JSON.parse(readFileSync(join(dir, 'network.json'), 'utf8'));
const cams = JSON.parse(readFileSync(join(dir, 'cameras.json'), 'utf8')).cameras;
const legacy = Object.fromEntries(
  JSON.parse(readFileSync(join(dir, 'zone-polygons.geo.json'), 'utf8')).features.map((f) => [f.properties.id, f.geometry]),
);

const r6 = (x) => Math.round(x * 1e5) / 1e5; // ~1 m
function circle(lat, lng, radius, n = 16) {
  const ring = [];
  for (let i = 0; i <= n; i++) {
    const a = (2 * Math.PI * (i % n)) / n;
    ring.push([r6(lng + (radius * Math.sin(a)) / (111320 * Math.cos((lat * Math.PI) / 180))), r6(lat + (radius * Math.cos(a)) / 110540)]);
  }
  return { type: 'Polygon', coordinates: [ring] };
}
const placeById = Object.fromEntries(places.map((p) => [p.id, p]));
for (const p of places) {
  p.geom = p.legacy_polygon && legacy[p.legacy_polygon] ? legacy[p.legacy_polygon] : circle(+p.lat, +p.lng, +p.radius_m || 100);
}
for (const s of stops) {
  const p = placeById[s.place_id];
  if (!p) throw new Error(`stop ${s.id}: unknown place ${s.place_id}`);
  s.lat = s.lat || p.lat;
  s.lng = s.lng || p.lng;
  s.geom = circle(+s.lat, +s.lng, +s.radius_m || 50);
}
const stopById = Object.fromEntries(stops.map((s) => [s.id, s]));
const zoneIds = new Set([...places.map((p) => p.id), ...stops.map((s) => s.id)]);
const zone = (id) => {
  if (!zoneIds.has(id)) throw new Error(`unknown zone ${id}`);
  return id;
};

// ---------- patterns ----------
const patterns = [];
const split = (total, n) => Array.from({ length: n }, () => Math.max(1, Math.round(total / n)));
for (const r of routes) {
  const viaSg = r.via_sg ? r.via_sg.split('|') : [];
  const viaMy = r.via_my ? r.via_my.split('|') : [];
  for (const d of ['sg_to_jb', 'jb_to_sg']) {
    let calls = [];
    if (r.kind === 'cross_border') {
      const c = net.crossings[r.crossing][d];
      const sgPart = [r.sg_end, ...viaSg];
      const sgRides = split(+r.ride_sg_min, sgPart.length);
      const myPart = [...viaMy, r.my_end];
      const myRides = split(+r.ride_my_min, myPart.length);
      if (d === 'sg_to_jb') {
        calls.push({ z: r.sg_end, role: 'board', ride: 0 });
        viaSg.forEach((z, i) => calls.push({ z, role: 'stop', ride: sgRides[i] }));
        calls.push({ z: c.ciq_dep, role: 'ciq', ride: sgRides[sgRides.length - 1] });
        calls.push({ z: c.bay_dep, role: 'bay', ride: 0 });
        calls.push({ z: c.bridge, role: 'bridge', ride: c.bridge_min });
        calls.push({ z: c.ciq_arr, role: 'ciq', ride: c.ciq_ride_min });
        calls.push({ z: c.bay_arr, role: 'bay', ride: 0 });
        myPart.forEach((z, i) => calls.push({ z, role: i === myPart.length - 1 ? 'alight' : 'stop', ride: myRides[i] }));
      } else {
        calls.push({ z: r.my_end, role: 'board', ride: 0 });
        [...viaMy].reverse().forEach((z, i) => calls.push({ z, role: 'stop', ride: myRides[i] }));
        calls.push({ z: c.ciq_dep, role: 'ciq', ride: myRides[myRides.length - 1] });
        calls.push({ z: c.bay_dep, role: 'bay', ride: 0 });
        calls.push({ z: c.bridge, role: 'bridge', ride: c.bridge_min });
        calls.push({ z: c.ciq_arr, role: 'ciq', ride: c.ciq_ride_min });
        calls.push({ z: c.bay_arr, role: 'bay', ride: 0 });
        [...viaSg].reverse().forEach((z, i) => calls.push({ z, role: 'stop', ride: sgRides[i] }));
        calls.push({ z: r.sg_end, role: 'alight', ride: sgRides[sgRides.length - 1] });
      }
    } else {
      const conn = net.crossings[r.crossing][d].connector_bay;
      const seq = [conn, ...viaMy, r.my_end];
      const rides = split(+r.ride_my_min, seq.length - 1);
      const ordered = d === 'sg_to_jb' ? seq : [...seq].reverse();
      calls = ordered.map((z, i) => ({ z, role: i === 0 ? 'board' : i === ordered.length - 1 ? 'alight' : 'stop', ride: i === 0 ? 0 : rides[i - 1] }));
    }
    calls.forEach((c) => zone(c.z));
    patterns.push({ id: `${r.id}:${d}`, route: r.id, direction: d, variant: 'default', rule: null, calls });
    for (const tr of net.time_rules.filter((t) => t.route === r.id && (t.direction === 'both' || t.direction === d))) {
      let v;
      if (d === 'sg_to_jb') {
        const cut = calls.findIndex((c, i) => c.role === 'bay' && i > calls.findIndex((x) => x.role === 'bridge'));
        v = calls.slice(0, cut + 1).map((c, i, a) => (i === a.length - 1 ? { ...c, role: 'alight' } : c));
      } else {
        const start = calls.findIndex((c) => c.role === 'bay');
        v = calls.slice(start).map((c, i) => (i === 0 ? { ...c, role: 'board', ride: 0 } : c));
      }
      patterns.push({ id: `${r.id}:${d}:${tr.variant}`, route: r.id, direction: d, variant: tr.variant, rule: { when: tr.when, share: tr.share ?? 1, label: tr.label }, calls: v });
    }
  }
}

// ---------- journey options ----------
const routeById = Object.fromEntries(routes.map((r) => [r.id, r]));
const areaOf = {};
for (const a of net.areas) for (const s of a.stops) (areaOf[s] ||= []).push(a.id);
const transfers = net.transfers;
const sharedQ = Object.fromEntries(net.shared_queues.map((q) => [`${q.stop}`, q]));
const hw = (r) => ({ peak: +r.headway_peak_min, off: +r.headway_off_min || +r.headway_peak_min, peak_only: r.peak_only === 'true' });

function legsFor(p, from, to) {
  // from/to are indexes into p.calls; produce leg list
  const r = routeById[p.route];
  const legs = [{ t: 'wait', z: p.calls[from].z, route: p.route, hw: hw(r), q: sharedQ[p.calls[from].z]?.id ?? null }];
  let ride = 0;
  for (let i = from + 1; i <= to; i++) {
    const c = p.calls[i];
    ride += c.ride;
    if (c.role === 'ciq') {
      legs.push({ t: 'ride', min: ride, cam: r.crossing + '_' + p.direction.replace('_to_', '_') });
      ride = 0;
      legs.push({ t: 'ciq', z: c.z });
    } else if (c.role === 'bay' && i < to) {
      legs.push({ t: 'wait', z: c.z, route: p.route, hw: hw(r), q: sharedQ[c.z]?.id ?? null });
    } else if (c.role === 'bridge') {
      ride -= c.ride;
      if (ride > 0) legs.push({ t: 'ride', min: ride });
      ride = 0;
      legs.push({ t: 'bridge', z: c.z, min: c.ride });
    }
  }
  if (ride > 0) legs.push({ t: 'ride', min: ride });
  return legs;
}

const options = [];
const defaults = patterns.filter((p) => p.variant === 'default');
for (const dir of ['sg_to_jb', 'jb_to_sg']) {
  const fromSide = dir === 'sg_to_jb' ? 'SG' : 'MY';
  for (const fa of net.areas.filter((a) => a.side === fromSide)) {
    for (const ta of net.areas.filter((a) => a.side !== fromSide)) {
      for (const p of defaults.filter((p) => p.direction === dir && routeById[p.route].kind === 'cross_border')) {
        const ciqIdx = p.calls.findIndex((c) => c.role === 'ciq');
        const lastCiq = p.calls.map((c) => c.role).lastIndexOf('ciq');
        // boarding: a call in from-area before the first CIQ, or walk to the departure CIQ (transfer)
        let board = p.calls.findIndex((c, i) => i < ciqIdx && fa.stops.includes(c.z));
        let pre = [];
        if (board < 0) {
          const t = transfers.find((t) => fa.stops.includes(t.from) && t.to === p.calls[ciqIdx].z);
          if (!t) continue;
          pre = [{ t: 'walk', min: t.walk_min, from: t.from }, { t: 'ciq', z: p.calls[ciqIdx].z }];
          board = ciqIdx + 1; // the departure bay
        }
        const alight = p.calls.findIndex((c, i) => i > lastCiq && ta.stops.includes(c.z));
        if (alight >= 0) {
          const legs = [...pre, ...legsFor(p, board, alight)];
          options.push({ dir, from: fa.id, to: ta.id, crossing: routeById[p.route].crossing, routes: [p.route], board: p.calls[board].z, alight: p.calls[alight].z, legs });
          continue;
        }
        // via connector at the MY-side CIQ (Second Link only)
        const connBay = net.crossings[routeById[p.route].crossing][dir].connector_bay;
        if (!connBay || dir !== 'sg_to_jb') continue;
        const arrBay = lastCiq + 1;
        for (const cp of defaults.filter((c) => c.direction === dir && routeById[c.route].kind === 'connector')) {
          const ca = cp.calls.findIndex((c, i) => i > 0 && ta.stops.includes(c.z));
          if (ca < 0) continue;
          const t = transfers.find((t) => t.from === p.calls[arrBay].z && t.to === connBay);
          const legs = [...pre, ...legsFor(p, board, lastCiq), { t: 'walk', min: t?.walk_min ?? 3 }, ...legsFor(cp, 0, ca)];
          options.push({ dir, from: fa.id, to: ta.id, crossing: routeById[p.route].crossing, routes: [p.route, cp.route], board: p.calls[board].z, alight: cp.calls[ca].z, legs });
        }
      }
      // JB->SG via connector to KSAB then any Second Link bus
      if (dir === 'jb_to_sg') {
        for (const cp of defaults.filter((c) => c.direction === dir && routeById[c.route].kind === 'connector')) {
          const cb = cp.calls.findIndex((c, i) => i < cp.calls.length - 1 && fa.stops.includes(c.z));
          if (cb < 0) continue;
          for (const p of defaults.filter((p) => p.direction === dir && routeById[p.route].crossing === 'second_link' && routeById[p.route].kind === 'cross_border')) {
            const ciqIdx = p.calls.findIndex((c) => c.role === 'ciq');
            const lastCiq = p.calls.map((c) => c.role).lastIndexOf('ciq');
            const alight = p.calls.findIndex((c, i) => i > lastCiq && ta.stops.includes(c.z));
            if (alight < 0) continue;
            const legs = [...legsFor(cp, cb, cp.calls.length - 1), { t: 'walk', min: 3 }, { t: 'ciq', z: p.calls[ciqIdx].z }, ...legsFor(p, ciqIdx + 1, alight)];
            options.push({ dir, from: fa.id, to: ta.id, crossing: 'second_link', routes: [cp.route, p.route], board: cp.calls[cb].z, alight: p.calls[alight].z, legs });
          }
        }
      }
    }
  }
}
// dedupe by id
const seen = new Set();
const opts = [];
for (const o of options) {
  o.id = `${o.dir}|${o.from}|${o.to}|${o.routes.join('+')}`;
  if (seen.has(o.id)) continue;
  seen.add(o.id);
  opts.push(o);
}
const HEADLINES = {
  causeway_sg_to_jb: 'sg_to_jb|sg_north|my_jb_city|170X',
  causeway_jb_to_sg: 'jb_to_sg|my_jb_city|sg_north|170X',
  second_link_sg_to_jb: 'sg_to_jb|sg_west|my_bukit_indah|CW3',
  second_link_jb_to_sg: 'jb_to_sg|my_bukit_indah|sg_west|CW3',
};
for (const [j, id] of Object.entries(HEADLINES)) {
  const o = opts.find((o) => o.id === id);
  if (!o) throw new Error(`headline ${j} missing (${id})`);
  o.headline = j;
}

// ---------- SQL ----------
const q = (v) => (v === null || v === undefined || v === '' ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
const j = (v) => `${q(JSON.stringify(v))}::jsonb`;
const b = (v) => (v === 'true' ? 'true' : 'false');
const n = (v) => (v === '' || v === undefined ? 'null' : Number(v));
const name = (o) => ({ en: o.name_en, ms: o.name_ms, zh: o.name_zh });
const out = [];
out.push('-- GENERATED by tools/build-network-seed.mjs from data/network. Do not edit by hand.');
out.push('begin;');
out.push('truncate journey_options, route_patterns, shared_queues, transfers, areas, routes, stops, places, cameras restart identity cascade;');
for (const p of places)
  out.push(`insert into places (id,kind,country,direction,crossing,tier,lat,lng,typical_dwell_min,name,geom,source,verified) values (${q(p.id)},${q(p.kind)},${q(p.country)},${q(p.direction)},${q(p.crossing)},${n(p.tier)},${n(p.lat)},${n(p.lng)},${n(p.typical_dwell_min)},${j(name(p))},${j(p.geom)},${q(p.source)},false);`);
for (const s of stops)
  out.push(`insert into stops (id,place_id,role,direction,tier,lta_code,lat,lng,radius_m,name,geom,verified,notes) values (${q(s.id)},${q(s.place_id)},${q(s.role)},${q(s.direction)},${n(s.tier)},${q(s.lta_code)},${n(s.lat)},${n(s.lng)},${n(s.radius_m)},${j(name(s))},${j(s.geom)},false,${q(s.notes)});`);
for (const r of routes)
  out.push(`insert into routes (id,operator,crossing,kind,sg_end,my_end,headway_peak_min,headway_off_min,first_bus,last_bus,peak_only,color,verified,notes) values (${q(r.id)},${q(r.operator)},${q(r.crossing)},${q(r.kind)},${q(r.sg_end)},${q(r.my_end)},${n(r.headway_peak_min)},${n(r.headway_off_min)},${q(r.first)},${q(r.last)},${b(r.peak_only)},${q(net.operators[r.operator] ?? '#888888')},false,${q(r.notes)});`);
for (const p of patterns)
  out.push(`insert into route_patterns (id,route_id,direction,variant,time_rule,calls) values (${q(p.id)},${q(p.route)},${q(p.direction)},${q(p.variant)},${p.rule ? j(p.rule) : 'null'},${j(p.calls)});`);
for (const s of net.shared_queues)
  out.push(`insert into shared_queues (id,stop_id,direction,routes,name) values (${q(s.id)},${q(s.stop)},${q(s.direction)},${q(`{${s.routes.join(',')}}`)},${j(s.name)});`);
for (const t of net.transfers) out.push(`insert into transfers (from_zone,to_zone,walk_min) values (${q(t.from)},${q(t.to)},${t.walk_min});`);
for (const a of net.areas) out.push(`insert into areas (id,side,name,stops) values (${q(a.id)},${q(a.side)},${j(a.name)},${q(`{${a.stops.join(',')}}`)});`);
for (const o of opts)
  out.push(`insert into journey_options (id,direction,from_area,to_area,crossing,routes,board_stop,alight_stop,legs,headline) values (${q(o.id)},${q(o.dir)},${q(o.from)},${q(o.to)},${q(o.crossing)},${q(`{${o.routes.join(',')}}`)},${q(o.board)},${q(o.alight)},${j(o.legs)},${q(o.headline)});`);
for (const c of cams)
  out.push(`insert into cameras (id,crossing,lat,lng,name,views,notes) values (${q(c.id)},${q(c.crossing)},${c.lat},${c.lng},${j(c.name)},${j(c.views)},${q(c.notes)});`);
out.push(`insert into app_config (key,value) values ('rts',${j(net.rts)}),('k_anonymity',${j(net.k_anonymity)}),('holidays',${j(JSON.parse(readFileSync(join(dir, 'holidays.json'), 'utf8')))}) on conflict (key) do update set value = excluded.value;`);
out.push("update app_config set value = to_jsonb(now()::text) where key = 'network_version';");
out.push("insert into app_config (key,value) select 'network_version', to_jsonb(now()::text) where not exists (select 1 from app_config where key='network_version');");
out.push('commit;');
writeFileSync(join(root, 'supabase/seed.sql'), out.join('\n') + '\n');
console.log(`places ${places.length}, stops ${stops.length}, routes ${routes.length}, patterns ${patterns.length}, options ${opts.length}`);
