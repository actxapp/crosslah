// The data behind "after you cross" (v1.9.0). While the owner's switch is off, or nothing was ever published, there is none
// and every page stays as it was. The last copy is kept on the phone: many people have no data just past the checkpoint.
import { useMemo } from 'react';
import { useApp, usePolled } from '../lib/store';
import { inDate, type OnwardDoc, type OnwardLive, type Ride, type Trouble, type Way } from '../lib/onward';
import { troubleFinder } from '../lib/trouble';

/** undefined: not known yet (first visit, before the first answer) */
export function useOnwardDoc(): OnwardDoc | null | undefined {
  const { now } = useApp(), hour = Math.floor(now / 3600_000) * 3600_000;
  const [doc, , asked] = usePolled<OnwardDoc>('onward.json', 600_000);
  const good = useMemo(() => (doc?.v === 1 && !doc.off && Array.isArray(doc.ways) && doc.ways.length ? inDate(doc, hour) : null), [doc, hour]);
  return !doc && !asked ? undefined : good;
}

export type Onward = { doc: OnwardDoc; live: OnwardLive | null; /** the minute looked at */ now: number; find: (w: Way, r: Ride | null) => Trouble[]; worst: (w: Way, r: Ride | null) => Trouble | null };
/** With the live buses, the owner's notice and the warnings: asked every minute, so only where the next bus is shown. */
export function useOnward(doc: OnwardDoc): Onward {
  const { now: clock, advisories } = useApp();
  const [live] = usePolled<OnwardLive>('onward-live.json', 60_000);
  const now = Math.floor(clock / 60_000) * 60_000;
  return useMemo(() => {
    const find = troubleFinder(doc, live, advisories, now);
    return { doc, live, now, find, worst: (w, r) => find(w, r)[0] ?? null };
  }, [doc, live, advisories, now]);
}
