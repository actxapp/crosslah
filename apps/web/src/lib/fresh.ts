// How long ago each source behind a crossing time was read (v1.6.0): "LTA 2 min ago · cameras 1 min ago".
export type FreshKey = 'lta' | 'cams' | 'crowd' | 'maps';
/** a source read longer ago than this reads in the stale ink */
export const STALE_MIN = 15;

/** Whole minutes since each source was read; sources with no, bad or future times are left out. */
export function freshItems(srcs: { k: FreshKey; at: number | null }[], now: number): { k: FreshKey; min: number; stale: boolean }[] {
  const out: { k: FreshKey; min: number; stale: boolean }[] = [];
  for (const { k, at } of srcs) {
    if (at == null || !Number.isFinite(at) || at > now + 60_000) continue;
    const min = Math.max(0, Math.floor((now - at) / 60_000));
    out.push({ k, min, stale: min > STALE_MIN });
  }
  return out;
}
