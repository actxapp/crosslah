import { describe, expect, it } from 'vitest';
// @ts-expect-error a plain script without types
import { wordmark } from '../../../../tools/brand/logo.mjs';
import { CROSS } from '../lib/cross';
import { DICTS, type Lang } from '../lib/i18n';
import type { Guides } from './figures';
import { guidePage, WORDMARK } from './page';
import { GUIDES, guidePath, type GuideId } from './pages';
import { SAMPLE, SAMPLE_AT } from './sample';
import { WORDS } from './words';

const LANGS: Lang[] = ['en', 'ms', 'zh', 'ta'], SITE = 'https://crosslah.app', NOW = SAMPLE_AT * 1000 + 20 * 60_000;
const draw = (id: GuideId, lang: Lang = 'en', guides: Guides | null = SAMPLE, more: { now?: number; langs?: Lang[] } = {}) => guidePage({ id, lang, guides, now: NOW, site: SITE, ...more });
/** the page's text as a reader sees it */
const text = (html: string) => html.replace(/<style[\s\S]*?<\/style>|<head>[\s\S]*?<\/head>/g, '').replace(/<[^>]+>/g, '|').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\u00a0/g, ' ').replace(/[\u2060\u200b]/g, '').replace(/[|\s]*\|[|\s]*/g, '|');
const all = (f: (id: GuideId, lang: Lang) => void) => { for (const l of LANGS) for (const id of GUIDES) f(id, l); };
const count = (s: string, re: RegExp) => (s.match(re) ?? []).length;

describe('every page', () => {
  it('is a whole page that says what it is, without a script', () => all((id, l) => {
    const h = draw(id, l), at = `${SITE}${guidePath(id, l)}`;
    expect(h.startsWith('<!doctype html>')).toBe(true);
    expect(h).toContain(`<html lang="${l}">`);
    expect(count(h, /<h1/g)).toBe(1);
    expect(h).toContain(`<link rel="canonical" href="${at}"`);
    expect(h).toContain(`${WORDS[l].pages[id].title} | crosslah!</title>`);
    expect(count(h, /<meta name="description"/g)).toBe(1);
    expect(h).not.toMatch(/<script|javascript:|\son[a-z]+=/i);
    expect(h).not.toMatch(/(?:src|url\()\s*=?["'(]*(?:https?:)?\/\//); // nothing is loaded from another site
    expect(h).not.toMatch(/href="http:/);
    expect(text(h)).toContain(DICTS[l].notAffiliated);
    expect(h.length).toBeLessThan(60_000);
  }));
  it('opens the app in a way that is counted, twice at least', () => all((id, l) => expect(count(draw(id, l), /href="\/\?s=guide"/g)).toBeGreaterThanOrEqual(3)));
  it('links to the six other guides in its own language', () => all((id, l) => {
    const h = draw(id, l);
    for (const g of GUIDES) expect([g, h.includes(`href="${guidePath(g, l)}"`)]).toEqual([g, g !== id]);
  }));
  it('has the wordmark of the app', () => {
    expect(WORDMARK).toBe(wordmark());
    expect(draw('drive')).toContain(WORDMARK);
  });
  it('headings go down one step at a time', () => all((id, l) => {
    const levels = [...draw(id, l).matchAll(/<h([1-6])/g)].map((m) => Number(m[1]));
    levels.forEach((n, i) => expect(n - (levels[i - 1] ?? 0)).toBeLessThanOrEqual(1));
  }));
});

describe('the figures', () => {
  it('the driving page, as drawn', () => {
    const t = text(draw('drive'));
    for (const s of ['How long to drive to JB?', '|39|min|', '|69|min|', '|38|min|', '|82|min|', 'To JB, both are about the same right now. To Singapore, the Causeway is 13 minutes quicker.',
      'Estimated car times at 9:41 pm, 1 January 2027. This page updates every hour; the app updates every minute.', 'Over the Causeway before 7 am, it usually takes about 20 to 25 minutes, and about 90 minutes at the busiest hour.',
      'Slowest 9 am to 1 pm and 5 to 11 pm. Quickest before 7 am.', 'JB to Woodlands, weekends and holidays', '24 December 2026 to 31 December 2026: 5 working days, 3 weekend days or holidays.', 'This was a school holiday period']) expect(t).toContain(s);
  });
  it('a description with the answer in it, where the page is about one way', () => {
    expect(draw('drive')).toContain('<meta name="description" content="Over the Causeway before 7 am, it usually takes about 20 to 25 minutes, and about 90 minutes at the busiest hour. See every hour of the day, both ways." />');
    expect(draw('causeway')).toContain(`<meta name="description" content="${WORDS.en.pages.causeway.desc}" />`);
  });
  it('a bar for every known hour and a table of 24 rows', () => {
    const h = draw('motorbike');
    expect(count(h, /<figure/g)).toBe(4);
    expect(count(h, /class="b[ "]/g)).toBe(96);
    expect(count(h, /<th scope="row"/g)).toBe(24);
    expect(count(draw('best-time'), /<figure/g)).toBe(8);
  });
  it('"Woodlands or Tuas?" at the busiest hour of each chart', () => {
    const t = text(draw('drive'));
    expect(t).toContain('To JB, working day, 7 pm');
    expect(t).toMatch(/To JB, working day, 7 pm\|Tuas 25 min quicker\|Woodlands\|92 min\|Tuas\|67 min/);
    expect(t).toContain('To Singapore, working day, 6 am');
    for (const id of ['walk', 'causeway', 'second-link', 'best-time'] as const) expect(draw(id)).not.toContain('class="band"');
    for (const id of GUIDES) expect([id, draw(id).includes('<a href="/?s=guide#/plan">')]).toEqual([id, id === 'best-time']); // Fridays and holidays: in Plan
  });
  it('one road on the pages about one road, and every way to cross it', () => {
    const c = text(draw('causeway')), s = text(draw('second-link'));
    expect(c).toContain('|Car|39|min|69|min|Motorbike|27|min|46|min|Bus|53|min|96|min|Walking|50|min|97|min|');
    expect(s).toContain('|Car|38|min|82|min|Motorbike|27|min|56|min|Bus|41|min|86|min|');
    expect(s).not.toContain('|Walking|50');
    expect(s).toContain('Tuas to JB, working days');
    expect(c).not.toContain('Tuas to JB');
    expect(text(draw('walk'))).toMatch(/\|50\|min\|/);
  });
  it('the motorbike page says its times are adjusted from the car’s', () => expect(text(draw('motorbike'))).toContain('then adjusted for motorbikes'));
});

describe('when figures are missing', () => {
  const bare = (g: Partial<Guides>) => ({ ...SAMPLE, ...g });
  const cases: [string, Guides | null][] = [
    ['no file', null], ['nothing in it', bare({ now: {}, usual: {}, days: { work: 0, off: 0 } })], ['no usual hours', bare({ usual: {} })], ['no latest estimate', bare({ now: {} })],
    ['one road missing', bare({ now: { causeway_sg_to_jb: { car: 39 } }, usual: { causeway_sg_to_jb: SAMPLE.usual.causeway_sg_to_jb } })],
    ['one way missing', bare({ now: { ...SAMPLE.now, causeway_jb_to_sg: { bus: 96 } }, usual: { ...SAMPLE.usual, second_link_sg_to_jb: { bus: SAMPLE.usual.second_link_sg_to_jb!.bus } } })],
    ['hours without a figure', bare({ usual: { ...SAMPLE.usual, causeway_sg_to_jb: { car: { work: SAMPLE.usual.causeway_sg_to_jb!.car!.work.map((v, h) => (h % 3 ? v : null)), off: Array(24).fill(null) } } } })],
  ];
  for (const [what, g] of cases) it(`${what}: still a whole page, with nothing odd in it`, () => all((id, l) => {
    const h = draw(id, l, g), t = text(h);
    expect(h).not.toMatch(/null|undefined|NaN|Infinity|\[object/);
    expect(t).toContain(WORDS[l].common.open);
    // never an empty chart
    for (const [f] of h.matchAll(/<figure[\s\S]*?<\/figure>/g)) expect(/class="b[ "]/.test(f) || text(f).includes(WORDS[l].common.noDays)).toBe(true);
  }));
  it('without a file there are no charts and no table, and the app is where to look now', () => all((id, l) => {
    const h = draw(id, l, null);
    expect(h).not.toMatch(/<figure|<table/);
    if (id !== 'best-time') expect(text(h)).toContain(WORDS[l].common.openNow);
  }));
  it('an estimate more than 3 hours old is not shown as now; the usual hours stay', () => {
    const old = (min: number) => text(draw('drive', 'en', SAMPLE, { now: SAMPLE_AT * 1000 + min * 60_000 }));
    expect(old(179)).toContain('|39|min|');
    for (const t of [old(181), old(-20)]) {
      expect(t).not.toContain('|39|min|'); expect(t).not.toContain('about the same right now'); expect(t).toContain('Open the app for the time right now.'); expect(t).toContain('Slowest 9 am');
    }
  });
  it('no day off counted yet: that chart gives way to a line, the other stays', () => {
    const none = Array(24).fill(null) as null[], u = SAMPLE.usual.causeway_sg_to_jb!.car!;
    const h = draw('drive', 'en', bare({ days: { work: 5, off: 0 }, usual: { causeway_sg_to_jb: { car: { work: u.work, off: none } } } }));
    expect(count(h, /<figure/g)).toBe(2);
    expect(count(text(h), /We need a few more days/g)).toBe(1);
    expect(text(h)).toContain('5 working days, 0 weekend days or holidays');
  });
});

describe('by day and by night', () => {
  // the slow bars are the dark ones by day and the bright ones at night, so no sentence may name their colour
  it('no sentence names a colour', () => all((id, l) => expect(text(draw(id, l))).not.toMatch(/dark bars|bar gelap|深色|அடர் நிற/i)));
});

describe('languages', () => {
  it('with only English on, an English page names no other language', () => all((id) => {
    const h = draw(id, 'en', SAMPLE, { langs: ['en'] });
    expect(h).not.toMatch(/hreflang|noindex|\/zh\/|\/ms\/|\/ta\/|中文/);
  }));
  it('a language not switched on is kept out of search engines, with a way back to English', () => {
    const h = draw('drive', 'zh', SAMPLE, { langs: ['en'] });
    expect(h).toContain('<meta name="robots" content="noindex" />');
    expect(h).toContain('href="/drive/"');
  });
  it('with all four on, each page names all four', () => all((id, l) => {
    const h = draw(id, l, SAMPLE, { langs: LANGS });
    for (const x of LANGS) expect(h).toContain(`<link rel="alternate" hreflang="${x}" href="${SITE}${guidePath(id, x)}" />`);
    expect(h).toContain(`hreflang="x-default" href="${SITE}${guidePath(id, 'en')}"`);
    expect(h).not.toContain('noindex');
    expect(h).toContain('aria-current="true"');
  }));
});

describe('what to bring and know', () => {
  it('is the app’s own list', () => all((id, l) => {
    const t = text(draw(id, l)), rules = CROSS[l].toJb.flatMap((g) => g.rules.map((r) => r.text.replace(/\u00a0/g, ' ')));
    const want = { drive: rules.length, motorbike: rules.length, bus: CROSS[l].toJb[0].rules.length, walk: CROSS[l].toJb[0].rules.length }[id as string] ?? 0;
    expect(rules.filter((r) => t.includes(r)).length).toBe(want);
    if (!want) expect(draw(id, l)).toContain('href="/?s=guide#/plan/cross"');
  }));
  it('the walking page carries the whole safety box', () => { for (const l of LANGS) for (const s of [DICTS[l].walkCautionH, DICTS[l].walkCaution, ...DICTS[l].walkTips, DICTS[l].walkHow, DICTS[l].walkNote]) expect(text(draw('walk', l))).toContain(s.replace(/\u00a0/g, ' ')); });
});
