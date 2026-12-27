import { describe, expect, it } from 'vitest';
import { dataGuard, netKey, scripted } from './guard';

const req = (h: Record<string, string>) => new Request('https://crosslah.app/data/live.json', { headers: h });
const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
const ok = async () => true, full = async () => false;

describe('scripted', () => {
  it('names the usual script tools', () => {
    for (const ua of ['curl/8.4.0', 'python-requests/2.31', 'Wget/1.21', 'Go-http-client/2.0', 'node-fetch/1.0', 'axios/1.6.0', 'Scrapy/2.11', 'okhttp/4.12', 'node', 'undici', 'HeadlessChrome/120', 'PostmanRuntime/7.36', '', 'aiohttp/3.9', 'Java/17', 'libwww-perl/6']) expect(scripted(ua)).toBe(true);
  });
  it('lets phones, browsers and search engines through', () => {
    for (const ua of [SAFARI, 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36', 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)']) expect(scripted(ua)).toBe(false);
  });
});

describe('dataGuard', () => {
  it('a visitor on crosslah.app gets the data', async () => {
    expect(await dataGuard(req({ 'user-agent': SAFARI, 'sec-fetch-site': 'same-origin' }), 'https://crosslah.app', ok)).toBeNull();
  });
  it('another website loading it in its own page is refused', async () => {
    expect((await dataGuard(req({ 'user-agent': SAFARI, origin: 'https://other.example' }), 'https://crosslah.app', ok))?.status).toBe(403);
    expect((await dataGuard(req({ 'user-agent': SAFARI, 'sec-fetch-site': 'cross-site' }), 'https://crosslah.app', ok))?.status).toBe(403);
  });
  it('our own origin header is fine', async () => {
    expect(await dataGuard(req({ 'user-agent': SAFARI, origin: 'https://crosslah.app' }), 'https://crosslah.app', ok)).toBeNull();
  });
  it('an obvious script is refused', async () => {
    expect((await dataGuard(req({ 'user-agent': 'python-requests/2.31' }), 'https://crosslah.app', ok))?.status).toBe(403);
  });
  it('past the per-minute limit → 429 with a retry hint', async () => {
    const r = await dataGuard(req({ 'user-agent': SAFARI }), 'https://crosslah.app', full);
    expect(r?.status).toBe(429);
    expect(r?.headers.get('retry-after')).toBe('60');
  });
  it('a script that calls itself a new Chrome or Firefox but leaves out what they always send is refused', async () => {
    const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
    const FIREFOX = 'Mozilla/5.0 (X11; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0';
    for (const ua of [CHROME, FIREFOX]) {
      expect((await dataGuard(req({ 'user-agent': ua }), 'https://crosslah.app', ok))?.status).toBe(403);
      expect(await dataGuard(req({ 'user-agent': ua, 'sec-fetch-site': 'same-origin' }), 'https://crosslah.app', ok)).toBeNull();
    }
    // old browsers, Safari (older ones never send it) and search engines are left alone
    for (const ua of [SAFARI, CHROME.replace('131', '74'), 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Googlebot/2.1; +http://www.google.com/bot.html) Chrome/131.0.0.0 Safari/537.36']) {
      expect(await dataGuard(req({ 'user-agent': ua }), 'https://crosslah.app', ok)).toBeNull();
    }
  });
});

it('netKey: IPv6 by network, everything else as it is', () => {
  expect(netKey('2001:db8:1:2:aaaa::1')).toBe('2001:db8:1:2');
  expect(netKey('2001:0db8:0001:0002:ffff:1:2:3')).toBe('2001:db8:1:2');
  expect(netKey('2001:db8::5')).toBe('2001:db8:0:0');
  for (const same of ['203.0.113.9', 'local', 'pass:abc123']) expect(netKey(same)).toBe(same);
});
