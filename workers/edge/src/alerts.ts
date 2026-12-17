// LTA traffic incidents near the checkpoints, kept for a day so the app can show "Open now" and "Earlier today".
// LTA open data (Singapore Open Data Licence). Only the type, LTA's message and the checkpoint are kept, never coordinates.

export type Incident = { crossing: string; type: string; message: string };
export type Alert = Incident & { first: string; last: string; closed: string | null };

const KEEP_MS = 24 * 3600_000;
const MAX = 40;
const key = (a: Incident) => `${a.crossing}|${a.type}|${a.message}`;

/** The day's alerts after LTA's latest list: new ones open, missing ones closed, closed ones older than 24 h dropped. */
export function mergeAlerts(prev: Alert[], now: Incident[], at: number): Alert[] {
  const iso = new Date(at).toISOString();
  const seen = new Map(now.map((i) => [key(i), i]));
  const out: Alert[] = [];
  for (const a of prev) {
    const k = key(a);
    if (seen.has(k)) { out.push({ ...a, last: iso, closed: null }); seen.delete(k); }
    else if (a.closed) { if (at - Date.parse(a.closed) <= KEEP_MS) out.push(a); }
    else out.push({ ...a, closed: iso });
  }
  for (const i of seen.values()) out.push({ crossing: i.crossing, type: i.type, message: i.message, first: iso, last: iso, closed: null });
  out.sort((a, b) => (a.closed ? 1 : 0) - (b.closed ? 1 : 0) || b.first.localeCompare(a.first));
  return out.slice(0, MAX);
}
