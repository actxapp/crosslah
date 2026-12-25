import type { AdvisoriesDoc } from './types';

type Notice = AdvisoriesDoc['notices'][number];
const RECENT_MS = 3 * 3600_000;
/** LTA's and PUB's notices of the last 3 hours, newest first: the ones worth a sign on the closed "Before you go". */
export function recentNotices(list: Notice[] | undefined, now: number): Notice[] {
  return (list ?? []).filter((x) => now - Date.parse(x.at) < RECENT_MS).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
