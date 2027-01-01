// Usage counts and feedback: what the Worker accepts from a page. Everything is checked against fixed lists, so only
// known words reach the database: no IDs, no IP addresses, no free text except a feedback message.

const LANGS = ['en', 'ms', 'zh', 'ta'];
const THEMES = ['system', 'light', 'dark'];
/** the looks of v2.0.0 (apps/web/src/lib/looks.ts) */
const LOOKS = ['strait', 'gantry', 'answer', 'passport', 'shophouse', 'dial', 'classic'];
const PLATFORMS = ['ios', 'android', 'desktop'];
/** how a visitor arrived: our own share links and guide pages carry ?s=<channel>; AI assistants and search engines by referrer; else direct */
const REFS = ['whatsapp', 'telegram', 'messenger', 'x', 'facebook', 'share', 'story', 'guide', 'ai', 'search', 'direct'];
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
    // a page kept from before v2.0.0 has no look to send: no row, rather than an "other" (the dashboard shows any set_… by itself)
    if ('look' in body) items.push(['set_look', pick(body.look, LOOKS)]);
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

// ---------- the two routes, with what they need passed in (index.ts wires them to Supabase, Turnstile and the rate limits) ----------

export type HelloDeps = {
  sameOrigin: (req: Request) => boolean;
  /** true while this IP is under its rate limit */
  limit: (req: Request) => Promise<boolean>;
  count: (items: [string, string][]) => Promise<void>;
};

const noStore = { 'cache-control': 'no-store' };

/** POST /hello. A 2xx means "counted" (or "never countable"), so the phone marks today as sent; anything else, it tries again on its next open. */
export async function handleHello(req: Request, d: HelloDeps): Promise<Response> {
  if (!d.sameOrigin(req)) return new Response(null, { status: 204 });
  if (!(await d.limit(req))) return new Response(null, { status: 429, headers: noStore });
  let items: [string, string][] | null = null;
  try { items = helloItems(await req.json()); } catch { /* not JSON */ }
  if (!items) return new Response(null, { status: 204, headers: noStore });
  try {
    await d.count(items);
  } catch (e) {
    console.error('hello: count failed', e);
    return new Response(null, { status: 503, headers: noStore });
  }
  return new Response(null, { status: 204, headers: noStore });
}

export type FeedbackDeps = {
  sameOrigin: (req: Request) => boolean;
  limit: (req: Request) => Promise<boolean>;
  /** a Response to send back when the Turnstile token fails, else null */
  verify: (token: string) => Promise<Response | null>;
  submit: (row: FeedbackRow) => Promise<void>;
};

/** POST /feedback {turnstile, topic, rating?, body?, version, lang, screen}: a token must be there, then 2 a minute per IP, then Turnstile checks it. */
export async function handleFeedback(req: Request, d: FeedbackDeps): Promise<Response> {
  if (!d.sameOrigin(req)) return new Response(null, { status: 404 });
  let parsed: unknown = null;
  try { parsed = await req.json(); } catch { /* empty */ }
  const body = isObj(parsed) ? parsed : {};
  if (typeof body.turnstile !== 'string' || !body.turnstile) return Response.json({ error: 'turnstile_required' }, { status: 400 });
  if (!(await d.limit(req))) return Response.json({ error: 'too_many' }, { status: 429 });
  const fail = await d.verify(body.turnstile);
  if (fail) return fail;
  const row = feedbackInput(body);
  if (!row) return Response.json({ error: 'invalid' }, { status: 400 });
  await d.submit(row);
  return Response.json({ ok: true }, { headers: noStore });
}
