// "Timing your crossing": a slim strip on the board while the phone is timing a crossing. Where it last saw you,
// when, and the minutes so far, on a three-stop line. Read from the phone's own fixes; nothing here is sent.
import { useEffect, useState } from 'react';
import { useApp } from '../lib/store';
import { liveLine } from '../lib/crossing';
import type { LiveTrip } from '../tracker/trip';

const STOPS = ['dep', 'bridge', 'arr'] as const;

export function TripStrip({ live, onShare }: { live: LiveTrip | null; onShare?: () => void }) {
  const { t, lang } = useApp();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!live) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, [live?.start, live?.at]); // eslint-disable-line react-hooks/exhaustive-deps -- a new object each emit; only a new sighting matters
  if (!live) return null;
  const l = liveLine(live, t, lang, Math.max(now, live.at));
  const at = STOPS.indexOf(live.kind);
  const name = (k: (typeof STOPS)[number]) => liveLine({ ...live, kind: k }, t, lang, now).place;
  return (
    <section className="trip-live" aria-labelledby="h-trip-live">
      <h2 id="h-trip-live"><span className="trip-dot" aria-hidden="true" />{t.tripLive}
        {onShare ? <button type="button" className="link-btn trip-share" onClick={onShare}>{t.shareShort}</button> : null}</h2>
      <ol className="trip-stops" aria-hidden="true">
        {STOPS.map((k, i) => {
          const skip = i === 0 && live.from === 'bridge'; // opened on the bridge: the checkpoint before it was not seen
          return <li key={k} className={skip ? 'skip' : i < at ? 'done' : i === at ? 'here' : undefined}><span>{name(k)}{skip ? <small>{t.notSeen}</small> : null}</span></li>;
        })}
      </ol>
      <p className="trip-seen">{t.tripLiveSeen(l.place, l.time, l.min)}</p>
      <p className="trip-hint">{t.tripLiveHint}</p>
    </section>
  );
}
