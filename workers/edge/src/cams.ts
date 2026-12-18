// Latest camera frames, keeping each camera's last good frame when the feed misses it or the fetch fails,
// so the app shows "Last frame N min ago" instead of a blank. Kept frames older than 2 hours are dropped.
export type Frame = { id: string; image: string | null; captured_at: string | null; lat: number; lng: number };

export const KEEP_MS = 2 * 3600_000;
export const SIGNED_KEEP_MS = 14 * 60_000;

/** keepMs: how long a kept frame stays: 2 hours for permanent links, about 14 minutes for DataMall's signed links */
export function mergeFrames(prev: Frame[] | null | undefined, got: Frame[] | null, ids: string[], now = Date.now(), keepMs = KEEP_MS): Frame[] {
  const old = new Map((prev ?? []).map((f) => [f.id, f]));
  const fresh = new Map((got ?? []).filter((f) => f.image).map((f) => [f.id, f]));
  return ids.map((id) => {
    const f = fresh.get(id);
    if (f) return f;
    const o = old.get(id);
    const ok = o?.image && o.captured_at && now - Date.parse(o.captured_at) <= keepMs;
    return ok ? o! : { id, image: null, captured_at: null, lat: o?.lat ?? 0, lng: o?.lng ?? 0 };
  });
}
