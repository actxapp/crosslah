import type { Named } from './i18n';

export type Direction = 'sg_to_jb' | 'jb_to_sg';
export type Crossing = 'causeway' | 'second_link';

export interface ZoneProps {
  id: string;
  kind: string;
  role?: string;
  place?: string;
  tier: 1 | 2;
  crossing?: string;
  dir: 'both' | Direction;
  name: Named;
  lat: number;
  lng: number;
  dwell?: number;
  lta?: string | null;
  verified: boolean;
}
export type Leg =
  | { t: 'wait'; z: string; route: string; q: string | null; hw: { peak: number; off: number; peak_only: boolean } }
  | { t: 'ride'; min: number; cam?: string }
  | { t: 'ciq'; z: string }
  | { t: 'bridge'; z: string; min: number }
  | { t: 'walk'; min: number; from?: string };

export interface JourneyOption {
  id: string;
  dir: Direction;
  from: string;
  to: string;
  crossing: Crossing;
  routes: string[];
  board: string;
  alight: string;
  legs: Leg[];
  headline: string | null;
}
export interface Area { id: string; side: 'SG' | 'MY'; name: Named; stops: string[] }
export interface Camera { id: string; crossing: Crossing; lat: number; lng: number; name: Named; views: { zone: string; direction: Direction; weight: number }[] }

export interface Network {
  v: string;
  generated_at: string;
  zones: GeoJSON.FeatureCollection<GeoJSON.Polygon, ZoneProps>;
  areas: Area[];
  shared_queues: { id: string; stop: string; dir: Direction; routes: string[]; name: Named }[];
  transfers: { from: string; to: string; walk: number }[];
  options: JourneyOption[];
  cameras: Camera[];
  rts: { enabled: boolean; places: string[]; label: Named };
  k: Record<string, number>;
}

export interface Call { z: string; role: 'board' | 'stop' | 'ciq' | 'bay' | 'bridge' | 'alight'; ride: number }
export interface Route {
  id: string;
  operator: string;
  crossing: Crossing;
  kind: 'cross_border' | 'connector';
  color: string;
  hw: [number, number];
  hours: [string, string];
  peak_only: boolean;
  verified: boolean;
  notes: string | null;
  patterns: { id: string; dir: Direction; variant: string; rule: { when: { dow: number[]; from: string; to: string }[]; share: number; label: Named } | null; calls: Call[] }[];
  shared_queues: string[];
}
export interface RoutesDoc { v: string; routes: Route[] }

export type Reason = { t: 'ciq' | 'wait'; z: string; m: number } | { t: 'peak_only' | 'not_running' } | null;
// [total|null, confidence h/m/l, reports, leg minutes, leg sources (one letter per leg: l/h/t/d), reason]
export type JourneyLive = [number | null, 'h' | 'm' | 'l', number, number[], string, Reason];
/** One checkpoint zone now: [people there, level, minutes p50, p80, trend, then (v1.6.0, null under 5 people) p10, p20,
 *  p90, separate 3-minute exit windows, people who crossed in the last 30 min]. Older servers send only the first five. */
export type ZoneLive = [number | null, number | null, number | null, number | null, number, (number | null)?, (number | null)?, (number | null)?, (number | null)?, (number | null)?];
/** v1.6.7 road levels on the traffic maps: 0 clear, 1 slowing, 2 slow, 3 jammed. */
export type RoadLevel = 0 | 1 | 2 | 3;
/** [minutes before the trip's newest read, then the level of parts 1-5 in driving order: before the first checkpoint, at
 *  it, the bridge, before the second checkpoint, at it]; null = not read */
export type RoadRead = [number, RoadLevel | null, RoadLevel | null, RoadLevel | null, RoadLevel | null, RoadLevel | null];
/** [effective dow (0 Sunday, a holiday reads Sunday; 7 = all days), hour, usual level of the slowest road part, days,
 *  slowest road part (1, 3, 4; null when clear), usual level at the first booths, at the second] */
export type RoadCell = [number, number, RoadLevel, number, 1 | 3 | 4 | null, RoadLevel | null, RoadLevel | null];

export interface Snapshot {
  generated_at: string;
  /** the version of the published network.json and routes.json; the phone keeps those files until it changes (lists.ts) */
  net?: string | null;
  computed_at: string | null;
  zones: Record<string, ZoneLive>;
  journeys: Record<string, JourneyLive>;
  /** [hour, minutes, 1 if it rests on the typical-week estimate] for the next 6 hours */
  best_time: Record<string, [number, number, number?][]>;
  /** LTA expressway time to the SG checkpoint: route -> [minutes now, usual or null, epoch_s] */
  road?: Record<string, [number, number | null, number]>;
  /** v1.6.6: road readings, how much slower (over 1) or quicker than usual each part of a trip is now; only while the
   *  server's switch is on. Factors and the reading's time only. */
  flow?: { at: string; trips: Partial<Record<string, Partial<Record<'sg' | 'bridge' | 'jb', number>>>> } | null;
  /** v1.6.14: minutes of standing cars per trip on the traffic maps, before the first checkpoint and from there to the
   *  second (null: not read), when read, and the minutes one km takes (for the bridge camera); only while the server's
   *  switch is on. `v` 2 (v2.2.0): the new way for long queues (drive.ts `long`); then also per trip the minutes one km took,
   *  which rise as the road fills, and whether the road before the first checkpoint is full to the end of the maps. */
  queue?: { rate: number; v?: 2; trips: Partial<Record<string, { at: string; before: number | null; bridge: number | null; rate?: number; open?: boolean }>> } | null;
  /** v1.6.7: the road level of each of a trip's five parts, its reads from the last 30 minutes, newest first; only while
   *  the server's switch is on. v1.8.0, only while the switch for the length is on too: `q`, for the road before the first
   *  checkpoint, the bridge and the road before the second, km slow, km jammed and km long (null: not read); `was`, the
   *  km of queue on each half an hour before. Read them with queueNow() (roads.ts). */
  roads?: { trips: Partial<Record<string, { at: string; r: RoadRead[]; q?: ([number, number, number] | null)[]; was?: (number | null)[] | null }>> } | null;
  incidents?: { crossing: string; type: string; message: string }[];
}
export interface StopsDoc {
  generated_at: string;
  stops: Record<string, [number | null, number | null, number | null, number | null, string | null]>;
  /** LTA Bus Arrival: stop id -> service -> [load SEA|SDA|LSD, minutes to arrival] for the next bus */
  load?: Record<string, Record<string, ['SEA' | 'SDA' | 'LSD', number | null]>>;
  /** LTA Bus Arrival, LTA-run routes only: stop id -> direction -> service -> next ≤3 buses [arrival epoch s, load, GPS-tracked 0|1] */
  next?: Record<string, Partial<Record<Direction, Record<string, NextBus[]>>>>;
  /** LTA Passenger Volume: stop id -> usual tap-ins per hour (latest month) */
  volume?: Record<string, { month: string; weekday: number[]; weekend: number[] }>;
  /** LTA Platform Crowd Density: station code -> l|m|h */
  mrt?: Record<string, 'l' | 'm' | 'h'>;
}
/** [arrival epoch s, load, GPS-tracked 0|1, lat|null, lng|null, wheelchair-accessible 0|1|null] */
export type NextBus = [number, 'SEA' | 'SDA' | 'LSD', 0 | 1, (number | null)?, (number | null)?, (0 | 1 | null)?];
export type NoticeKind = 'lta' | 'mrt' | 'flood' | 'lights';
export interface AdvisoriesDoc {
  generated_at: string;
  source: string;
  /** official notices near the crossings, as published (English) */
  notices: { id: string; kind: NoticeKind; crossing: Crossing | null; at: string; text: string }[];
  /** taxis free for hire within 1 km of each SG checkpoint */
  taxis?: { at: string; causeway: number; second_link: number };
  /** road-speed batches: "crossing|ROAD NAME" -> [km of road into the checkpoint, km under 20 km/h] */
  /** `back` (v2.2.0): LTA's speed bands on the expressway behind the end of the maps, one sign per link (lib/behind.ts) */
  queue?: Record<string, { at: string; roads: Record<string, [number, number]>; back?: Partial<Record<Crossing, string>> }>;
  /** LTA incidents near the checkpoints over the last day (lib/alerts.ts) */
  alerts?: import('./alerts').Alert[];
  /** when LTA last answered for the alerts list */
  alerts_at?: string;
  /** crawl share (0–1) on the SG half of each bridge by `<crossing>_<direction>`, from LTA speed bands */
  bridges?: { at: string } & Record<string, number | string>;
  /** NEA rainfall: heaviest 5-minute total (mm) at the stations near each SG checkpoint */
  rain?: { at: string; causeway: number | null; second_link: number | null };
  /** forecasts: NEA 2-hour for Woodlands / Tuas (English), MET Malaysia for Johor Bahru (Malay) */
  weather?: {
    sg_at?: string; sg?: { start: string; end: string; causeway: string | null; second_link: string | null } | null;
    jb_at?: string; jb?: { date: string; am: string; pm: string; night: string }[];
  };
  /** v1.9.0: LTA train trouble on any line, line code -> stations; missing when LTA did not answer */
  mrt?: Record<string, string>;
  /** v1.9.0: MET Malaysia's land warnings for Johor; `at`: jb, kulai, kluang */
  warn?: { title_en: string; title_bm: string; from: string; until: string; at: string[] }[];
}
export interface CamerasDoc {
  generated_at: string;
  source: string;
  attribution: string;
  mock?: boolean;
  frames: { id: string; image: string | null; captured_at: string | null }[];
  /** camera id -> [permanent image link, captured_at] for the last hour, oldest first */
  history?: Record<string, [string, string][]>;
  /** LTA camera vehicle counts ÷ the usual count this hour, by trip (`<crossing>_<direction>`) and the stage the
   *  cameras show: [ratio, when counted]. Only for cameras with 7+ days of counts and a usual of 3+ vehicles. */
  /** per trip part: [vehicles ÷ usual, oldest frame time, at least this many minutes when a camera sees a queue] */
  queues?: Record<string, Partial<Record<'sg' | 'bridge' | 'jb', [number, string] | [number, string, number]>>>;
  /** cars, lorries and buses per camera and direction (towards jb / sg): [middle of the last 3 frames, newest frame time] */
  counts?: Record<string, Partial<Record<'jb' | 'sg', [number, string]>>>;
  /** motorbikes per camera and direction (towards jb / sg): [middle of the last 3 frames, newest frame time] */
  bikes?: Record<string, Partial<Record<'jb' | 'sg', [number, string]>>>;
}
export interface FxDoc {
  generated_at: string; date: string; myr_per_sgd: number; source: string;
  /** Malaysian pump prices for the week from `date`, RM per litre (Ministry of Finance via data.gov.my) */
  fuel?: { date: string; ron95: number; ron97: number; diesel: number } | null;
}
export type Mode = 'bus' | 'car' | 'moto' | 'walk';
export interface HistoryDoc {
  journey: string;
  generated_at: string;
  total: [number, number][];
  /** [dow, hour, minutes, 1 if estimate] */
  typical: [number, number, number, number?][];
  ciq: Record<string, [number, number, number | null][]>;
  /** checkpoint zone -> [dow, hour, usual queue minutes, 1 if estimate] for all 168 hours */
  ciq_typical?: Record<string, [number, number, number, number][]>;
  /** For app versions before 1.7.0, still open on some phones. v1.6.0: mode (car, moto, bus, walk, bus_door) -> [epoch_s of the hour, minutes crosslah showed], last 22 days */
  past?: Record<string, [number, number][]>;
  /** For app versions before 1.7.0. v1.6.7: usual road levels by effective weekday (7 = all days) and hour, 3+ days only; only while the switch is on */
  roads?: RoadCell[] | null;
  /** v1.7.0: usual road levels per kind of day (daykind.ts), only while the switch is on. `days`: kind -> [whole days kept,
   *  first, last]. `cells`: hours with 3+ days */
  kinds?: { days: Partial<Record<'work' | 'eve' | 'off' | 'last', [number, string, string]>>; cells: KindCell[] } | null;
  /** v1.7.0: mode -> [epoch_s of the hour, minutes shown, with the queue], today and the 7 days before */
  shown?: Partial<Record<Mode, [number, number][]>>;
  /** v1.7.0: mode -> the average of those per kind of day and hour, 3+ days */
  usual_kinds?: Partial<Record<Mode, UsualCell[]>>;
}
/** [place in daykind.ts KINDS, hour, level before the first checkpoint, on the bridge, before the second, days]; v1.8.0,
 *  while the switch for the length is on, also the usual km of queue on those three (null: under 3 days) */
export type KindCell = [number, number, RoadLevel | null, RoadLevel | null, RoadLevel | null, number, (number | null)?, (number | null)?, (number | null)?];
/** [place in daykind.ts KINDS, hour, minutes, days] */
export type UsualCell = [number, number, number, number];

/** community.json: people who opened crosslah today (one per phone per day) and phones that shared a checkpoint wait
 *  today; shared_today is -1 for 1–4 ("a few"). */
export interface CommunityDoc { generated_at: string; people_today: number; shared_today: number }
