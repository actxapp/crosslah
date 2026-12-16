import { useApp } from '../lib/store';
import { fmtTime } from '../lib/i18n';
import type { AdvisoriesDoc, Crossing, Direction, NextBus, StopsDoc } from '../lib/types';

// The Causeway between the two checkpoints' bus bays: a GPS-tracked bus inside this box has left one checkpoint and not
// yet reached the other (it is on the bridge or queuing at the far CIQ).
const ON_BRIDGE = { lat: [1.4485, 1.463], lng: [103.76, 103.775] };
const onBridge = (lat?: number | null, lng?: number | null) =>
  lat != null && lng != null && lat > ON_BRIDGE.lat[0] && lat < ON_BRIDGE.lat[1] && lng > ON_BRIDGE.lng[0] && lng < ON_BRIDGE.lng[1];

type LiveBus = { svc: string; lat: number; lng: number; dir: Direction; load: NextBus[1]; eta: number };
/**
 * One entry per GPS-tracked bus. LTA lists a bus at every stop it will still reach (a loop service like 950 even in both
 * directions), so a bus belongs to the direction of the stop it reaches soonest.
 */
function liveBuses(stops: StopsDoc | null): Map<string, LiveBus> {
  const out = new Map<string, LiveBus>();
  for (const dirs of Object.values(stops?.next ?? {})) {
    for (const [dir, svcs] of Object.entries(dirs) as [Direction, Record<string, NextBus[]>][]) {
      for (const [svc, list] of Object.entries(svcs)) {
        for (const b of list) {
          if (b[3] == null || b[4] == null) continue;
          const key = `${svc}@${b[3].toFixed(3)},${b[4].toFixed(3)}`;
          const prev = out.get(key);
          if (!prev || b[0] < prev.eta) out.set(key, { svc, lat: b[3], lng: b[4], dir, load: b[1], eta: b[0] });
        }
      }
    }
  }
  return out;
}

/** LTA's official notices near the crossings (bus diversions, MRT faults, flash floods, faulty traffic lights). */
export function Notices() {
  const { advisories, t, lang, now } = useApp();
  const list = [...(advisories?.notices ?? [])].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  if (!list.length) return null;
  // the last 3 hours up front (at most 2); older ones folded away so Now stays short
  const recent = list.filter((x) => now - Date.parse(x.at) < 3 * 3600_000).slice(0, 2);
  const rest = list.filter((x) => !recent.includes(x));
  const item = (x: (typeof list)[number]) => (
    <li key={x.id} className={`notice k-${x.kind}`}>
      <span className="nk">{t.noticeKind[x.kind]}</span> <time dateTime={x.at}>{fmtTime(x.at, lang)}</time>
      <p lang="en">{x.text}</p>
    </li>
  );
  return (
    <section className="notices" aria-labelledby="h-notices">
      <h2 id="h-notices"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /></svg>{t.noticesH}</h2>
      {recent.length ? <ul>{recent.map(item)}</ul> : null}
      {rest.length ? (
        <details>
          <summary>{recent.length ? t.moreNotices(rest.length) : t.olderNotices(rest.length)}</summary>
          <ul>{rest.map(item)}</ul>
        </details>
      ) : null}
      {lang !== 'en' ? <p className="muted small">{t.noticeLang}</p> : null}
    </section>
  );
}

/** Buses on the Causeway right now (LTA bus positions), with LTA's estimate of minutes to the far checkpoint. */
/** Buses on the Causeway heading your way: [service, minutes to the far bay, load], soonest first. */
export function busesOnBridge(stops: StopsDoc | null, direction: Direction, now: number) {
  const stop = direction === 'jb_to_sg' ? 'st_wdl_bay_sg' : 'st_bsi_bay_jb';
  const live = liveBuses(stops);
  return Object.entries(stops?.next?.[stop]?.[direction] ?? {})
    .flatMap(([svc, list]) => list
      .filter((b) => onBridge(b[3], b[4]) && live.get(`${svc}@${b[3]!.toFixed(3)},${b[4]!.toFixed(3)}`)?.dir === direction)
      .map((b) => [svc, Math.max(0, Math.round((b[0] * 1000 - now) / 60_000)), b[1]] as const))
    .sort((a, b) => a[1] - b[1]);
}

export function CausewayBuses() {
  const { stops, direction, t, now } = useApp();
  const place = direction === 'jb_to_sg' ? t.placeWdl : t.placeJbCiq;
  const buses = busesOnBridge(stops, direction, now);
  if (!buses.length) return null;
  return (
    <div className="road">
      <p>
        {t.onCauseway(place)}:{' '}
        <span className="next-buses">
          {buses.map(([svc, m, load], i) => (
            <span key={i} className={`nb load-${load}`} title={t.load[load]}>
              {svc} · {t.inMin(m)}<i aria-hidden="true" />
            </span>
          ))}
        </span>
      </p>
    </div>
  );
}

/** Free taxis near the SG checkpoint, for people arriving from JB (LTA Taxi Availability, ≤ 10 min old). */
export function TaxiLine({ c }: { c: Crossing }) {
  const { advisories, direction, t, now } = useApp();
  const x = advisories?.taxis;
  if (direction !== 'jb_to_sg' || !x || now - Date.parse(x.at) > 10 * 60_000) return null;
  return <div className="road"><p>{t.taxis(x[c], c === 'causeway' ? t.placeWdl : t.placeTuas)}</p></div>;
}

const ROAD_SHORT: Record<string, string> = { 'BUKIT TIMAH EXPRESSWAY': 'BKE', 'AYER RAJAH EXPRESSWAY': 'AYE' };
const roadName = (r: string) =>
  ROAD_SHORT[r] ?? r.toLowerCase().replace(/\b\w/g, (ch) => ch.toUpperCase()).replace(/ Road$/, ' Rd').replace(/ Drive$/, ' Dr');

/** Slow stretches on the roads into the SG checkpoint (LTA Traffic Speed Bands, refreshed in batches every ~16 min). */
/** Road-speed batches under 45 min old, summed per road into this checkpoint: road -> [km, km under 20 km/h]. */
export function queueRoads(advisories: AdvisoriesDoc | null | undefined, c: Crossing, now: number) {
  const fresh = Object.values(advisories?.queue ?? {}).filter((q) => now - Date.parse(q.at) < 45 * 60_000);
  const roads: Record<string, [number, number]> = {};
  for (const q of fresh) {
    for (const [key, [len, slow]] of Object.entries(q.roads)) {
      const [cr, road] = key.split('|');
      if (cr !== c) continue;
      const r = (roads[road] ??= [0, 0]);
      r[0] += len;
      r[1] += slow;
    }
  }
  return { fresh, roads };
}

/** Km of slow non-expressway road into the SG checkpoint (expressway slow-downs are inside LTA's expressway time). */
export function slowLocalKm(advisories: AdvisoriesDoc | null | undefined, c: Crossing, now: number): number | null {
  const { fresh, roads } = queueRoads(advisories, c, now);
  if (!fresh.length) return null;
  return Object.entries(roads).reduce((sum, [road, [, slow]]) => (/EXPRESSWAY|\b(BKE|AYE|PIE|KJE|SLE|CTE)\b/i.test(road) ? sum : sum + slow), 0);
}

export function QueueLine({ c }: { c: Crossing }) {
  const { advisories, direction, t, now } = useApp();
  if (direction !== 'sg_to_jb') return null;
  const { fresh, roads } = queueRoads(advisories, c, now);
  const complete = fresh.length >= 6; // of 8 batches: before that, "moving" could just mean "not fetched yet"
  if (!Object.keys(roads).length) return null;
  const place = c === 'causeway' ? t.placeWdl : t.placeTuas;
  const slow = Object.entries(roads).filter(([, [, s]]) => s >= 0.2).sort((a, b) => b[1][1] - a[1][1]);
  if (!slow.length && !complete) return null;
  const age = Math.round((now - Math.min(...fresh.map((q) => Date.parse(q.at)))) / 60_000);
  return (
    <div className="road">
      {slow.length
        ? slow.map(([road, [, s]]) => <p key={road} className="worse">{t.queueSlow(roadName(road), s.toFixed(1))}</p>)
        : <p>{t.queueClear(place)}</p>}
      <p className="muted small">{t.queueAge(age)}</p>
    </div>
  );
}

/** Live positions of the LTA-run cross-border buses travelling in one direction, one point per bus (for the map). */
export function liveBusPoints(stops: StopsDoc | null, direction: Direction): GeoJSON.Feature[] {
  return [...liveBuses(stops).values()].filter((b) => b.dir === direction).map((b) => ({
    type: 'Feature', geometry: { type: 'Point', coordinates: [b.lng, b.lat] }, properties: { svc: b.svc, load: b.load },
  }));
}
