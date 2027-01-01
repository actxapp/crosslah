// Where each look's own file comes from. Strait (what everyone sees first) and Classic (the fallback) are in the first
// download; the others, with their fonts, come when chosen.
import { readLook, type LookId } from '../lib/looks';
import { opening } from './load';
import type { Pieces } from './types';
import strait from './strait';

const HERE: Partial<Record<LookId, Pieces>> = { strait, classic: {} };
const FILES: Partial<Record<LookId, () => Promise<{ default: Pieces }>>> = {
  gantry: () => import('./gantry'),
  answer: () => import('./answer'),
  passport: () => import('./passport'),
  shophouse: () => import('./shophouse'),
  dial: () => import('./dial'),
};

export const loadLook = (id: LookId): Promise<Pieces> => {
  const here = HERE[id];
  if (here) return Promise.resolve(here);
  return FILES[id]!().then((m) => (HERE[id] = m.default));
};

export type LookNow = { look: LookId; pieces: Pieces };
/** The look this visit starts with: null while its file is on the way (see `lookLater`). */
export function lookAtOnce(): LookNow | null {
  const look = document.documentElement.dataset.look as LookId;
  return HERE[look] ? { look, pieces: HERE[look]! } : null;
}
/** the opening screen waits this long for a look's file, then Classic is shown for this visit */
const WAIT_MS = 2000;
export const lookLater = (): Promise<LookNow> => {
  const look = document.documentElement.dataset.look as LookId;
  return opening(readLook(look) ?? 'classic', () => loadLook(look), {}, WAIT_MS);
};
