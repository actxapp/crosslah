import { useApp } from '../lib/store';
import type { Direction, Route } from '../lib/types';

/** LTA publishes live arrivals only for the routes SBS Transit and SMRT run. */
export const hasLive = (r: Route) => r.operator === 'SBS Transit' || r.operator === 'SMRT';

/** Next ≤3 buses of one service at one stop (LTA Bus Arrival): minutes away + seats / standing / full. */
export function NextBuses({ stop, service, dir }: { stop: string; service: string; dir: Direction }) {
  const { stops, t, now } = useApp();
  const buses = (stops?.next?.[stop]?.[dir]?.[service] ?? [])
    .map(([at, load, gps, , , wab]) => [Math.round((at * 1000 - now) / 60_000), load, gps, wab] as const)
    .filter(([m]) => m >= -1);
  if (!buses.length) return null;
  return (
    <span className="next-buses" aria-label={t.nextBuses}>
      {buses.map(([m, load, gps, wab], i) => (
        <span key={i} className={`nb load-${load}`} title={t.load[load]}>
          {gps ? '' : '~'}{t.inMin(Math.max(0, m))}<i aria-hidden="true" /> <small>{t.load[load]}{gps && wab === 0 ? ` · ${t.notWab}` : ''}</small>
        </span>
      ))}
    </span>
  );
}
