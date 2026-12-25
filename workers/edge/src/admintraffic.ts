// Live check for the admin dashboard (v1.6.5): crosslah's car time for each headline trip next to TomTom's live time,
// on demand only. Reached through a Worker-to-Worker binding from crosslah-admin (no public route). TomTom terms
// (clause 11.4): the TomTom result goes straight back to the one person who asked and is never stored or cached; each
// call counts against the same daily cap as the app.
import { driveInputs, type LtaDocs } from '../../../apps/web/src/lib/ltaanswer';
import { estimateDrive } from '../../../apps/web/src/lib/drive';
import { TRIPS } from './answers';
import { parseSummary, type Part } from './tomtom';

export type Stages = Record<Part, number>;
export type TripCheck = {
  trip: string;
  /** crosslah's car minutes on LTA-side data (what the board shows before a visitor's own TomTom reading), by part */
  crosslah: { minutes: number; parts: Stages } | null;
  /** TomTom's live drive over the same trip, its delay over free flow, and that delay by part; or why there is none */
  tomtom: { minutes: number; delay: number; parts: Stages | null } | { error: 'cap' | 'unavailable' | 'no_key' };
};
export type CompareResult = { at: string; trips: TripCheck[] };

export type CompareDeps = {
  /** the published docs, as the app reads them, and each trip's history doc */
  docs: () => Promise<{ docs: Omit<LtaDocs, 'history'>; history: Record<string, LtaDocs['history']> }>;
  /** false when the TomTom key is not set */
  hasKey: boolean;
  /** one call against the daily cap; false when it is used up */
  take: () => Promise<boolean>;
  /** TomTom's route JSON for one trip, or null on any failure */
  route: (trip: string) => Promise<unknown | null>;
  now: number;
};

const r1 = (x: number) => Math.round(x * 10) / 10;

export async function compareTrips(d: CompareDeps): Promise<CompareResult> {
  const { docs, history } = await d.docs();
  const trips = await Promise.all(TRIPS.map(async ([c, dir]): Promise<TripCheck> => {
    const trip = `${c}_${dir}`;
    const h = history[trip] ?? null;
    let crosslah: TripCheck['crosslah'] = null;
    if (h && docs.snapshot) {
      const e = estimateDrive(driveInputs({ ...docs, history: h }, c, dir, 'car', d.now));
      crosslah = { minutes: Math.max(1, Math.round(e.road + e.checkpoints)), parts: { road: r1(e.road), sg: r1(e.stages.sg), bridge: r1(e.stages.bridge), jb: r1(e.stages.jb) } };
    }
    if (!d.hasKey) return { trip, crosslah, tomtom: { error: 'no_key' } };
    // a failed counter call is this trip's problem only: the others may already have spent theirs
    const ok = await d.take().catch(() => null);
    if (ok === null) return { trip, crosslah, tomtom: { error: 'unavailable' } };
    if (!ok) return { trip, crosslah, tomtom: { error: 'cap' } };
    const j = await d.route(trip).catch(() => null);
    const s = j ? parseSummary(j, trip) : null;
    if (!s) return { trip, crosslah, tomtom: { error: 'unavailable' } };
    return { trip, crosslah, tomtom: { minutes: s.minutes, delay: s.delay, parts: s.parts ?? null } };
  }));
  return { at: new Date(d.now).toISOString(), trips };
}
