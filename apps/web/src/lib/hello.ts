// Usage counts: one small, anonymous "the app was opened" a visit, with a few plain details once a day.
// No ID, no IP stored (see workers/edge/src/usage.ts); the phone only remembers the date it last sent the details.

const SHARE: Record<string, string> = { whatsapp: 'whatsapp', wa: 'whatsapp', telegram: 'telegram', tg: 'telegram', messenger: 'messenger', x: 'x', facebook: 'facebook', fb: 'facebook', share: 'share', story: 'story', guide: 'guide' };
/** the sites of the AI assistants; ChatGPT also marks its links with utm_source */
const AI = /^https?:\/\/([a-z0-9-]+\.)*(chatgpt\.com|chat\.openai\.com|perplexity\.ai|copilot\.microsoft\.com|gemini\.google\.com|claude\.ai)(\/|$)/i;

export const platformOf = (ua: string) => (/iPhone|iPad|iPod/i.test(ua) ? 'ios' : /Android/i.test(ua) ? 'android' : 'desktop');

/** How this visit arrived: our share links and guide pages carry ?s=<channel>; else an AI assistant, a search engine or Facebook by referrer; else direct. */
export function refOf(search: string, referrer: string): string {
  const q = new URLSearchParams(search), s = q.get('s');
  if (s) return SHARE[s.toLowerCase()] ?? 'direct';
  if (AI.test(referrer) || q.get('utm_source') === 'chatgpt.com') return 'ai';
  if (/\b(google|bing|duckduckgo|yahoo|baidu|ecosia)\./i.test(referrer)) return 'search';
  if (/facebook\.com|messenger\.com/i.test(referrer)) return 'facebook';
  return 'direct';
}

export const sgDay = (now: number) => new Date(now + 8 * 3600_000).toISOString().slice(0, 10);

export type HelloIn = { now: number; lastDay: string | null; lang: string; theme: string; installed: boolean; ua: string; search: string; referrer: string; sharing: boolean; look: string };

export function helloBody(i: HelloIn) {
  if (i.lastDay === sgDay(i.now)) return { first: false };
  return { first: true, lang: i.lang, theme: i.theme, installed: i.installed, platform: platformOf(i.ua), ref: refOf(i.search, i.referrer), sharing: i.sharing, look: i.look };
}

const DAY_KEY = 'bp.hello.day';
/** local builds and previews are not counted */
const counted = () => !/^(localhost|127\.|\[::1\])/.test(location.hostname);

/** Sends the count for this open. Fire and forget: a failure only means one uncounted visit. */
export function sendHello(o: { lang: string; theme: string; sharing: boolean; look: string }) {
  if (!counted()) return;
  try {
    const now = Date.now();
    const body = helloBody({
      now, lastDay: localStorage.getItem(DAY_KEY), lang: o.lang, theme: o.theme, sharing: o.sharing, look: o.look,
      installed: matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true,
      ua: navigator.userAgent, search: location.search, referrer: document.referrer,
    });
    void fetch('/hello', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), keepalive: true }).then((r) => {
      if (r.ok && body.first) localStorage.setItem(DAY_KEY, sgDay(now));
    }, () => {});
  } catch { /* storage or network unavailable */ }
}

/** Sharing turned on, turned off, or blocked by the phone: counted as totals only. */
export function sendShareEvent(event: 'share_on' | 'share_off' | 'share_denied') {
  if (!counted()) return;
  try {
    void fetch('/hello', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ event }), keepalive: true }).catch(() => {});
  } catch { /* ignore */ }
}
