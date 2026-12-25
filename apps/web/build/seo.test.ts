import { describe, expect, it } from 'vitest';
import { DICTS } from '../src/lib/i18n';
import { HOW } from '../src/lib/i18n-how';
import { HOW_PATH, howPage, llmsTxt, metaDescription, robotsTxt, sitemapXml, webAppJsonLd } from './seo';

const SITE = 'https://crosslah.app';
const en = { ...DICTS.en, how: HOW.en };

describe('howPage', () => {
  const html = howPage(en, SITE, '<b>WORDMARK</b>');

  it('is a full page with its own canonical address', () => {
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain(`<link rel="canonical" href="${SITE}${HOW_PATH}" />`);
    expect(html).toContain('<html lang="en">');
  });

  it('carries every How-tab heading and paragraph, readable without JavaScript', () => {
    expect(html).not.toContain('<script src');
    for (const s of en.how.sections) {
      expect(html).toContain(`<h2>${esc(s.h)}</h2>`);
      for (const p of s.p) expect(html).toContain(`<p>${esc(p)}</p>`);
    }
    expect(html).toContain(esc(en.notAffiliated));
  });

  it('shows the wordmark and links back to the app', () => {
    expect(html).toContain('<b>WORDMARK</b>');
    expect(html).toMatch(/<a [^>]*href="\/"/);
  });

  it('escapes the text so a quote or angle bracket cannot break the page', () => {
    const d = { ...en, how: { title: 'A <b> & "c"', sections: [{ h: 'x<y', p: ["it's > 5"] }] } };
    const out = howPage(d, SITE, '');
    expect(out).toContain('<h1>A &lt;b&gt; &amp; &quot;c&quot;</h1>');
    expect(out).toContain('<h2>x&lt;y</h2>');
    expect(out).toContain('<p>it&#39;s &gt; 5</p>');
    expect(out).not.toContain('<b> &');
  });
});

describe('robotsTxt', () => {
  it('lets crawlers in, keeps them off the data paths, and names the sitemap', () => {
    const r = robotsTxt(SITE);
    expect(r).toMatch(/^User-agent: \*$/m);
    expect(r).toMatch(/^Allow: \/$/m);
    expect(r).toMatch(/^Disallow: \/data\/$/m);
    expect(r).toMatch(/^Disallow: \/traffic\/$/m);
    for (const p of ['/session', '/hello', '/feedback', '/__']) expect(r).toMatch(new RegExp(`^Disallow: ${p}$`, 'm'));
    expect(r).toMatch(new RegExp(`^Sitemap: ${SITE}/sitemap.xml$`, 'm'));
  });
});

describe('sitemapXml', () => {
  it('lists the home page and the How page, without a date that would change on every deploy', () => {
    const x = sitemapXml(SITE);
    expect(x.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(x).toContain(`<loc>${SITE}/</loc>`);
    expect(x).toContain(`<loc>${SITE}${HOW_PATH}</loc>`);
    expect(x).not.toContain('<lastmod>');
  });
});

describe('llmsTxt', () => {
  it('says what crosslah is, where its data comes from, and its limits, with links', () => {
    const t = llmsTxt(en, SITE);
    expect(t.startsWith('# crosslah!\n')).toBe(true);
    expect(t).toContain(`${SITE}/`);
    expect(t).toContain(`${SITE}${HOW_PATH}`);
    expect(t).toMatch(/LTA/);
    expect(t).toMatch(/queue times people share anonymously/);
    expect(t).toContain(en.notAffiliated);
  });
});

describe('metaDescription', () => {
  it('reads the home page description so the two never drift apart', () => {
    expect(metaDescription('<meta name="description" content="Live &amp; free." />')).toBe('Live & free.');
    expect(() => metaDescription('<title>x</title>')).toThrow();
  });
});

describe('webAppJsonLd', () => {
  it('describes a free web app and cannot close its own script tag', () => {
    const tag = webAppJsonLd(SITE, 'Live times </script><script>alert(1)</script>');
    expect(tag.startsWith('<script type="application/ld+json">')).toBe(true);
    expect(tag.match(/<\/script>/g)).toHaveLength(1);
    const json = JSON.parse(tag.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, ''));
    expect(json).toMatchObject({ '@context': 'https://schema.org', '@type': 'WebApplication', name: 'crosslah!', url: `${SITE}/` });
    expect(json.offers).toMatchObject({ '@type': 'Offer', price: '0' });
    expect(json.description).toContain('</script>');
  });
});

function esc(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
