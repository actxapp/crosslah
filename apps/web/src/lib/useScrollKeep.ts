import { useEffect, useLayoutEffect, useRef } from 'react';
import { ScrollKeep } from './scrollkeep';

const stampOf = () => { const k = (history.state as { k?: unknown } | null)?.k; return typeof k === 'number' ? k : null; };

/** Opens a new page at the top and a page reached by Back or Forward where you left it. `page` is the page key: moving
 *  between Trip and Trends inside Plan is not a new page, so it keeps the place on screen. */
export function useScrollKeep(hash: string, page: string) {
  const keep = useRef(new ScrollKeep()), last = useRef<string | null>(null), quiet = useRef(false);
  useEffect(() => {
    try { history.scrollRestoration = 'manual'; } catch { /* not offered: the browser's own way */ }
    const on = () => { if (!quiet.current) keep.current.save(window.scrollY); };
    addEventListener('scroll', on, { passive: true });
    return () => removeEventListener('scroll', on);
  }, []);
  useLayoutEffect(() => {
    const at = keep.current.arrive(stampOf());
    if (stampOf() !== at.id) history.replaceState({ ...(history.state as object | null), k: at.id }, '');
    const first = last.current === null, same = last.current === page;
    last.current = page;
    if (first) return;
    if (at.fresh && same) { keep.current.save(window.scrollY); return; }
    window.scrollTo(0, at.y);
    if (at.y < 1) return;
    // the page may still be fetched or filled: hold the place while it settles (at least 0.4 s, up to 1.5 s until it is
    // long enough), or until the visitor moves it
    quiet.current = true;
    const t0 = performance.now();
    let raf = 0;
    const moves = ['touchstart', 'wheel', 'keydown', 'pointerdown', 'mousedown'] as const;
    const stop = () => { cancelAnimationFrame(raf); quiet.current = false; moves.forEach((m) => removeEventListener(m, stop)); };
    const step = () => {
      window.scrollTo(0, at.y);
      const ran = performance.now() - t0;
      if (ran > 1500 || (ran > 400 && Math.abs(window.scrollY - at.y) < 2)) stop(); else raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    moves.forEach((m) => addEventListener(m, stop, { passive: true }));
    return stop;
  }, [hash]); // eslint-disable-line react-hooks/exhaustive-deps -- page follows hash
}
