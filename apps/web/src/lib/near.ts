import { useEffect, useState, type RefObject } from 'react';

/** Load a camera picture once its box is about one card from the screen: 300px down the page, 200px along a sideways
 *  row (browsers without scrollMargin load the next one as it slides in). The browser's own loading="lazy" starts
 *  1,250px to 2,500px early, which on a phone is every picture we have. */
export const AHEAD: IntersectionObserverInit & { scrollMargin?: string } = { rootMargin: '300px 0px', scrollMargin: '0px 200px' };

/** The cameras' pictures, all 1920 by 1080: given to every <img>, so its room is known before it loads. */
export const FRAME_SIZE = { width: 1920, height: 1080 } as const;

/** Tells `say` when a box comes near the screen and when it leaves. A browser that cannot watch counts as always near. */
export function watchNear(el: Element, say: (near: boolean) => void): () => void {
  if (typeof IntersectionObserver === 'undefined') { say(true); return () => {}; }
  const o = new IntersectionObserver((seen) => say(seen[seen.length - 1].isIntersecting), AHEAD);
  o.observe(el);
  return () => o.disconnect();
}

/** Whether a box is near the screen now. `always` is for one that opens on screen (the camera viewer). */
export function useNear(ref: RefObject<Element | null>, always = false): boolean {
  const [near, setNear] = useState(always);
  useEffect(() => (always || !ref.current ? undefined : watchNear(ref.current, setNear)), [ref, always]);
  return near;
}
