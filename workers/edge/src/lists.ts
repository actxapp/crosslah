// The lists that rarely change (places, stops, routes, trip options, cameras, and the settings published with them) are
// cached by version. The database gives them a new version on every edit (list_versions.sql) and puts it in the
// minute's snapshot, so nobody has to ask for it: the Worker publishes the files again, and open pages, which see the
// version in /data/live.json, fetch them again.

/** From the snapshot just built: the version of the published lists, and the newer one that waits (null: none). */
export function listVersions(snapshot: string): { live: string | null; next: string | null } {
  try {
    const j = JSON.parse(snapshot) as { net?: string | null; net_next?: string | null };
    return { live: j.net ?? null, next: j.net_next ?? null };
  } catch { return { live: null, next: null }; }
}

/** Keeps the last value `load` gave, in this isolate's memory, for as long as the version stays the same. With no
 *  version (the snapshot failed) it always loads. */
export function versioned<T>(load: () => Promise<T>): (version: string | null) => Promise<T> {
  let kept: { version: string; value: T } | null = null;
  return async (version) => {
    if (version && kept?.version === version) return kept.value;
    const value = await load();
    kept = version ? { version, value } : null;
    return value;
  };
}

/** The version inside a published list file. */
export function docVersion(body: string): string | null {
  try { return (JSON.parse(body) as { v?: string }).v ?? null; } catch { return null; }
}

const REREAD_MS = 60_000;
/** Whether an edge copy of a list must be read from storage again although it has not run out: the page asks for a
 *  version it does not hold. At most once a minute, so made-up versions do not send every request to storage. */
export function reread(copy: Headers, asked: string | null, now: number): boolean {
  if (!asked || copy.get('x-list-version') === asked) return false;
  return now - Number(copy.get('x-read-at') ?? 0) >= REREAD_MS;
}
