// v1.6.7: the dashboard's road readings on screen, part by part (spec 2026-12-25-road-strip-design.md). Every colour also
// has its word; with no fresh reading (or the server's switch off) nothing here shows and the screens look as before.
import { useApp, useHistory } from '../lib/store';
import { effectiveDow } from '../lib/holidays';
import { boothNote, busPlanCell, checkpoints, clearer, freshTrip, planCell, roadChange, roadPartsFor, usualCell, worstRoad, type RoadPart } from '../lib/roads';
import type { Crossing, Direction, Mode, RoadLevel, RoadRead } from '../lib/types';
import { hourLabel, type T } from '../lib/i18n';

/** A road level's ink (text) and its piece colour; clear is faint, so only trouble stands out. */
export const levelInk = (l: RoadLevel) => (['var(--l1-ink)', 'var(--l3-ink)', 'var(--l4-ink)', 'var(--l5-ink)'] as const)[l];
export const levelBg = (l: RoadLevel | null) => l == null ? 'color-mix(in srgb, var(--l0) 30%, transparent)'
  : (['color-mix(in srgb, var(--l1) 40%, var(--surface))', 'var(--l3)', 'var(--l4)', 'var(--l5)'] as const)[l];
/** The booths are never a level colour: a neutral stripe (or faint when not read). */
export const boothBg = (l: RoadLevel | null) => l == null ? levelBg(null) : 'repeating-linear-gradient(45deg, var(--l0) 0 2px, transparent 2px 4px)';

export type Booth = 'busier' | 'quieter' | null;
export interface RoadNow { at: number; r: RoadRead[]; read: RoadRead; booth: [Booth, Booth]; change: ReturnType<typeof roadChange> }

/** The trip's fresh road reading, with each booth against its usual hour; else null. Car and motorbike use every road
 *  part; bus only the bridge (v1.6.8, roadPartsFor); walking none. */
export function useRoadNow(c: Crossing, dir?: Direction): RoadNow | null {
  const app = useApp();
  const d = dir ?? app.direction;
  const h = useHistory(`${c}_${d}`);
  if (app.mode === 'walk') return null;
  const f = freshTrip(app.snapshot, c, d, app.now);
  if (!f) return null;
  const read = f.r[0]!;
  const hour = new Date(app.now + 8 * 3600_000).getUTCHours();
  const u = usualCell(h?.roads, effectiveDow(app.now), hour, true);
  return { at: f.at, r: f.r, read, booth: [boothNote(read[2], u?.[5] ?? null), boothNote(read[5], u?.[6] ?? null)], change: roadChange(f.r, roadPartsFor(app.mode)) };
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

/** One booth's words: its map word in grey, then the usual-hour note in colour when it differs. */
export function BoothWords({ t, l, note }: { t: T; l: RoadLevel | null; note: Booth }) {
  if (l == null) return null;
  return (
    <>
      <dd className="rlvl booth">{t.boothsLvl(t.roadLvlIn[l]!)}</dd>
      {note ? <dd className="rlvl" style={{ color: note === 'busier' ? 'var(--l4-ink)' : 'var(--l1-ink)' }}>{note === 'busier' ? t.busierUsual : t.quieterUsual}</dd> : null}
    </>
  );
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

/** The five pieces of a read as one thin line (equal widths), with a sentence for screen readers; bus: the bridge alone. */
function ThinRoad({ c, d, read, bus }: { c: Crossing; d: Direction; read: RoadRead; bus: boolean }) {
  const { t } = useApp();
  if (bus) {
    const l = read[3];
    return (
      <span className="thin-road" role="img" aria-label={`${t[c]}: ${t.bridgeSubj} ${l == null ? '–' : t.roadLvlIn[l]}`}>
        <i style={{ background: levelBg(l) }} />
      </span>
    );
  }
  const [first, second] = checkpoints(c, d);
  const lv = (l: RoadLevel | null) => (l == null ? '–' : t.roadLvlIn[l]!);
  const label = [
    `${partSubject(t, c, d, 1)} ${lv(read[1])}`, `${t.ckShort[first]}: ${t.boothsLvl(lv(read[2]))}`, `${t.bridgeSubj} ${lv(read[3])}`,
    `${partSubject(t, c, d, 4)} ${lv(read[4])}`, `${t.ckShort[second]}: ${t.boothsLvl(lv(read[5]))}`,
  ].join(', ');
  const bg = [levelBg(read[1]), boothBg(read[2]), levelBg(read[3]), levelBg(read[4]), boothBg(read[5])];
  return (
    <span className="thin-road" role="img" aria-label={`${t[c]}: ${label}`}>
      {bg.map((b, i) => <i key={i} style={{ background: b }} />)}
    </span>
  );
}

/** Idea 3, inside the trip card's details: both crossings' roads now, and which is clearer. */
export function BothCrossings() {
  const { t, snapshot, direction, now, mode } = useApp();
  if (mode === 'walk') return null;
  const bus = mode === 'bus';
  const a = freshTrip(snapshot, 'causeway', direction, now), b = freshTrip(snapshot, 'second_link', direction, now);
  if (!a || !b) return null;
  const which = clearer(a.r[0]!, b.r[0]!, roadPartsFor(mode));
  const name = t[which === 'a' ? 'causeway' : 'second_link'];
  return (
    <div className="both-roads">
      <p className="both-h">{bus ? t.bothBridgeH : t.bothH}</p>
      {(['causeway', 'second_link'] as const).map((c) => (
        <div key={c} className="both-row"><span>{t[c]}</span><ThinRoad c={c} d={direction} read={(c === 'causeway' ? a : b).r[0]!} bus={bus} /></div>
      ))}
      {which ? <p className="both-say">{which === 'same' ? (bus ? t.bothBridgeSame : t.bothSame) : bus ? t.bothBridgeClearer(name) : t.bothClearer(name)}</p> : null}
    </div>
  );
}

/** Idea 4, Plan: what the road is usually like at an hour on that weekday, from weeks of readings (3+ days). */
export function PlanRoadLine({ c, dow, hour, day }: { c: Crossing; dow: number; hour: number | null; day: string }) {
  const { t, lang, direction, mode } = useApp();
  const h = useHistory(`${c}_${direction}`);
  if (mode === 'walk') return null;
  const cell = planCell(h?.roads, dow, hour);
  if (!cell) return null;
  const at = hourLabel(cell[1], lang);
  if (mode === 'bus') {
    const br = busPlanCell(cell);
    return br ? <p className="plan-road small">{t.planBridge(at, day, t.roadLvlIn[br.level]!)}</p> : null;
  }
  const text = cell[2] === 0 || cell[4] == null ? t.planRoadClear(at, day)
    : t.planRoad(at, day, t.roadLvlIn[cell[2]]!, partWhere(t, c, direction, cell[4]));
  return <p className="plan-road small">{text}</p>;
}
