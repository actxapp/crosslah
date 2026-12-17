// The five files every open page reads each minute, as one response: one Worker request per page per minute
// instead of four. Each part still comes from the edge cache, so Supabase load does not change.
export const LIVE_PARTS = ['snapshot', 'stops', 'cameras', 'advisories', 'community'] as const;

/** One JSON document from the published bodies, in LIVE_PARTS order. A missing or broken part is null. */
export function liveBundle(bodies: (string | null)[]): string {
  return `{${LIVE_PARTS.map((k, i) => {
    const b = bodies[i];
    let ok = false;
    if (b) { try { JSON.parse(b); ok = true; } catch { /* broken part */ } }
    return `"${k}":${ok ? b : 'null'}`;
  }).join(',')}}`;
}
