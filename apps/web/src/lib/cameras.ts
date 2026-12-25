import type { Camera, CamerasDoc, Crossing, Direction } from './types';

/** Which way a camera looks: one direction's traffic, or both carriageways. */
export function facing(c: Camera): Direction | 'both' {
  const d = new Set(c.views.filter((v) => v.weight > 0).map((v) => v.direction));
  return d.size === 1 ? [...d][0] : 'both';
}

/** All cameras, grouped by crossing; within a crossing the ones looking your way come first, most useful first.
 * The first one per crossing that looks your way is the one to check first. */
export function camerasFor(cams: Camera[] | undefined, direction: Direction) {
  const w = (c: Camera) => Math.max(0, ...c.views.filter((v) => v.direction === direction).map((v) => v.weight));
  const list = [...(cams ?? [])].sort((a, b) => a.crossing.localeCompare(b.crossing) || w(b) - w(a));
  const first = new Set<string>();
  const seen = new Set<Crossing>();
  for (const c of list) if (w(c) > 0 && !seen.has(c.crossing)) { seen.add(c.crossing); first.add(c.id); }
  return { list, first };
}

export type Shot = { image: string; at: string | null };

/** Newest frame saved for replay (permanent link) other than the feed's latest: the fallback when that one fails. */
export function savedFrame(doc: CamerasDoc | null | undefined, id: string): Shot | null {
  const feed = doc?.frames.find((f) => f.id === id)?.image;
  const h = (doc?.history?.[id] ?? []).filter(([u]) => u !== feed);
  const last = h[h.length - 1];
  return last ? { image: last[0], at: last[1] } : null;
}

/** The newest frame we can show for a camera: the feed's latest, else the newest saved one. */
export function latestFrame(doc: CamerasDoc | null | undefined, id: string): Shot | null {
  const f = doc?.frames.find((x) => x.id === id);
  if (f?.image) return { image: f.image, at: f.captured_at };
  return savedFrame(doc, id);
}

/** The picture a card wants: the latest, or the saved one when the latest would not load. */
export function bestShot(latest: Shot | null, fallback: Shot | null | undefined, failed: ReadonlySet<string>): Shot | null {
  if (latest && !failed.has(latest.image)) return latest;
  return fallback && !failed.has(fallback.image) ? fallback : null;
}

/** What to load over the picture on screen: nothing when it is the same one, or an older one. */
export function nextShot(base: Shot | null, want: Shot | null): Shot | null {
  if (!want || want.image === base?.image) return null;
  return base?.at && want.at && Date.parse(want.at) < Date.parse(base.at) ? null : want;
}
