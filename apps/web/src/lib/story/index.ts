// The share pictures' painters, loaded on demand (not needed for the first screen).
import { STORY_FONTS } from './paint';
export { storyModel, storyPng, shareOrSave } from '../storycard';
export { tripModel, tripPng, drawTrip } from '../tripcard';
export { liveModel, livePng, drawLive, aheadMin } from './live';
export { drawLook } from './looks-draw';
export { thumb } from './paint';

/** The faces are in before anything is drawn on screen. */
export async function fontsReady(): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts) await Promise.all(STORY_FONTS.map((x) => document.fonts.load(x).catch(() => [])));
}
