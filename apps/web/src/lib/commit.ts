// Build-time only (vite.config.ts): the short commit hash shown next to the version.
const HASH = /^[0-9a-f]{7,64}$/i;

/** First value that is a real git hash (build services sometimes pass a branch name), else what git says, else
 *  'unknown'. Always 7 characters when found. */
export function pickCommit(candidates: (string | undefined)[], git: () => string | null): string {
  for (const c of candidates) if (c && HASH.test(c.trim())) return c.trim().slice(0, 7).toLowerCase();
  const g = git()?.trim();
  return g && HASH.test(g) ? g.slice(0, 7).toLowerCase() : 'unknown';
}
