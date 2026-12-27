// What Trip and Trends both show for one crossing (v1.7.0): the time now, the usual for today and the next 7 days, and the
// colour of any time against the quickest hour of those days, so the two pages agree.
import { useMemo } from 'react';
import { useApp, useHistory } from '../lib/store';
import type { Crossing, HistoryDoc, Mode } from '../lib/types';
import type { Level } from '../lib/levels';
import { busOutside, dayLevel, liveTime, usualDay } from '../lib/planday';
import type { Series } from '../lib/forecast';
import { useAnswer } from './Home';

export const DAYS = 8;
export type PlanSide = { c: Crossing; now: number | null; h: HistoryDoc | null; days: Series[]; level: (m: number | null | undefined) => Level; nowLevel: Level };

export function usePlanSide(c: Crossing, mode: Mode): PlanSide {
  const { direction, now, advisories, network, snapshot } = useApp();
  const a = useAnswer(c, mode);
  const h = useHistory(`${c}_${direction}`);
  const head = network?.options.find((o) => o.headline === `${c}_${direction}`);
  const bus = mode !== 'bus' ? null : a.bus ?? (head ? busOutside(head.legs, snapshot?.journeys[head.id]?.[3]) : null);
  const hour = Math.floor(now / 3600_000) * 3600_000, weather = advisories?.weather;
  const between = bus?.between, outside = bus?.outside;
  const days = useMemo(() => {
    const src = { h, c, direction, mode, now: hour, weather, bus: between == null || outside == null ? null : { between, outside } };
    return Array.from({ length: DAYS }, (_, o) => usualDay(src, o));
  }, [h, c, direction, mode, hour, weather, between, outside]);
  const quiet = useMemo(() => Math.min(...days.flat().filter((x): x is number => x != null), Infinity), [days]);
  const level = (m: number | null | undefined) => dayLevel(mode, m, quiet, outside ?? 0);
  const live = liveTime(mode, a.m, !!h, snapshot, now);
  return { c, now: live, h, days, level, nowLevel: live == null ? 0 : a.level };
}
