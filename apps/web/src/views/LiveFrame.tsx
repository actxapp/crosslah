import { useEffect, useRef, useState } from 'react';
import type { Shot } from '../lib/cameras';
import { liveAge } from '../lib/live';
import { useApp } from '../lib/store';

/** A camera still that behaves like a live view: the new frame fades in over the old one once it has loaded,
 * and a tag says how fresh it is ("LIVE · 40s ago", or grey "Last frame 14 min ago" after 10 minutes).
 * If a frame will not load (the feed was busy, or a short-lived link expired), the last good frame stays,
 * or the newest saved frame (`fallback`) is shown with its own age. */
export function LiveFrame({ src, at, fallback, alt = '', style }: {
  src: string | null | undefined; at: string | null | undefined; fallback?: Shot | null; alt?: string; style?: React.CSSProperties;
}) {
  const { t } = useApp();
  const failed = useRef(new Set<string>()); // images that would not load: not tried again
  const pick = (): Shot | null => {
    if (src && !failed.current.has(src)) return { image: src, at: at ?? null };
    return fallback && !failed.current.has(fallback.image) ? fallback : null;
  };
  const [base, setBase] = useState<Shot | null>(pick); // on screen
  const [next, setNext] = useState<Shot | null>(null); // fading in
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const want = pick();
    if (!want || want.image === base?.image) return;
    if (!base) setBase(want);
    else setNext(want);
  }, [src, fallback?.image]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(id);
  }, []);

  const age = liveAge(base?.at, now);
  const shown = () => { setBase(next); setNext(null); };
  const baseFailed = () => { if (base) failed.current.add(base.image); setBase(pick()); };
  return (
    <div className="live-frame" style={style}>
      {base ? <img key={base.image} src={base.image} alt={alt} referrerPolicy="no-referrer" onError={baseFailed} /> : <div className="cam-ph">{t.noData}</div>}
      {next ? (
        <img key={next.image} src={next.image} alt="" referrerPolicy="no-referrer" className="lf-next"
          onLoad={(e) => { e.currentTarget.classList.add('in'); setTimeout(shown, 450); }}
          onError={() => { failed.current.add(next.image); setNext(null); }} />
      ) : null}
      {base && age ? (
        <span className={`live-tag${age.live ? '' : ' stale'}`}>
          {age.live ? <i aria-hidden="true" /> : null}
          {age.live ? (age.s < 60 ? t.liveSec(age.s) : t.liveMin(age.m)) : t.lastFrame(age.m)}
        </span>
      ) : null}
    </div>
  );
}
