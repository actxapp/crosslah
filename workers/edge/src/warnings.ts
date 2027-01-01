// Official trouble on the way after the checkpoint (v1.9.0): MET Malaysia's land warnings for Johor (data.gov.my,
// CC BY 4.0) and LTA's train alerts for every line, not only the ones at the checkpoints.
export const WARN_URL = 'https://api.data.gov.my/weather/warning?limit=40';

/** `at`: the parts of Johor on the way that it names */
export type Warning = { title_en: string; title_bm: string; from: string; until: string; at: ('jb' | 'kulai' | 'kluang')[] };
type Met = { warning_issue?: { title_en?: string; title_bm?: string }; valid_from?: string | null; valid_to?: string | null; text_en?: string };
const DISTRICT = { jb: 'Johor Bahru', kulai: 'Kulai', kluang: 'Kluang' } as const;
const time = (s?: string | null) => Date.parse(`${s ?? ''}+08:00`); // their times are local, without a zone

/** Johor in "…over the states of Pahang (Rompin) • Johor (Kulai and Johor Bahru) • …": the places named, all without a list. */
function inJohor(text: string): Warning['at'] {
  const states = /\bstates? of (.+)/is.exec(text)?.[1] ?? '', m = /(?:^|[•,;]|\band)\s*Johor\b(?!\s+Bahru)\s*:?\s*(\([^)]*\))?/i.exec(states);
  if (!m) return [];
  return (Object.keys(DISTRICT) as Warning['at']).filter((k) => !m[1] || m[1].includes(DISTRICT[k]));
}

/** Land warnings for the way, running now or starting within a day; of one kind, the one that ends last. */
export function johorWarnings(raw: unknown, now: number): Warning[] {
  const out = new Map<string, Warning>();
  for (const r of Array.isArray(raw) ? (raw as Met[]) : []) {
    const title = r.warning_issue?.title_en ?? '', from = time(r.valid_from), until = time(r.valid_to);
    if (!title || /\bseas?\b|cyclone|no advisory/i.test(title) || !(until > now) || !(from < now + 86_400_000)) continue;
    const at = inJohor(r.text_en ?? '');
    if (!at.length || until <= Date.parse(out.get(title)?.until ?? '')) continue;
    out.set(title, { title_en: title, title_bm: r.warning_issue?.title_bm ?? title, from: new Date(from).toISOString(), until: new Date(until).toISOString(), at });
  }
  return [...out.values()];
}

/** LTA's alert codes -> the line codes of its timetable */
const LINE: Record<string, string> = { NSL: 'NS', EWL: 'EW', CGL: 'CG', NEL: 'NE', CCL: 'CC', CEL: 'CC', DTL: 'DT', TEL: 'TE', BPL: 'BP', SLRT: 'SK', SEL: 'SK', SWL: 'SK', PLRT: 'PG', PEL: 'PG', PWL: 'PG' };
/** line -> the stations LTA lists as affected */
export function mrtTrouble(raw: { value?: { AffectedSegments?: { Line: string; Stations?: string }[] } } | null): Record<string, string> {
  const out: Record<string, string> = {};
  for (const s of raw?.value?.AffectedSegments ?? []) {
    const line = LINE[s.Line];
    if (line) out[line] = [out[line], s.Stations].filter(Boolean).join(',').slice(0, 200);
  }
  return out;
}
