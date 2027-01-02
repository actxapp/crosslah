// v2.2.0: one way to write a time everywhere. A queue that goes on past the road we can see makes it "114+": at least that long.
type Time = { m: number | null; open?: boolean };
export const timeText = (a: Time): string => (a.m == null ? '–' : `${a.m}${a.open ? '+' : ''}`);
export const spanText = (a: { lo: number | null; hi: number | null; open?: boolean }): string => `${a.lo}–${a.hi}${a.open ? '+' : ''}`;
/** the class for its size: most places have room for two large signs, so three are smaller (`long`) and "114+" smaller still */
export const sizeOf = (a: Time): '' | 'long' | 'long x4' => { const n = timeText(a).length; return n > 3 ? 'long x4' : n > 2 ? 'long' : ''; };
/** Whether the gap between two times may be said: the slower one may take longer still, the quicker one may not; and "about the
 *  same" (up to `same` minutes apart) needs both as they are. */
export function gapHolds(a: { m: number; open?: boolean }, b: { m: number; open?: boolean }, same: number): boolean {
  return Math.abs(a.m - b.m) <= same ? !a.open && !b.open : !(a.m < b.m ? a : b).open;
}
