// This phone's own position for the pin on the Map (v1.7.0). Set by location sharing with each reading it already takes,
// cleared when sharing pauses or the page is hidden. Held in memory only: never stored, never sent, never in the shared
// status that other parts of the app read.
export type Here = { lat: number; lng: number; /** metres */ acc: number };

let here: Here | null = null;
const subs = new Set<() => void>();
export const getHere = () => here;
export function setHere(h: Here | null) {
  if (here === h) return;
  here = h;
  for (const f of subs) f();
}
export function onHere(f: () => void): () => void {
  subs.add(f);
  return () => { subs.delete(f); };
}

/** The accuracy circle as a closed ring of [lng, lat]. */
export function ring(h: Here, n = 48): [number, number][] {
  const dLat = h.acc / 111_320, dLng = dLat / Math.cos((h.lat * Math.PI) / 180);
  const pts = Array.from({ length: n }, (_, i): [number, number] => { const a = (i / n) * 2 * Math.PI; return [h.lng + dLng * Math.sin(a), h.lat + dLat * Math.cos(a)]; });
  return [...pts, pts[0]!];
}
