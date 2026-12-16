import type { Camera, Crossing, Direction } from './types';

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
