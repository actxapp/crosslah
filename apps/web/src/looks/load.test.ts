import { describe, expect, it, vi } from 'vitest';
import type { LookId } from '../lib/looks';
import { opening, switcher } from './load';

const later = <T,>(ms: number, v: T, fail = false) => new Promise<T>((ok, no) => setTimeout(() => (fail ? no(new Error('blocked')) : ok(v)), ms));

describe('the look at opening', () => {
  it('waits for the chosen look', async () => {
    expect(await opening('dial', () => later(5, 'D'), 'C', 50)).toEqual({ look: 'dial', pieces: 'D' });
  });
  it('a file that never comes: Classic after the wait', async () => {
    vi.useFakeTimers();
    const got = opening('dial', () => new Promise<string>(() => {}), 'C', 2000);
    await vi.advanceTimersByTimeAsync(1999);
    const early = await Promise.race([got, Promise.resolve('waiting')]);
    await vi.advanceTimersByTimeAsync(1);
    expect([early, await got]).toEqual(['waiting', { look: 'classic', pieces: 'C' }]);
    vi.useRealTimers();
  });
  it('a file that fails: Classic at once', async () => {
    expect(await opening('dial', () => later(1, 'D', true), 'C', 5000)).toEqual({ look: 'classic', pieces: 'C' });
  });
});

describe('changing the look', () => {
  const run = (speed: Partial<Record<LookId, [number, boolean?]>>) => {
    const log: string[] = [];
    const set = switcher<string>((id) => later(speed[id]![0], id, speed[id]![1]), { busy: (id) => log.push(`busy ${id}`), apply: (id, p) => log.push(`apply ${id} ${p}`), fail: (id) => log.push(`fail ${id}`) });
    return { log, set };
  };
  it('the last tap wins, however slow the first file is', async () => {
    const { log, set } = run({ dial: [30], answer: [5] });
    set('dial'); set('answer');
    await later(50, 0);
    expect(log).toEqual(['busy dial', 'busy answer', 'busy null', 'apply answer answer']);
  });
  it('a file that fails leaves the look as it is and says so', async () => {
    const { log, set } = run({ dial: [5, true] });
    set('dial');
    await later(20, 0);
    expect(log).toEqual(['busy dial', 'busy null', 'fail dial']);
  });
  it('an earlier failure says nothing once another look was tapped', async () => {
    const { log, set } = run({ dial: [20, true], gantry: [5] });
    set('dial'); set('gantry');
    await later(40, 0);
    expect(log.filter((x) => x.startsWith('fail'))).toEqual([]);
  });
});
