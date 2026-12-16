import { useEffect, useState } from 'react';
import type { Crossing, Direction } from './types';
import { turnstileToken } from '../tracker/sharing';

export type TomTom = { minutes: number; delay: number; at: string };

// A 10-minute pass from our Worker, given after the (usually invisible) Turnstile check; kept in memory only.
let pass: { p: Promise<string | null>; exp: number } | null = null;
function getPass(renew = false): Promise<string | null> {
  if (!renew && pass && pass.exp - Date.now() > 30_000) return pass.p;
  const p = turnstileToken()
    .then((turnstile) => fetch('/traffic/pass', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ turnstile }) }))
    .then((r) => (r.ok ? (r.json() as Promise<{ pass: string; expires_at: number }>) : null))
    .then((j) => { if (j && pass) pass.exp = j.expires_at; return j?.pass ?? null; })
    .catch(() => null);
  pass = { p, exp: Date.now() + 9 * 60_000 };
  p.then((v) => { if (!v && pass?.p === p) pass = null; });
  return p;
}

async function call(trip: string, signal: AbortSignal, renew = false): Promise<TomTom | null> {
  const p = await getPass(renew);
  if (!p || signal.aborted) return null;
  const r = await fetch(`/traffic/tomtom?trip=${trip}`, { signal, cache: 'no-store', headers: { 'x-traffic-pass': p } });
  if (r.status === 401 && !renew) return call(trip, signal, true); // pass expired or Worker restarted: one fresh try
  const j = r.ok ? await r.json() : null;
  return j && typeof j.minutes === 'number' ? j : null;
}

/** One live TomTom call per visit (per crossing + direction), through our Worker. Held only while shown, never stored. */
export function useTomTom(c: Crossing, d: Direction, on = true, nonce = 0): TomTom | null {
  const [v, setV] = useState<TomTom | null>(null);
  useEffect(() => {
    setV(null);
    if (!on) return;
    const ctl = new AbortController();
    call(`${c}_${d}`, ctl.signal).then((x) => { if (!ctl.signal.aborted) setV(x); }, () => {});
    return () => ctl.abort();
  }, [c, d, on, nonce]);
  return v;
}
