import { useEffect, useRef, useState } from 'react';
import type { Crossing, Direction } from './types';
import { turnstileToken } from '../tracker/sharing';
import { inFlight } from './once';

/** minutes and delay for this visitor's trip; parts: the delay by where TomTom sees it (road, checkpoints, bridge) */
export type TomTom = { minutes: number; delay: number; at: string; parts?: Partial<Record<'road' | 'sg' | 'bridge' | 'jb', number>> };

// A 10-minute pass from our Worker, given after the (usually invisible) Turnstile check; kept in memory only.
let pass: { p: Promise<string | null>; exp: number } | null = null;
export function getPass(renew = false): Promise<string | null> {
  if (!renew && pass && pass.exp - Date.now() > 30_000) return pass.p;
  const p = turnstileToken('traffic')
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

/** TomTom readings this old are not used in an estimate any more */
export const TT_FRESH_MS = 10 * 60_000;

type Asked = { key: string; nonce: number; tick: number; at: number };
/** Whether to ask TomTom now. Switching to bus or walk and back, within 10 minutes and for the same trip, keeps the
 *  reading already on screen instead of asking again: the daily cap is shared by every visitor. */
export function ttDue(last: Asked | null, key: string, nonce: number, tick: number, now: number): boolean {
  return !last || last.key !== key || last.nonce !== nonce || last.tick !== tick || now - last.at >= TT_FRESH_MS - 60_000;
}

/** A live TomTom reading for one crossing + direction for this visitor, through our Worker; read again every 10 minutes
 *  while the page is shown. Never cached: only a call already in flight is shared, so two cards do not make two calls. */
export function useTomTom(c: Crossing, d: Direction, on = true, nonce = 0): TomTom | null {
  const [v, setV] = useState<TomTom | null>(null);
  const [tick, setTick] = useState(0);
  const lastAt = useRef(0);
  const asked = useRef<Asked | null>(null);
  // a new trip starts blank; a refresh of the same trip keeps the last reading on screen until the new one lands
  useEffect(() => { setV(null); }, [c, d]);
  useEffect(() => {
    if (!on) return;
    // checked each minute, so a tab coming back after a while refreshes soon, and a new trip restarts the 10 minutes
    const due = () => { if (document.visibilityState === 'visible' && Date.now() - lastAt.current >= TT_FRESH_MS - 60_000) setTick((x) => x + 1); };
    const id = setInterval(due, 60_000);
    document.addEventListener('visibilitychange', due);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', due); };
  }, [on]);
  useEffect(() => {
    if (!on) return;
    let live = true;
    const key = `${c}_${d}`;
    if (!ttDue(asked.current, key, nonce, tick, Date.now())) return;
    asked.current = { key, nonce, tick, at: Date.now() };
    lastAt.current = Date.now();
    const p = inFlight(`tomtom/${key}`, () => call(key, new AbortController().signal)).catch(() => null);
    let got = false;
    p.then((x) => { got = true; if (live) setV(x); });
    // left before the answer came: it is dropped, so the next turn on must ask again
    return () => { live = false; if (!got) asked.current = null; };
  }, [c, d, on, nonce, tick]);
  return v;
}
