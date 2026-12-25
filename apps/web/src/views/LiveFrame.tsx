import { useEffect, useRef, useState } from 'react';
import { bestShot, nextShot, type Shot } from '../lib/cameras';
import { liveAge } from '../lib/live';
import { FRAME_SIZE, useNear } from '../lib/near';
import { useApp } from '../lib/store';

/** A camera still that behaves like a live view: the new frame fades in over the old one once it has loaded,
 * and a tag says how fresh it is ("LIVE · 40s ago", or grey "Last frame 14 min ago" after 10 minutes).
 * If a frame will not load (the feed was busy, or a short-lived link expired), the last good frame stays,
 * or the newest saved frame (`fallback`) is shown with its own age.
 * A picture is fetched only while its box is near the screen (its room is kept either way); one scrolled away keeps the
 * frame it has and gets the newest on the way back. `eager` is for one that opens on screen. */
export function LiveFrame({ src, at, fallback, alt = '', style, eager = false }: {
  src: string | null | undefined; at: string | null | undefined; fallback?: Shot | null; alt?: string; style?: React.CSSProperties; eager?: boolean;
}) {
  const { t, cameras, snapshot, dataDown } = useApp();
  const box = useRef<HTMLDivElement>(null);
  const near = useNear(box, eager);
  const failed = useRef(new Set<string>()); // images that would not load: not tried again
  const pick = () => bestShot(src ? { image: src, at: at ?? null } : null, fallback, failed.current);
  const [base, setBase] = useState<Shot | null>(eager ? pick : null); // on screen
  const [next, setNext] = useState<Shot | null>(null); // fading in
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const want = near ? nextShot(base, pick()) : null;
    if (!want) return;
    if (!base) setBase(want);
    else setNext(want);
  }, [near, src, fallback?.image]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(id);
  }, []);

  const age = liveAge(base?.at, now);
  const none = near && (cameras || snapshot || dataDown) && !pick(); // not said while the data is still on its way
  const shown = () => { setBase(next); setNext(null); };
  const baseFailed = () => { if (base) failed.current.add(base.image); setBase(pick()); };
  return (
    <div ref={box} className="live-frame" style={style}>
      {base ? <img key={base.image} {...FRAME_SIZE} src={base.image} alt={alt} referrerPolicy="no-referrer" onError={baseFailed} /> : <div className="cam-ph">{none ? t.noData : null}</div>}
      {next ? (
        <img key={next.image} {...FRAME_SIZE} src={next.image} alt="" referrerPolicy="no-referrer" className="lf-next"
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
