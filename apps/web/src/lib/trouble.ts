// Trouble on the way after the checkpoint (v1.9.0): what touches which bus or train, when it starts and when it ends.
//  - the owner's notice: until its own end time;             - LTA's train alerts: until LTA takes them off;
//  - a land weather warning naming Johor: its own end time;  - a bus not seen for an hour while 3 were due: until it is seen;
//  - a timetable past its end or unchecked for 3 days: until a good new file.
import { dueLastHour, feedState, feedUp, isTrain, type OnwardDoc, type OnwardLive, type Ride, type Trouble, type Way } from './onward';
import type { AdvisoriesDoc } from './types';

const HOUR = 3600_000;
const WORST: Record<Trouble['kind'], number> = { off: 3, old: 2, unseen: 1, slow: 0 };
const worstFirst = (a: Trouble, b: Trouble) => WORST[b.kind] - WORST[a.kind];
/** the parts of Johor a ride to a place goes through (MET Malaysia names districts) */
const through = (place: string) => (place === 'kulai' ? ['jb', 'kulai'] : place === 'kluang' ? ['jb', 'kulai', 'kluang'] : ['jb']);

/** For one way and the ride looked at: its troubles, the worst first. Only what still holds at the time of the ride counts. */
export function troubleFinder(doc: OnwardDoc, live: OnwardLive | null | undefined, adv: Pick<AdvisoriesDoc, 'warn'> | null | undefined, now: number): (way: Way, ride: Ride | null) => Trouble[] {
  const due = new Map<string, number>();
  const watched = feedUp(live, now) && live!.jb.up > 0 && now / 1000 - live!.jb.up >= 3600; // the feed has answered for a whole hour
  const unseen = (w: Way) => {
    if (!watched || isTrain(w.svc) || now / 1000 - (live!.seen[w.svc] ?? 0) < 3600) return false;
    if (!due.has(w.svc)) due.set(w.svc, dueLastHour(doc.ways.filter((x) => x.svc === w.svc && x.hub === w.hub), now));
    return due.get(w.svc)! >= 3;
  };
  return (w, ride) => {
    const out: Trouble[] = [], from = ride?.leave ?? now, to = ride?.arrive ?? now, n = live?.notice;
    if (n && Date.parse(n.until) > Math.max(now, from) && (n.svc.includes('*') || n.svc.includes(w.svc)) && (!n.place || n.place === w.place))
      out.push({ kind: n.kind, by: 'owner', text: n.text, url: n.url, until: Date.parse(n.until) });
    if (feedState(w.feed, doc.feeds[w.feed], now) === 'old') out.push({ kind: 'old', by: 'file', feed: w.feed });
    else if (from - now < 2 * HOUR && unseen(w)) out.push({ kind: 'unseen', by: 'bus' });
    for (const x of adv?.warn ?? [])
      if (Date.parse(x.until) > Math.max(now, from) && Date.parse(x.from) < to && x.at.some((d) => through(w.place).includes(d)))
        out.push({ kind: 'slow', by: 'met', text: x.title_en, text_ms: x.title_bm, until: Date.parse(x.until) });
    return out.sort(worstFirst);
  };
}

/** LTA's train alerts on the lines of a way home ('NS,CC'). Null: not known, as LTA did not answer or the file is old. */
export function mrtTrouble(adv: Pick<AdvisoriesDoc, 'mrt' | 'generated_at'> | null | undefined, lines: string, now: number): Trouble[] | null {
  if (!adv?.mrt || now - Date.parse(adv.generated_at) > 10 * 60_000) return null;
  return lines.split(',').filter((l) => adv.mrt![l] != null).map((line) => ({ kind: 'slow', by: 'lta', line, text: adv.mrt![line] }));
}

const once = (list: Trouble[]) => [...new Map(list.map((t) => [`${t.kind}|${t.by}|${t.line ?? t.feed ?? ''}|${t.text ?? ''}`, t])).values()];
/** The yellow box: what does not run or has no times, the worst first. A bus not seen is our own guess and gets no box. */
export function boxFor(list: Trouble[]): { first: Trouble; more: number } | null {
  const s = once(list.filter((t) => t.kind === 'off' || t.kind === 'old')).sort(worstFirst);
  return s[0] ? { first: s[0], more: s.length - 1 } : null;
}
/** What only makes it slower: a line each under the choices. */
export const slowLines = (list: Trouble[]): Trouble[] => once(list.filter((t) => t.kind === 'slow'));
