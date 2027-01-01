// "Your crossing": the Home card after a shared crossing, and the recent list on Now. Read from the phone only
// (tracker/trip.ts); loaded on demand, and only when the phone has kept a crossing.
import { useMemo, useState } from 'react';
import { lsGet, lsSet, useApp } from '../lib/store';
import { crossingRows, tripWhen } from '../lib/crossing';
import { CROSSING_WORDS } from '../lib/i18n-crossing';
import { loadTrips, milestone, tripCount, type Trip } from '../tracker/trip';
import type { SharePick } from './sheet';
import { SHARE_WORDS } from '../lib/i18n-share';
import { phone } from '../lib/phone';

const SHOW_MS = 6 * 3600_000;

/** "Share picture" for a crossing: opens the share sheet on it */
function ShareTrip({ trip, onSharePic }: { trip: Trip; onSharePic?: (p: SharePick) => void }) {
  const { lang } = useApp();
  const sw = SHARE_WORDS[lang];
  if (!onSharePic) return null;
  return (
    <button type="button" className="btn comm-btn xing-share" onClick={() => onSharePic({ mode: 'trip', trip })}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="2.5" width="14" height="19" rx="2.5" /><path d="M8.5 7h7M8.5 11h7M8.5 15h4" /></svg>
      {sw.sharePicture}
    </button>
  );
}

function Stages({ trip }: { trip: Trip }) {
  const { t, lang } = useApp();
  const cw = CROSSING_WORDS[lang];
  const rows = crossingRows(trip, t, cw);
  return (
    <ol className="xing-stages">
      {rows.map((r) => (
        <li key={r.kind} className={`xing-${r.kind}${r.est ? ' xing-est' : ''}`}>
          <span className="xing-label">{r.label}</span>
          <b>{r.est ? cw.about(r.min, t.min) : `${r.min} ${t.min}`}</b>
          <i aria-hidden="true" style={{ width: `${Math.max(4, Math.round((100 * r.min) / Math.max(1, trip.total)))}%` }} />
        </li>
      ))}
    </ol>
  );
}

/** the latest crossing, at the top of Home, until closed or 6 hours after it ended */
export function CrossingCard({ version, onSharePic }: { version: number; onSharePic?: (p: SharePick) => void }) {
  const { t, lang } = useApp();
  const cw = CROSSING_WORDS[lang];
  const [closed, setClosed] = useState(() => lsGet<string | null>('bp.tripSeen', null));
  const { trip, count } = useMemo(() => {
    const all = loadTrips(phone, Date.now());
    return { trip: all[all.length - 1] ?? null, count: tripCount(phone) };
  }, [version]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!trip || trip.id === closed || Date.now() - trip.end > SHOW_MS) return null;
  const w = tripWhen(trip, lang);
  const ms = milestone(count);
  const close = () => { lsSet('bp.tripSeen', trip.id); setClosed(trip.id); };
  return (
    <section className="xing" aria-labelledby="h-xing">
      <div className="xing-head">
        <h2 id="h-xing" className="section-h">{cw.yourCrossing}</h2>
        <button type="button" className="icon-btn" onClick={close} aria-label={t.installClose}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </div>
      <p className="xing-sub">{t[trip.dir]} · {trip.from === 'bridge' ? cw.fromBridge(t[trip.crossing]) : t[trip.crossing]} · {w.day}, {w.from}–{w.to}</p>
      <p className="xing-total">{trip.estimated ? <span className="xing-about">{cw.aboutWord} </span> : null}<strong>{trip.total}</strong> {t.min}</p>
      <Stages trip={trip} />
      {trip.estimated ? <p className="muted small">{cw.estNote(crossingRows(trip, t, cw).at(-1)!.label)}</p> : null}
      {ms ? <p className="xing-ms">{ms === 1 ? cw.ms1 : cw.msN(ms)}</p> : null}
      <p className="muted small">{trip.counted ? cw.countedYes : cw.countedNo}</p>
      <ShareTrip trip={trip} onSharePic={onSharePic} />
    </section>
  );
}

/** Now: the crossings this phone kept (48 hours) and how many it has shared */
export function CrossingList({ version, onSharePic }: { version: number; onSharePic?: (p: SharePick) => void }) {
  const { t, lang } = useApp();
  const cw = CROSSING_WORDS[lang];
  const { trips, count } = useMemo(() => ({ trips: loadTrips(phone, Date.now()).reverse(), count: tripCount(phone) }), [version]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!count && !trips.length) return null;
  return (
    <section className="comm xing-list" aria-labelledby="h-xings">
      <h2 id="h-xings" className="section-h">{cw.yourCrossings}</h2>
      {count ? <p className="xing-count">{cw.sharedCount(count)}</p> : null}
      {trips.length ? (
        <ul>
          {trips.map((tr) => {
            const w = tripWhen(tr, lang);
            return (
              <li key={tr.id}>
                <details>
                  <summary><span>{t[tr.dir]} · {tr.from === 'bridge' ? cw.fromBridge(t[tr.crossing]) : t[tr.crossing]}<small>{w.day}, {w.from}</small></span><b>{tr.estimated ? cw.about(tr.total, t.min) : `${tr.total} ${t.min}`}</b></summary>
                  <Stages trip={tr} />
                  <ShareTrip trip={tr} onSharePic={onSharePic} />
                </details>
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
