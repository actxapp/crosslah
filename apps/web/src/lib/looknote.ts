// "crosslah! has a new look." (v2.0.0): one line under the header for people who used crosslah! before the looks came.
// It goes when any of it is tapped, or after three visits. New visitors never see it.
const KEY = 'bp.lookNote';
const VISITS = 3;

/** anything an earlier version left on this phone */
export const usedBefore = (s: Record<string, string | null | undefined>) => s['bp.dirHint'] != null || s['bp.cache.live.json'] != null || s['bp.cache.snapshot.json'] != null;
/** `seen`: null before the first visit with looks, then the number of visits it was shown, "done" after a tap, "new" for a
 *  visitor who came after the looks did */
export const noteDue = ({ used, seen, look }: { used: boolean; seen: string | null; look: string | null }) =>
  used && !look && seen !== 'done' && seen !== 'new' && (Number(seen) || 0) < VISITS;

/** Asked once, before the app writes anything to the phone (main.tsx). */
export function noteAtOpen(): boolean {
  try {
    const get = (k: string) => localStorage.getItem(k), seen = get(KEY);
    const used = usedBefore({ 'bp.dirHint': get('bp.dirHint'), 'bp.cache.live.json': get('bp.cache.live.json'), 'bp.cache.snapshot.json': get('bp.cache.snapshot.json') });
    const due = noteDue({ used, seen, look: get('bp.look') });
    if (due) localStorage.setItem(KEY, String((Number(seen) || 0) + 1));
    else if (seen == null && !used) localStorage.setItem(KEY, 'new');
    return due;
  } catch { return false; } // private mode: nobody to tell
}
export const noteDone = () => { try { localStorage.setItem(KEY, 'done'); } catch { /* private mode */ } };
