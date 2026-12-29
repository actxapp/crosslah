// v1.6.7: the dashboard's road readings on screen, part by part (spec 2026-12-25-road-strip-design.md). Every colour also
// has its word; with no fresh reading (or the server's switch off) nothing here shows and the screens look as before.
import { useApp } from '../lib/store';
import { checkpoints, clearer, freshTrip, queueNow, roadChange, roadPartsFor, shorter, worstRoad, type QueueNow, type RoadPart } from '../lib/roads';
import type { Crossing, Direction, Mode, RoadLevel, RoadRead } from '../lib/types';
import { type T } from '../lib/i18n';

/** A road level's ink (text) and its piece colour; clear is faint, so only trouble stands out. */
export const levelInk = (l: RoadLevel) => (['var(--l1-ink)', 'var(--l3-ink)', 'var(--l4-ink)', 'var(--l5-ink)'] as const)[l];
export const levelBg = (l: RoadLevel | null) => l == null ? 'color-mix(in srgb, var(--l0) 30%, transparent)'
  : (['color-mix(in srgb, var(--l1) 40%, var(--surface))', 'var(--l3)', 'var(--l4)', 'var(--l5)'] as const)[l];

export interface RoadNow { at: number; r: RoadRead[]; read: RoadRead; change: ReturnType<typeof roadChange> }

/** The trip's fresh road reading; else null. Car and motorbike use every road
 *  part; bus only the bridge (v1.6.8, roadPartsFor); walking none. */
export function useRoadNow(c: Crossing, dir?: Direction): RoadNow | null {
  const app = useApp();
  const d = dir ?? app.direction;
  if (app.mode === 'walk') return null;
  const f = freshTrip(app.snapshot, c, d, app.now);
  if (!f) return null;
  return { at: f.at, r: f.r, read: f.r[0]!, change: roadChange(f.r, roadPartsFor(app.mode)) };
}

/** "the road to BSI" / "the bridge", for a road part of this trip. */
export function partSubject(t: T, c: Crossing, d: Direction, part: RoadPart): string {
  if (part === 3) return t.bridgeSubj;
  const [first, second] = checkpoints(c, d);
  return t.roadToSubj(t.ckShort[part === 1 ? first : second]);
}

/** "on the road to BSI" / "on the bridge". */
export function partWhere(t: T, c: Crossing, d: Direction, part: RoadPart): string {
  if (part === 3) return t.bridgeWhere;
  const [first, second] = checkpoints(c, d);
  return t.roadToWhere(t.ckShort[part === 1 ? first : second]);
}

/** "Getting worse: the bridge went from slowing to slow 10 min ago", only when a road part changed. */
export function RoadChangeLine({ c, d, road }: { c: Crossing; d: Direction; road: RoadNow }) {
  const { t } = useApp();
  const ch = road.change;
  if (!ch) return null;
  const worse = ch.to > ch.from;
  return (
    <p className="road-change">
      <b style={{ color: worse ? 'var(--l4-ink)' : 'var(--l1-ink)' }}>{worse ? t.worseH : t.easingH}</b>{' '}
      {t.changeBody(partSubject(t, c, d, ch.part), t.roadLvlIn[ch.from]!, t.roadLvlIn[ch.to]!, ch.ago)}
    </p>
  );
}

/** Idea 1, the Home board: the worst road part of each crossing, e.g. "Road: slow on the bridge" (bus: the bridge only). */
export function BoardRoad({ c, mode }: { c: Crossing; mode: Mode }) {
  const { t, snapshot, direction, now } = useApp();
  const f = freshTrip(snapshot, c, direction, now);
  const w = f ? worstRoad(f.r[0]!, roadPartsFor(mode)) : null;
  if (!w) return null;
  if (w === 'clear') return <span className="board-road">{mode === 'bus' ? t.boardBridgeClear : t.boardRoadClear}</span>;
  // the board's name column is narrow: "to KSAB", not "on the road to KSAB"
  const [first, second] = checkpoints(c, direction);
  const where = w.part === 3 ? t.bridgeWhere : t.roadToShort(t.ckShort[w.part === 1 ? first : second]);
  return <span className="board-road" style={w.level >= 2 ? { color: `var(--b${w.level + 2})` } : undefined}>{t.boardRoad(t.roadLvlIn[w.level]!, where)}</span>;
}

/** The road of a read as one thin line, a piece per part in driving order with its word, and a sentence for screen readers. No booths
 *  (owner, 27 Dec 2026): on the maps they are nearly always red. Bus: the bridge alone. */
function ThinRoad({ c, d, read, mode }: { c: Crossing; d: Direction; read: RoadRead; mode: Mode }) {
  const { t } = useApp();
  const parts = roadPartsFor(mode).map((p) => ({ p, l: read[p] }));
  return (
    <div className="thin-road" role="img" aria-label={`${t[c]}: ${parts.map(({ p, l }) => `${partSubject(t, c, d, p)} ${l == null ? '–' : t.roadLvlIn[l]}`).join(', ')}`}>
      {parts.map(({ p, l }) => (
        <span key={p}><i style={{ background: levelBg(l) }} /><b style={l == null ? undefined : { color: levelInk(l) }}>{l == null ? '–' : t.roadLvl[l]}</b></span>
      ))}
    </div>
  );
}

/** v1.8.0: one crossing's queue: its length, whether it grows, the road drawn to the scale both crossings share (`max` km)
 *  and filled from the checkpoint each stretch leads to, then every stretch in words. */
function QueueRow({ c, d, q, max }: { c: Crossing; d: Direction; q: QueueNow; max: number }) {
  const { t } = useApp();
  const len = (km: number) => (km ? t.queueKmLen(km.toFixed(1)) : t.queueNone);
  const sg = t.queueBefore(t.ckShort[c === 'causeway' ? 'wdl' : 'tuas']), jb = t.queueBefore(t.jbShort);
  const name = (p: RoadPart) => (p === 3 ? t.stageBridge : (p === 1) === (d === 'sg_to_jb') ? sg : jb);
  return (
    <div className="q-row">
      <p className="q-head"><b>{t[c]}</b><strong>{q.km ? (q.open ? t.queueLeast : t.queueAbout)(q.km.toFixed(1)) : t.queueNone}</strong></p>
      {q.trend ? <p className="q-was" style={{ color: q.trend > 0 ? 'var(--l4-ink)' : 'var(--l1-ink)' }}>{t.queueWas(q.trend > 0, len(q.was!))}</p> : null}
      <div className="q-lane" aria-hidden="true">
        {q.parts.map((p) => (
          <span key={p.part} style={{ flexBasis: `${(p.len / max * 100).toFixed(2)}%` }}>
            <i className="q-slow" style={{ width: `${Math.min(100, p.slow / p.len * 100)}%` }} />
            <i className="q-jam" style={{ width: `${Math.min(100, p.jam / p.len * 100)}%` }} />
          </span>
        ))}
      </div>
      {q.parts.length > 1 ? <ul className="q-where">{q.parts.map((p) => <li key={p.part}>{`${name(p.part)} ${p.km ? len(p.km) : t.roadLvlIn[0]}`}</li>)}</ul> : null}
    </div>
  );
}

/** "Queue to JB now": how long the queue is at both crossings, and which is shorter. Bus: "Queue on the bridge now". */
function QueueBoth({ a, b }: { a: QueueNow; b: QueueNow }) {
  const { t, direction, mode } = useApp();
  const bus = mode === 'bus';
  const max = Math.max(...[a, b].map((q) => q.parts.reduce((s, p) => s + p.len, 0)));
  const which = shorter(a, b);
  return (
    <div className="both-roads both-queue">
      <div className="q-title">
        <p className="both-h">{bus ? t.queueBridge : direction === 'sg_to_jb' ? t.queueToJb : t.queueToSg}</p>
        {a.km || b.km ? <span className="q-key" aria-hidden="true"><i className="q-jam" />{t.roadLvl[3]}<i className="q-slow" />{t.roadLvl[2]}</span> : null}
      </div>
      <QueueRow c="causeway" d={direction} q={a} max={max} />
      <QueueRow c="second_link" d={direction} q={b} max={max} />
      {which ? <p className="both-say">{which === 'none' ? (bus ? t.queueBridgeNone : t.queueNoneBoth) : which === 'same' ? (bus ? t.queueBridgeSame : t.queueSame)
        : (bus ? t.queueBridgeShorter : t.queueShorter)(t[which === 'a' ? 'causeway' : 'second_link'])}</p> : null}
    </div>
  );
}

/** Idea 3, inside the trip card's details: both crossings' roads now, and which is clearer. The queue in
 *  km is shown instead when it is known for both (v1.8.0): the words alone called 3.6 km of queue clearer than 2.3. */
export function BothCrossings() {
  const { t, snapshot, direction, now, mode } = useApp();
  if (mode === 'walk') return null;
  const bus = mode === 'bus', out = direction === 'sg_to_jb';
  const a = freshTrip(snapshot, 'causeway', direction, now), b = freshTrip(snapshot, 'second_link', direction, now);
  if (!a || !b) return null;
  const qa = queueNow(snapshot, 'causeway', direction, now, mode), qb = queueNow(snapshot, 'second_link', direction, now, mode);
  if (qa && qb) return <QueueBoth a={qa} b={qb} />;
  const which = clearer(a.r[0]!, b.r[0]!, roadPartsFor(mode));
  const name = t[which === 'a' ? 'causeway' : 'second_link'];
  return (
    <div className="both-roads">
      <p className="both-h">{bus ? t.bothBridgeH : t.bothH}</p>
      {bus ? null : (
        // which part each column of bars is; screen readers hear it in each line's own sentence
        <div className="both-row both-cols" aria-hidden="true">
          <div className="thin-road">{(out ? [t.beforeSg, t.stageBridge, t.beforeJb] : [t.beforeJb, t.stageBridge, t.beforeSg]).map((x) => <em key={x}>{x}</em>)}</div>
        </div>
      )}
      {(['causeway', 'second_link'] as const).map((c) => (
        <div key={c} className="both-row"><span aria-hidden="true">{t[c]}</span><ThinRoad c={c} d={direction} read={(c === 'causeway' ? a : b).r[0]!} mode={mode} /></div>
      ))}
      {which ? <p className="both-say">{which === 'same' ? (bus ? t.bothBridgeSame : t.bothSame) : bus ? t.bothBridgeClearer(name) : t.bothClearer(name)}</p> : null}
    </div>
  );
}
