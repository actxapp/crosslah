import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DICTS } from '../src/lib/i18n';
import { HOW } from '../src/lib/i18n-how';
import { GUIDE_LANGS, GUIDES, guidePath } from '../src/guides/pages';
import { WORDS } from '../src/guides/words';
import { frontText, notFoundPage, withFront } from './front';
import { HOW_PATH, llmsTxt, metaDescription, sitemapXml } from './seo';

const SITE = 'https://crosslah.app';
const source = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

describe('the front page, as a search engine or a person without JavaScript reads it', () => {
  const html = withFront(source);
  it('says what people type into a search engine, and keeps the line people know in WhatsApp', () => {
    expect(html).toContain('<title>Causeway jam now: Singapore–JB crossing times | crosslah!</title>');
    expect(metaDescription(html)).toBe('How long to cross at Woodlands and Tuas right now, both ways, by car, motorbike, bus or on foot. Checkpoint cameras and the best hour to go. Free.');
    expect(html).toContain('<meta property="og:title" content="crosslah! · Jam or not? Check first lah!" />');
  });
  it('has one heading, the seven guides, where the numbers come from, and that it is not official', () => {
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    const links = [...frontText().matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    expect(links).toEqual([...GUIDES.map((g) => guidePath(g, 'en')), HOW_PATH]);
    expect(html).toContain(DICTS.en.notAffiliated.replace(/'/g, '&#39;'));
  });
  it('shows no minutes: nothing here can be old', () => expect(frontText()).not.toMatch(/\d\s*min/));
  it('sits under the opening picture, inside what the app replaces', () => {
    const root = html.indexOf('<div id="root">'), front = html.indexOf('<div class="front">'), splash = html.indexOf('<div class="splash"');
    expect(root).toBeGreaterThan(0); expect(front).toBeGreaterThan(root); expect(splash).toBeGreaterThan(front);
    expect(html).toMatch(/<noscript><style>[^<]*\.splash\s*\{\s*display:\s*none/);
    expect(html).not.toContain('<!--front-->');
  });
  it('the build stops when its place in index.html is gone', () => expect(() => withFront(source.replace('<!--front-->', ''))).toThrow(/front/));
});

describe('one of the app\'s two main files did not come', () => {
  // right after a release some of Cloudflare can still be on the old one: its "not there" is kept by the phone for a year, like any file under /assets
  const code = [...source.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((c) => c.includes('bp.again'))!;
  const run = (store: Record<string, string>, target: object, { storage = true, left = false, offline = false } = {}) => {
    let hear: (e: unknown) => void = () => {}, capture = false; const did: unknown[] = [];
    const sessionStorage = { getItem: (k: string) => { if (!storage) throw new Error('blocked'); return store[k] ?? null; }, setItem: (k: string, v: string) => { store[k] = v; } };
    const fetched = { then: (ok: () => void) => { if (!offline) ok(); return { catch: () => {} }; } };
    new Function('addEventListener', 'sessionStorage', 'setTimeout', 'fetch', 'location', code)((type: string, f: typeof hear, c: boolean) => { if (type === 'error') { hear = f; capture = c; } }, sessionStorage,
      (f: () => void, ms: number) => { did.push(ms); if (!left) f(); }, (u: string, o: object) => { did.push([u, o]); return fetched; }, { origin: 'https://crosslah.app', reload: () => did.push('open again') });
    hear({ target });
    return { did, capture };
  };
  const at = 'https://crosslah.app/assets/', js = { tagName: 'SCRIPT', src: `${at}index-abc.js` }, css = { tagName: 'LINK', href: `${at}index-def.css` };
  const again = (u: string) => [4000, [u, { cache: 'reload' }], 'open again'];
  it('asks for it once more, past the phone\'s own copy, and opens again', () => {
    for (const [file, url] of [[js, js.src], [css, css.href]] as const) {
      const store = {}, first = run(store, file);
      expect(first.capture).toBe(true); // a file's error is heard only on its way down
      expect(first.did).toEqual(again(url));
      expect(run(store, file).did).toEqual([]); // once a visit, never in a circle
    }
  });
  it('gives each file its own one try, so a second missing file, or the next release\'s, is asked for too', () => {
    const store = {};
    run(store, js);
    expect(run(store, css).did).toEqual(again(css.href));
    expect(run(store, js).did).toEqual([]); // and the two never take turns
    expect(run(store, { tagName: 'SCRIPT', src: `${at}index-next.js` }).did).toEqual(again(`${at}index-next.js`));
  });
  it('does not use the try up when the person leaves within the 4 seconds, or has no signal', () => {
    for (const how of [{ left: true }, { offline: true }]) {
      const store = {};
      expect(run(store, js, how).did).not.toContain('open again');
      expect(run(store, js).did).toEqual(again(js.src));
    }
  });
  it('leaves everything else alone', () => {
    expect(run({}, { tagName: 'SCRIPT', src: 'https://static.cloudflareinsights.com/beacon.min.js' }).did).toEqual([]);
    expect(run({}, { tagName: 'IMG', src: `${at}index-pic.png` }).did).toEqual([]);
    expect(run({}, { tagName: 'LINK', href: `${at}MapView-abc.css` }).did).toEqual([]); // comes later, while someone is using the app: never open again under their hands
    expect(run({}, {}).did).toEqual([]); // the window's own errors
    expect(run({}, js, { storage: false }).did).toEqual([]); // no storage, so no way to know it was tried: do nothing
  });
});

describe('a wrong address', () => {
  const html = notFoundPage(SITE);
  it('says so, in a page search engines leave out, with the ways on', () => {
    expect(html).toContain('<h1>This page does not exist</h1>');
    expect(html).toContain('<meta name="robots" content="noindex" />');
    expect(html).toContain('href="/"');
    for (const g of GUIDES) expect(html).toContain(`href="${guidePath(g, 'en')}"`);
    expect(html).not.toContain('<script');
    expect(html).not.toContain('rel="canonical"');
  });
});

describe('the site map and llms.txt', () => {
  it('name the pages that are switched on, and no others', () => {
    expect(GUIDE_LANGS).toEqual(['en']); // when a language is switched on, its seven addresses join the map: change the count here
    const at = [...sitemapXml(SITE).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].slice(SITE.length));
    expect(at).toEqual(['/', HOW_PATH, ...GUIDES.map((g) => guidePath(g, 'en'))]);
    const t = llmsTxt({ ...DICTS.en, how: HOW.en }, SITE);
    for (const g of GUIDES) expect(t).toContain(`- [${WORDS.en.pages[g].title}](${SITE}${guidePath(g, 'en')}): ${WORDS.en.pages[g].desc}`);
    expect(t).not.toMatch(/\/(ms|zh|ta)\//);
  });
});
