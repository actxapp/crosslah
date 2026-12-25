import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useApp } from '../lib/store';
import { TAB_ORDER, litTab, type Tab } from '../lib/nav';

const TABS: Record<Tab, ['tabNow' | 'plan' | 'map' | 'cameras' | 'settings', string]> = {
  // calendar with a trend line crossing its open corner: planning and trends live together
  '#/plan': ['plan', 'M10 20H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3M3 10h16M7 3v4M15 3v4M12 20l3.5-3.5 2.5 2 4-5M19 13.5h3v3'],
  '#/map': ['map', 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14'],
  '#/': ['tabNow', 'M4 11l8-6 8 6v8h-5v-5H9v5H4z'],
  '#/cameras': ['cameras', 'M4 7h3l2-2h6l2 2h3v12H4z M12 10a3 3 0 1 0 0 6 3 3 0 0 0 0-6'],
  // sliders: settings, feedback and the about pages
  '#/settings': ['settings', 'M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4'],
};

/** A tap on the tab you are on goes back to the top of the page. */
const toTop = () => window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });

/** The floating glass bar: Now raised in the middle, and a soft capsule that glides to the lit side tab. */
export default function TabBar({ hash }: { hash: string }) {
  const { t } = useApp();
  const lit = litTab(hash);
  const nav = useRef<HTMLElement>(null);
  const [pill, setPill] = useState<{ x: number; w: number; on: boolean }>({ x: 0, w: 0, on: false });
  // glide only after the first placement, so the capsule does not fly in from the left on load
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => {
    // on Now (or a page with no tab) the capsule waits, hidden, under the Now button, so it grows out from the middle
    const place = () => {
      const on = !!lit && lit !== '#/';
      const a = nav.current?.querySelector<HTMLElement>(`a[href="${on ? lit : '#/'}"]`);
      if (a) setPill({ x: a.offsetLeft, w: a.offsetWidth, on });
    };
    place();
    // the bar's own size, not only the window's: a scrollbar coming or going changes it too
    const ro = typeof ResizeObserver === 'function' && nav.current ? new ResizeObserver(place) : null;
    if (ro && nav.current) ro.observe(nav.current); else addEventListener('resize', place);
    return () => { if (ro) ro.disconnect(); else removeEventListener('resize', place); };
  }, [lit]);
  useEffect(() => { const id = requestAnimationFrame(() => setReady(true)); return () => cancelAnimationFrame(id); }, []);
  return (
    <nav ref={nav} className={`tabs glass${ready ? ' ready' : ''}`} aria-label="Main">
      <span className="tab-pill" aria-hidden="true" style={{ transform: `translateX(${pill.x}px)`, width: pill.w, opacity: pill.on ? 1 : 0 }} />
      {TAB_ORDER.map((href) => {
        const [key, d] = TABS[href];
        return (
          <a key={href} href={href} onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // a new tab or window
            if (href === (hash || '#/')) { e.preventDefault(); toTop(); }
            else if (href === lit) setTimeout(toTop, 60); // Trends to Trip: same tab, so to the top once Trip is there
          }} className={href === '#/' ? 'tab-now' : undefined} aria-current={lit === href ? 'page' : undefined}>
            <span className="tab-ico"><svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg></span>
            <span className="tab-label">{t[key]}</span>
          </a>
        );
      })}
    </nav>
  );
}
