// The places and routes files (network.json, routes.json) rarely change, so the phone keeps them and downloads them
// again only when they were edited: the live data names the published version each minute (snapshot.net).

/** A version is asked for this many times at most: the edge may serve the old file for a minute after an edit. */
const MAX_TRIES = 5;

/** Whether to fetch a list now. `net`: the published version; `answered`: the live data has loaded this visit;
 *  `tries`: how often this version was already asked for. */
export function listStale({ doc, net, answered, tries }: { doc: { v: string } | null; net: string | undefined; answered: boolean; tries: number }): boolean {
  if (!doc) return true;
  if (net) return doc.v !== net && tries < MAX_TRIES;
  return answered && tries === 0; // no version from the server: once a visit
}

/** The copy saved on this phone, if this same build of the app saved it (another build may expect another shape). */
export function keptList<V>(saved: unknown, build: string): V | null {
  const s = saved as { b?: string; d?: V } | null;
  return s && typeof s === 'object' && s.b === build && s.d ? s.d : null;
}

export const listPath = (path: string, net: string | undefined) => (net ? `${path}?v=${encodeURIComponent(net)}` : path);

/** Runs `run` once, `ms` after the latest call: however many ask, one is waiting. */
export function oneTimer(run: () => void, ms: number): () => void {
  let id: ReturnType<typeof setTimeout> | undefined;
  return () => { clearTimeout(id); id = setTimeout(run, ms); };
}
