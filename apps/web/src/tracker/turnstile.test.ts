import { afterEach, expect, it, vi } from 'vitest';
import type { Post } from '../lib/outbox';

// each use names itself, so the Worker can refuse a check made for another one (workers/edge/src/turnstile.ts)
afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

/** a page whose bot check always passes; what each check was made for, and what was sent where */
function page() {
  const actions: unknown[] = [], sent: string[] = [];
  vi.stubGlobal('window', { turnstile: { render: (_: unknown, o: { action?: string; callback: (t: string) => void }) => { actions.push(o.action); o.callback('t'); return 'w'; }, remove: () => {} } });
  vi.stubGlobal('document', { createElement: () => ({ style: {}, remove: () => {} }), body: { appendChild: () => {} }, addEventListener: () => {}, removeEventListener: () => {}, visibilityState: 'visible' });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
  vi.stubGlobal('addEventListener', () => {});
  vi.stubGlobal('removeEventListener', () => {});
  vi.stubGlobal('navigator', { onLine: true, geolocation: { watchPosition: () => 1, clearWatch: () => {} } });
  vi.stubGlobal('fetch', async (url: string) => { sent.push(url); return new Response('{}', { status: 500 }); });
  return { actions, sent };
}

it('sharing asks for "share"', async () => {
  const p = page();
  const { Sharing } = await import('./sharing');
  await new Sharing([], 'sg_to_jb').start();
  expect(p.sent).toEqual(['/session']);
  expect(p.actions).toEqual(['share']);
});

it('feedback asks for "feedback"', async () => {
  const p = page();
  const { post } = await import('../lib/feedback');
  await (post as Post)({ topic: 'idea', face: null, body: 'x', lang: 'en', withScreen: false, from: 'now' } as unknown as Parameters<Post>[0], new AbortController().signal, () => {});
  expect(p.sent).toEqual(['/feedback']);
  expect(p.actions).toEqual(['feedback']);
});

it('the live traffic pass asks for "traffic"', async () => {
  const p = page();
  const { getPass } = await import('../lib/tomtom');
  await getPass();
  expect(p.sent).toEqual(['/traffic/pass']);
  expect(p.actions).toEqual(['traffic']);
});
