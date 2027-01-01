import { describe, expect, it } from 'vitest';
import { helloBody, platformOf, refOf, sgDay } from './hello';

describe('platformOf', () => {
  it('sorts phones into three plain groups', () => {
    expect(platformOf('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')).toBe('ios');
    expect(platformOf('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)')).toBe('ios');
    expect(platformOf('Mozilla/5.0 (Linux; Android 14; SM-S918B)')).toBe('android');
    expect(platformOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')).toBe('desktop');
  });
});

describe('refOf', () => {
  it('reads our own share links first', () => {
    expect(refOf('?s=whatsapp', '')).toBe('whatsapp');
    expect(refOf('?s=tg', '')).toBe('telegram');
    expect(refOf('?s=nonsense', '')).toBe('direct');
    expect(refOf('?s=story', '')).toBe('story'); // the story card's link
  });
  it('then search engines, else direct', () => {
    expect(refOf('', 'https://www.google.com.sg/')).toBe('search');
    expect(refOf('', 'https://www.bing.com/search?q=x')).toBe('search');
    expect(refOf('', 'https://l.facebook.com/')).toBe('facebook');
    expect(refOf('', '')).toBe('direct');
  });
  it('a tap on a guide page', () => expect(refOf('?s=guide', 'https://crosslah.app/drive/')).toBe('guide'));
  it('AI assistants, by the page they come from or the mark ChatGPT adds', () => {
    for (const from of ['https://chatgpt.com/', 'https://chat.openai.com/', 'https://www.perplexity.ai/search/x', 'https://copilot.microsoft.com/', 'https://gemini.google.com/app', 'https://claude.ai/'])
      expect([from, refOf('', from)]).toEqual([from, 'ai']);
    expect(refOf('?utm_source=chatgpt.com', '')).toBe('ai');
    expect(refOf('?utm_source=newsletter', '')).toBe('direct');
  });
  it('a site that only has such a name inside its own', () => {
    expect(refOf('', 'https://notclaude.ai.example.com/')).toBe('direct');
    expect(refOf('', 'https://notclaude.ai/')).toBe('direct');
    expect(refOf('', 'https://example.com/?from=https://claude.ai/')).toBe('direct');
  });
});

describe('sgDay', () => {
  it('is the Singapore date', () => {
    expect(sgDay(Date.parse('2026-12-17T15:59:00Z'))).toBe('2026-12-17');
    expect(sgDay(Date.parse('2026-12-17T16:01:00Z'))).toBe('2026-12-18');
  });
});

describe('helloBody', () => {
  const base = { now: Date.parse('2026-12-17T02:00:00Z'), lastDay: '2026-12-16', lang: 'en', theme: 'system', installed: false, ua: 'Android', search: '', referrer: '', sharing: true, look: 'dial' };
  it('sends the details on the first open of a Singapore day', () => {
    expect(helloBody(base)).toEqual({ first: true, lang: 'en', theme: 'system', installed: false, platform: 'android', ref: 'direct', sharing: true, look: 'dial' });
  });
  it('sends only "opened" after that', () => {
    expect(helloBody({ ...base, lastDay: '2026-12-17' })).toEqual({ first: false });
  });
});
