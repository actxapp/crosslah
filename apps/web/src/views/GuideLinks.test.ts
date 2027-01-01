import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GUIDE_LANGS, GUIDES, guidePath } from '../guides/pages';
import { WORDS } from '../guides/words';
import { GuideLinks } from './GuideLinks';

const html = (lang: 'en' | 'ms' | 'zh' | 'ta', on = GUIDE_LANGS) => renderToStaticMarkup(createElement(GuideLinks, { lang, on }));
const links = (s: string) => [...s.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);

describe('the Guides line at the end of the Now tab', () => {
  it('links to the seven guides, by the names the guide pages use for each other', () => {
    expect(links(html('en'))).toEqual(GUIDES.map((g) => guidePath(g, 'en')));
    for (const g of GUIDES) expect(html('en')).toContain(`>${WORDS.en.common.link[g]}</a>`);
    expect(html('en')).not.toContain('English');
  });
  it('a language that is not switched on yet: its own words, the English pages, and it says so', () => {
    for (const [lang, says] of [['ms', '(Inggeris)'], ['zh', '（英文）'], ['ta', '(ஆங்கிலம்)']] as const) {
      const s = html(lang, ['en']);
      expect(links(s)).toEqual(GUIDES.map((g) => guidePath(g, 'en')));
      expect(s).toContain(WORDS[lang].common.link.drive);
      expect(s.replace(/<[^>]+>/g, '').endsWith(says)).toBe(true);
    }
  });
  it('once it is switched on, its own pages', () => {
    const s = html('zh', ['en', 'zh']);
    expect(links(s)).toEqual(GUIDES.map((g) => guidePath(g, 'zh')));
    expect(s).not.toContain('英文');
  });
});
