// Usage counts and feedback: what the Worker accepts from a page. Everything is checked against fixed lists, so only
// known words reach the database: no IDs, no IP addresses, no free text except a feedback message.

const LANGS = ['en', 'ms', 'zh', 'ta'];
const THEMES = ['system', 'light', 'dark'];
const PLATFORMS = ['ios', 'android', 'desktop'];
/** how a visitor arrived: our own share links carry ?s=<channel>; search engines by referrer; else direct */
const REFS = ['whatsapp', 'telegram', 'messenger', 'x', 'facebook', 'share', 'search', 'direct'];
const EVENTS = ['share_on', 'share_off', 'share_denied'];
const TOPICS = ['times', 'broken', 'idea', 'praise', 'other'];
const SCREENS = ['now', 'plan', 'map', 'cameras', 'settings', 'how', 'other'];

const pick = (v: unknown, list: string[]) => (typeof v === 'string' && list.includes(v) ? v : 'other');
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** POST /hello body → [metric, key] pairs to add 1 to, or null to ignore. */
export function helloItems(body: unknown): [string, string][] | null {
  if (!isObj(body)) return null;
  if ('event' in body) return typeof body.event === 'string' && EVENTS.includes(body.event) ? [[body.event, '']] : null;
  const items: [string, string][] = [['opens', '']];
  if (body.first === true) {
    items.push(
      ['people', ''],
      ['lang', pick(body.lang, LANGS)],
      ['theme', pick(body.theme, THEMES)],
      ['platform', pick(body.platform, PLATFORMS)],
      ['installed', body.installed === true ? 'yes' : 'no'],
      ['ref', pick(body.ref, REFS)],
      ['sharing', body.sharing === true ? 'on' : 'off'],
    );
  }
  return items;
}

export type FeedbackRow = { p_topic: string; p_body: string; p_rating: number | null; p_version: string | null; p_lang: string | null; p_screen: string | null };

/** POST /feedback body → arguments for submit_feedback, or null when it is not a valid feedback. */
export function feedbackInput(body: unknown): FeedbackRow | null {
  if (!isObj(body)) return null;
  if (typeof body.topic !== 'string' || !TOPICS.includes(body.topic)) return null;
  const text = typeof body.body === 'string' ? body.body.trim() : '';
  if (text.length > 1000) return null;
  const r = body.rating;
  if (r != null && !(Number.isInteger(r) && (r as number) >= 1 && (r as number) <= 4)) return null;
  const rating = r == null ? null : (r as number);
  if (!text && rating == null) return null;
  const v = body.version;
  return {
    p_topic: body.topic,
    p_body: text,
    p_rating: rating,
    p_version: typeof v === 'string' && /^[0-9]+\.[0-9]+\.[0-9]+\+[0-9a-z]{1,12}$/.test(v) ? v : null,
    p_lang: typeof body.lang === 'string' && LANGS.includes(body.lang) ? body.lang : null,
    p_screen: typeof body.screen === 'string' && SCREENS.includes(body.screen) ? body.screen : null,
  };
}
