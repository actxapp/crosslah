import { useState } from 'react';
import { useApp, useTypical } from '../lib/store';
import type { Direction, Route } from '../lib/types';
import { FavButton, Level, Updated } from '../ui';

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** LTA publishes live arrivals only for the routes SBS Transit and SMRT run. */
export const hasLive = (r: Route) => r.operator === 'SBS Transit' || r.operator === 'SMRT';

/** Next ≤3 buses of one service at one stop (LTA Bus Arrival): minutes away + seats / standing / full. */
export function NextBuses({ stop, service, dir }: { stop: string; service: string; dir: Direction }) {
  const { stops, t, now } = useApp();
  const buses = (stops?.next?.[stop]?.[dir]?.[service] ?? [])
    .map(([at, load, gps, , , wab]) => [Math.round((at * 1000 - now) / 60_000), load, gps, wab] as const)
    .filter(([m]) => m >= -1);
  if (!buses.length) return null;
  return (
    <span className="next-buses" aria-label={t.nextBuses}>
      {buses.map(([m, load, gps, wab], i) => (
        <span key={i} className={`nb load-${load}`} title={t.load[load]}>
          {gps ? '' : '~'}{t.inMin(Math.max(0, m))}<i aria-hidden="true" /> <small>{t.load[load]}{gps && wab === 0 ? ` · ${t.notWab}` : ''}</small>
        </span>
      ))}
    </span>
  );
}

/** Route list, shown under the map. `show` narrows it to what the map's filters show. */
export function RouteList({ show = () => true }: { show?: (r: Route) => boolean }) {
  const { routes, t } = useApp();
  const [open, setOpen] = useState<string | null>(null);
  const pick = (f: (r: Route) => boolean) => routes?.routes.filter((r) => f(r) && show(r)) ?? [];
  // while no route is checked, one note says so; a "?" per row only marks the odd one out once some are checked
  const noneChecked = !routes?.routes.some((r) => r.verified);
  const groups: [string, Route[]][] = [
    [`${t.crossBorder} · ${t.causeway}`, pick((r) => r.kind === 'cross_border' && r.crossing === 'causeway')],
    [`${t.crossBorder} · ${t.second_link}`, pick((r) => r.kind === 'cross_border' && r.crossing === 'second_link')],
    [t.connectors, pick((r) => r.kind === 'connector')],
  ];
  return (
    <div className="view route-index">
      <h2 className="view-h">{t.routes}</h2>
      {noneChecked ? <p className="muted small">{t.unverified}</p> : null}
      {groups.filter(([, rs]) => rs.length).map(([h, rs]) => (
        <section key={h}>
          <h3 className="section-h">{h}</h3>
          <ul className="route-list">
            {rs.map((r) => {
              const isOpen = open === r.id;
              return (
                <li key={r.id} className={isOpen ? 'open' : ''}>
                  <button type="button" className="route-row" aria-expanded={isOpen} aria-controls={`route-${r.id}`} onClick={() => setOpen(isOpen ? null : r.id)}>
                    <span className="route-chip outline" style={{ ['--rc' as string]: r.color }}>{r.id}</span>
                    <span>{r.operator}</span>
                    {hasLive(r) ? <em className="tag live">{t.liveBadge}</em> : null}
                    {r.peak_only ? <em className="tag">{t.peakOnly}</em> : null}
                    {!r.verified && !noneChecked ? <em className="tag warn" title={t.unverified}>?</em> : null}
                    <svg className="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
                  </button>
                  {isOpen ? <div id={`route-${r.id}`} className="route-more"><RouteFacts r={r} /><RouteBody r={r} /></div> : null}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {noneChecked ? null : <p className="muted small">? = {t.unverified}</p>}
    </div>
  );
}

export function RouteDetail({ id }: { id: string }) {
  const { routes, t } = useApp();
  const r = routes?.routes.find((x) => x.id === id);
  if (!r) return <div className="view"><p className="muted">…</p></div>;
  return (
    <div className="view">
      <a className="back" href="#/map">← {t.map}</a>
      <header className="route-head">
        <span className="route-chip big outline" style={{ ['--rc' as string]: r.color }}>{r.id}</span>
        <div>
          <h1 className="view-h">{r.operator}</h1>
          <RouteFacts r={r} />
        </div>
        <FavButton kind="route" id={r.id} />
      </header>
      <RouteBody r={r} />
    </div>
  );
}

/** Crossing, how often, and hours. */
function RouteFacts({ r }: { r: Route }) {
  const { t } = useApp();
  return (
    <p className="muted">
      {t[r.crossing]} · {t.headway} {r.hw[0]}–{r.hw[1] || r.hw[0]} {t.min} · {r.hours[0]}–{r.hours[1]}
      {r.peak_only ? ` · ${t.peakOnly}` : ''}
    </p>
  );
}

/** Stops in order with live levels and next buses, then the variants: shared by the list (expanded) and the route page. */
function RouteBody({ r }: { r: Route }) {
  const { network, stops, direction, t, n, zone, now, snapshot } = useApp();
  const typical = useTypical();
  const pat = r.patterns.find((p) => p.dir === direction && p.variant === 'default');
  const variants = r.patterns.filter((p) => p.dir === direction && p.variant !== 'default');
  const sq = network?.shared_queues.filter((q) => r.shared_queues.includes(q.id) && q.dir === direction) ?? [];
  return (
    <>
      {!r.verified ? <p className="note warn">{t.unverified}{r.notes ? `: ${r.notes}` : ''}</p> : null}
      {sq.map((q) => (
        <p key={q.id} className="note">
          <strong>{t.sharedQueue}: {n(q.name)}.</strong> {t.sharedQueueNote(q.routes.join(', '))}
        </p>
      ))}
      <Updated at={stops?.generated_at} />
      <h3 className="section-h">{t.stopsInOrder}</h3>
      <ol className="calls">
        {pat?.calls.map((c, i) => {
          const z = zone(c.z);
          const isStop = z?.kind === 'stop';
          const s = stops?.stops[c.z];
          const zl = snapshot?.zones[c.z];
          const tier2NoData = isStop && z?.tier === 2 && !s;
          const lastMin = s?.[3] ? Math.round((now / 1000 - s[3]) / 60) : null;
          return (
            <li key={i} className={`call role-${c.role} ${tier2NoData ? 'nodata' : ''}`}>
              <span className="dot" aria-hidden="true" style={{ borderColor: r.color }} />
              <div>
                <strong>{n(z?.name) || c.z}</strong>
                {c.ride ? <small className="muted"> · +{c.ride} {t.min}</small> : null}
                <div className="call-facts">
                  {isStop ? <Level level={s?.[1]} typical={typical[c.z]} /> : <Level level={zl?.[1]} typical={typical[c.z]} />}
                  {isStop && hasLive(r) ? <NextBuses stop={c.z} service={r.id} dir={direction} /> : null}
                  {s?.[0] != null ? <span>{s[0]} {t.waiting}</span> : null}
                  {s?.[2] != null ? <span>{t.typicalWait} {Math.round(s[2])} {t.min}</span> : null}
                  {lastMin != null ? <span>{t.lastBus} {t.minAgo(lastMin)}{s?.[4] && s[4].split('/').length <= 3 ? ` (${s[4]})` : ''}</span> : null}
                  {!isStop && zl?.[2] != null ? <span>{t.ciqQueue} ~{Math.round(zl[2])} {t.min}</span> : null}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      <p className="muted small">{hasLive(r) ? t.liveSrc : t.noLive}</p>
      {variants.length > 0 ? (
        <>
          <h3 className="section-h">{t.variants}</h3>
          <ul className="variants">
            {variants.map((v) => (
              <li key={v.id}>
                <strong>{n(v.rule?.label)}</strong>
                <span className="muted">
                  {' '}
                  {v.rule?.when.map((w) => `${w.dow.map((d) => DOW[d]).join('/')} ${w.from}–${w.to}`).join('; ')}
                  {v.rule && v.rule.share < 1 ? ` · ~${Math.round(v.rule.share * 100)}%` : ''}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </>
  );
}
