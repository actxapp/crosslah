import { useEffect, useState } from 'react';
import { liveAge } from '../lib/live';
import { useApp } from '../lib/store';

/** A camera still that behaves like a live view: the new frame fades in over the old one once it has loaded,
 * and a tag says how fresh it is ("LIVE · 40s ago", or grey "Last frame 14 min ago" after 10 minutes). */
export function LiveFrame({ src, at, alt = '', style }: { src: string | null | undefined; at: string | null | undefined; alt?: string; style?: React.CSSProperties }) {
  const { t } = useApp();
  const [base, setBase] = useState(src ?? null); // frame on screen
  const [next, setNext] = useState<string | null>(null); // frame fading in
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!src || src === base) return;
    if (!base) setBase(src);
    else setNext(src);
  }, [src]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(id);
  }, []);

  const age = liveAge(at, now);
  const shown = () => { setBase(next); setNext(null); };
  return (
    <div className="live-frame" style={style}>
      {base ? <img src={base} alt={alt} referrerPolicy="no-referrer" /> : <div className="cam-ph">{t.noData}</div>}
      {next ? (
        <img key={next} src={next} alt="" referrerPolicy="no-referrer" className="lf-next"
          onLoad={(e) => { e.currentTarget.classList.add('in'); setTimeout(shown, 450); }}
          onError={() => setNext(null)} />
      ) : null}
      {age ? (
        <span className={`live-tag${age.live ? '' : ' stale'}`}>
          {age.live ? <i aria-hidden="true" /> : null}
          {age.live ? (age.s < 60 ? t.liveSec(age.s) : t.liveMin(age.m)) : t.lastFrame(age.m)}
        </span>
      ) : null}
    </div>
  );
}
