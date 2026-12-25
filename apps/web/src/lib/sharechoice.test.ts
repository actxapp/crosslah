import { describe, expect, it } from 'vitest';
import { ShareChoice } from './sharechoice';

function make() {
  const paused: boolean[] = [], counted: string[] = [];
  return { c: new ShareChoice((p) => paused.push(p), (e) => counted.push(e)), paused, counted };
}

describe('ShareChoice (the sharing switch moves at once)', () => {
  it('is kept on the phone, and counted once the phone gives a location', () => {
    const { c, paused, counted } = make();
    c.on(); c.state('verifying'); c.state('on');
    expect(counted).toEqual([]);
    c.started(); c.started();
    expect([paused, counted]).toEqual([[false], ['share_on']]);
  });
  it.each(['error', 'denied', 'unsupported'] as const)('goes back when it ends in %s, so sharing does not start by itself next time', (s) => {
    const { c, paused, counted } = make();
    c.on(); c.state('verifying'); c.state(s); c.state(s);
    expect([paused, counted]).toEqual([[false, true], []]);
  });
  it('leaves an earlier choice alone when the app reopens and cannot start (no tap this time)', () => {
    const { c, paused } = make();
    c.state('verifying'); c.state('error');
    expect(paused).toEqual([]);
  });
  it('off again before it had started: neither is counted', () => {
    const { c, paused, counted } = make();
    c.on(); c.off();
    expect([paused, counted]).toEqual([[false, true], []]);
  });
  it('off after it had worked is counted', () => {
    const { c, counted } = make();
    c.on(); c.started(); c.off(); c.on(); c.started();
    expect(counted).toEqual(['share_on', 'share_off', 'share_on']);
  });
});
