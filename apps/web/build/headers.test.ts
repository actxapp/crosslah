import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { csp, inlineScripts, withSecurityHeaders } from './headers';

const index = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const file = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
const conn = ['https://abc.supabase.co', 'https://tiles.openfreemap.org/styles/liberty'];
const rule = (p: string, name: string) => p.split('; ').find((d) => d.startsWith(`${name} `))?.split(' ').slice(1) ?? [];

describe('inlineScripts', () => {
  it('finds the scripts a browser would run from the page itself', () => {
    expect(inlineScripts('<script>a()</script><script type="module">b()</script><script src="/x.js"></script>')).toEqual(['a()', 'b()']);
  });
  it('leaves out data that is never run', () => {
    expect(inlineScripts('<script type="application/ld+json">{"a":1}</script>')).toEqual([]);
  });
  it('finds the theme script in index.html', () => expect(inlineScripts(index)).toHaveLength(1));
});

describe('csp', () => {
  const p = csp([index, '<script>how()</script>'], conn);
  it('runs our own files, our own inline scripts by their hash, Turnstile and Cloudflare Web Analytics, and no other script', () => {
    const hash = (s: string) => `'sha256-${createHash('sha256').update(s).digest('base64')}'`;
    expect(rule(p, 'script-src')).toEqual(["'self'", hash(inlineScripts(index)[0]), hash('how()'), 'https://challenges.cloudflare.com', 'https://static.cloudflareinsights.com']);
  });
  it('lets no site put the app in a frame', () => expect(rule(p, 'frame-ancestors')).toEqual(["'none'"]));
  it('frames only Turnstile and the ICA posts, which Facebook may serve from www or web', () =>
    expect(rule(p, 'frame-src')).toEqual(['https://challenges.cloudflare.com', 'https://*.facebook.com']));
  it('connects only to itself and the addresses it is given, each host once', () =>
    expect(rule(csp([index], [...conn, 'https://tiles.openfreemap.org/styles/fiord', undefined, '']), 'connect-src'))
      .toEqual(["'self'", 'https://abc.supabase.co', 'https://tiles.openfreemap.org']));
  it('shows a camera picture from either source (data.gov.sg, or LTA DataMall when that fails)', () =>
    expect(rule(p, 'img-src')).toEqual(["'self'", 'data:', 'blob:', 'https:']));
  it('refuses an address that would break the header', () => expect(() => csp([index], ['not a url'])).toThrow());
});

describe('withSecurityHeaders', () => {
  const out = withSecurityHeaders(file, csp([index], conn));
  it('keeps every rule already there', () => expect(out.startsWith(file.trimEnd())).toBe(true));
  it('adds the headers for every path', () => {
    const own = out.slice(out.lastIndexOf('\n/*\n'));
    expect(own).toMatch(/^\n\/\*\n {2}Content-Security-Policy: default-src 'self'; /);
    expect(own).toContain('\n  X-Content-Type-Options: nosniff\n');
    expect(own).toContain('\n  Referrer-Policy: strict-origin-when-cross-origin\n');
  });
  it('stays under Cloudflare\'s 2,000 characters a line', () => {
    for (const l of out.split('\n')) expect(l.length).toBeLessThan(2000);
    expect(() => withSecurityHeaders(file, 'x'.repeat(2000))).toThrow();
  });
});
