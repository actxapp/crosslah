// One in-flight or recent fetch per key, shared by every component that asks.
// Stops the same history file being requested once per card.
const memo = new Map<string, { at: number; p: Promise<unknown> }>();

export function shared<T>(key: string, ttlMs: number, fetcher: () => Promise<T>, now = Date.now()): Promise<T> {
  const hit = memo.get(key);
  if (hit && now - hit.at < ttlMs) return hit.p as Promise<T>;
  const p = fetcher();
  memo.set(key, { at: now, p });
  p.catch(() => { if (memo.get(key)?.p === p) memo.delete(key); });
  return p;
}

/** The promise's value, or a rejection with "timeout" after ms: for steps that may never answer (a Turnstile challenge). */
export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((res, rej) => {
    const id = setTimeout(() => rej(new Error('timeout')), ms);
    p.then((v) => { clearTimeout(id); res(v); }, (e) => { clearTimeout(id); rej(e); });
  });
}
