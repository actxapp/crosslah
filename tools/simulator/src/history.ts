// Writes 14 days of compact hourly history (zone rollups + headline journey totals) and rebuilds
// baselines, so 7-day charts, Best time and crowd levels have something to compare against.
//   npm run sim:history -- [--days 14]
import { rpc, upsert } from './env';
import { demand } from './demand';

type Feature = { properties: { id: string; kind: string; dir: string; dwell?: number; tier: number } };
type Leg = { t: string; z?: string; min?: number; hw?: { peak: number; off: number } };
type Network = { zones: { features: Feature[] }; options: { id: string; dir: 'sg_to_jb' | 'jb_to_sg'; headline: string | null; legs: Leg[] }[] };

const days = Number(process.argv[process.argv.indexOf('--days') + 1]) || 14;
const net = await rpc<Network>('build_network');
const zones = net.zones.features.map((f) => f.properties);
const noise = () => 0.85 + Math.random() * 0.3;

const end = Math.floor(Date.now() / 3600_000) * 3600_000;
const start = end - days * 24 * 3600_000;
const zoneRows: unknown[] = [];
const journeyRows: unknown[] = [];

const dwellAt = (z: Feature['properties'], t: number, dir: 'sg_to_jb' | 'jb_to_sg') => {
  const d = demand(t, dir);
  if (z.kind.startsWith('ciq')) return (z.dwell ?? 12) * (0.45 + 0.55 * d) * noise();
  if (z.kind === 'bridge') return (z.dwell ?? 5) * (1 + 1.2 * Math.max(0, d - 1)) * noise();
  return 4 + 6 * d * noise();
};
const zoneDir = (z: Feature['properties'], t: number): 'sg_to_jb' | 'jb_to_sg' =>
  z.dir === 'sg_to_jb' || z.dir === 'jb_to_sg' ? z.dir : demand(t, 'sg_to_jb') > demand(t, 'jb_to_sg') ? 'sg_to_jb' : 'jb_to_sg';

for (let t = start; t < end; t += 3600_000) {
  for (const z of zones) {
    if (z.tier === 2 && Math.random() < 0.6) continue; // Tier 2 is sparse
    const dir = zoneDir(z, t);
    const d = demand(t, dir);
    if (d < 0.1) continue;
    const dwell = dwellAt(z, t, dir);
    const scale = z.kind.startsWith('ciq') ? 34 : z.kind === 'bridge' ? 16 : z.tier === 1 ? 14 : 3;
    const active = Math.max(0, scale * d * noise());
    const exits = Math.round((active * 60) / Math.max(dwell, 1));
    if (exits < 1 && active < 0.5) continue;
    zoneRows.push({ zone_id: z.id, hour: new Date(t).toISOString(), active_avg: +active.toFixed(2), dwell_p50: exits >= 3 ? +dwell.toFixed(1) : null, dwell_p80: exits >= 3 ? +(dwell * 1.35).toFixed(1) : null, n_exits: exits });
  }
  for (const o of net.options.filter((x) => x.headline)) {
    let total = 0;
    for (const l of o.legs) {
      if (l.t === 'ride' || l.t === 'walk') total += l.min ?? 0;
      else if (l.t === 'bridge') total += (l.min ?? 5) * (1 + 1.2 * Math.max(0, demand(t, o.dir) - 1));
      else if (l.t === 'wait') total += (demand(t, o.dir) > 1 ? l.hw!.peak : l.hw!.off) / 2;
      else if (l.t === 'ciq') total += dwellAt(zones.find((z) => z.id === l.z)!, t, o.dir);
    }
    journeyRows.push({ journey: o.headline, hour: new Date(t).toISOString(), total_p50: +(total * noise()).toFixed(1) });
  }
}
await upsert('hourly_rollups', zoneRows);
await upsert('journey_hourly', journeyRows);
await rpc('refresh_baselines');
console.log(`history: ${days} days, ${zoneRows.length} zone-hours, ${journeyRows.length} journey-hours; baselines rebuilt`);
