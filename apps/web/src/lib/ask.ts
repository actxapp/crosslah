// When the location popup may open: never on first paint, only once the visitor has done something (tapped the board,
// changed tab, scrolled past the board); at most once a week after "Not now", and never once answered.
const WEEK = 7 * 86_400_000;

/** due this visit, before any interaction: answered never, and the last "Not now" over a week ago */
export const askDue = (o: { consent: unknown; askedAt: number; now: number }): boolean => !o.consent && o.now - o.askedAt > WEEK;

export const shouldAsk = (o: { consent: unknown; askedAt: number; interacted: boolean; now: number }): boolean => o.interacted && askDue(o);
