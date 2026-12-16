// Minutes for buses now on the Causeway to reach the far-side checkpoint bay (LTA BusArrival positions).
// sg_jb: ETA to BSI bay 46211; jb_sg: ETA to Woodlands bay 46109.

export type BridgeRow = { code: string; service: string; at: number; lat: number | null; lng: number | null };

const MAX_MIN = 20; // no bus already on the bridge needs longer to reach the bay
const BAY: Record<string, 'sg_jb' | 'jb_sg'> = { '46211': 'sg_jb', '46109': 'jb_sg' };
export const onBridge = (lat: number, lng: number) => lat >= 1.4485 && lat <= 1.463 && lng >= 103.76 && lng <= 103.775;

export function bridgeMinutes(rows: BridgeRow[], now: number): { sg_jb?: number; jb_sg?: number } {
  // one entry per bus (service + position); a loop bus seen at both bays goes to the one it reaches soonest
  const best = new Map<string, BridgeRow>();
  for (const r of rows) {
    if (!BAY[r.code] || r.lat == null || r.lng == null || !onBridge(r.lat, r.lng)) continue;
    if ((r.at - now) / 60_000 > MAX_MIN) continue; // a loop bus heading for the far bay via the other checkpoint
    // ~110 m: the two stop queries are separate requests, so the same bus may have moved a little between them
    const key = `${r.service}@${r.lat.toFixed(3)},${r.lng.toFixed(3)}`;
    const prev = best.get(key);
    if (!prev || r.at < prev.at) best.set(key, r);
  }
  const by: Record<string, number[]> = {};
  for (const r of best.values()) (by[BAY[r.code]] ??= []).push(Math.max(0, (r.at - now) / 60_000));
  const out: { sg_jb?: number; jb_sg?: number } = {};
  for (const [dir, v] of Object.entries(by) as ['sg_jb' | 'jb_sg', number[]][]) {
    v.sort((a, b) => a - b);
    const mid = v.length >> 1;
    const med = v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
    out[dir] = Math.max(1, Math.round(med * 10) / 10);
  }
  return out;
}
