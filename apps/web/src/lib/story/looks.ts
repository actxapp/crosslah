// v1.6.8: the share picture's looks, and which one the sheet opens on.
import type { FestId } from '../festive';

export type LookId = 'classic' | 'night' | 'strait' | 'big' | 'flap' | 'kopi' | 'stamp' | 'festive';
export const LOOKS: LookId[] = ['classic', 'night', 'strait', 'big', 'flap', 'kopi', 'stamp'];
export const LOOK_KEY = 'bp.shareLook';

/** The looks to pick from: the festive one first while a festival's window is on. */
export function lookList(fest: FestId | null): LookId[] {
  return fest ? ['festive', ...LOOKS] : [...LOOKS];
}

/** Festive inside its window; else the look this phone last used; else Classic (light) or Night (dark). */
export function defaultLook(fest: FestId | null, saved: unknown, theme: 'light' | 'dark', list: LookId[] = LOOKS): LookId {
  if (fest) return 'festive';
  if (typeof saved === 'string' && saved !== 'festive' && (list as string[]).includes(saved)) return saved as LookId;
  return theme === 'dark' ? 'night' : 'classic';
}
