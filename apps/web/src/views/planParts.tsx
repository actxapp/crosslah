// Small pieces Trip and Trends share (v1.7.0).
import { useEffect, useRef, type ReactNode } from 'react';
import { hourLabel, type Lang } from '../lib/i18n';
import type { PlanWords } from '../lib/i18n-plan';
import type { Direction } from '../lib/types';
import type { RoadPart } from '../lib/roads';

export const LOCALE: Record<Lang, string> = { en: 'en-SG', ms: 'ms-MY', zh: 'zh-CN', ta: 'ta-SG' };
/** "25 Dec" for a Singapore date string */
export const dayMonth = (d: string, lang: Lang) => new Date(`${d}T12:00:00+08:00`).toLocaleDateString(LOCALE[lang], { day: 'numeric', month: 'short', timeZone: 'Asia/Singapore' });

/** An hour inside a sentence: "4 pm" never splits over two lines. 24 is midnight. */
export const hourText = (h: number, lang: Lang) => hourLabel(h % 24, lang).replace(/ /g, '\u00a0');

/** Which side of the border a road part leads to: 1 before the first checkpoint, 4 before the second. */
export const partSide = (d: Direction, p: RoadPart): 'sg' | 'jb' | 'bridge' => (p === 3 ? 'bridge' : (p === 1) === (d === 'sg_to_jb') ? 'sg' : 'jb');
export const whereOf = (w: PlanWords, d: Direction, p: RoadPart) => w.where[partSide(d, p)];

/** One row of day chips that scrolls sideways, opening on the pressed one. */
export function DayChips({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  // the row alone is scrolled: scrollIntoView would also pull the page down to it
  useEffect(() => {
    const row = ref.current, chip = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (row && chip) row.scrollLeft += chip.getBoundingClientRect().left - row.getBoundingClientRect().left - (row.clientWidth - chip.offsetWidth) / 2;
  }, []);
  return <div ref={ref} className="chips days scroll" role="group" aria-label={label}>{children}</div>;
}
